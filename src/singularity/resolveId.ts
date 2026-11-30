// Agents often know a tag or habit by its title; this turns a title into the id the API needs, in one place.

const RESOURCE = { tag: { resource: "tag", prefix: "A-" }, habit: { resource: "habit", prefix: "HB-" } } as const;

/**
 * Internal helper of the singularity plugin: turns a tag or habit title into its id (an id is returned as is).
 *
 * Titles match case-insensitively among live rows (deleted habits left out); an unknown title throws
 * `no tag titled "…"`, a title shared by several rows throws and names their ids. Several values are resolved
 * with one list request.
 *
 * @returns The ids, in the order of `values`.
 */
export default async function (ctx: Context, _session: Session | null, opts: {
    /** What the titles name. */
    kind: "tag" | "habit";
    /** Ids or titles. */
    values: string[];
}): Promise<string[]> {
    const spec = Object.hasOwn(RESOURCE, opts.kind) ? RESOURCE[opts.kind] : undefined;
    if (!spec) throw new Error(`singularity.resolveId: unknown kind ${opts.kind}`);
    const values = (opts.values ?? []).map(v => String(v).trim());
    if (values.every(v => v.startsWith(spec.prefix))) return values;
    // Deleted habits (status 3) keep their titles; two live rows with one title are ambiguous, not "the last one".
    const all = (await ctx.fns.singularity.listAll({ resource: spec.resource })).items.filter((r: any) => r.status !== 3);
    const byTitle = new Map<string, string[]>();
    for (const r of all) {
        const key = String(r.title ?? "").trim().toLowerCase();
        byTitle.set(key, [...(byTitle.get(key) ?? []), String(r.id)]);
    }
    return values.map(v => {
        if (v.startsWith(spec.prefix)) return v;
        const ids = byTitle.get(v.toLowerCase()) ?? [];
        if (!ids.length) throw new Error(`singularity: no ${opts.kind} titled "${v}"`);
        if (ids.length > 1) throw new Error(`singularity: ${ids.length} ${opts.kind}s are titled "${v}" (${ids.join(", ")}); pass the id`);
        return ids[0]!;
    });
}
