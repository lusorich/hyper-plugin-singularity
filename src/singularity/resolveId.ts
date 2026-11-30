// Agents often know a tag or habit by its title; this turns a title into the id the API needs, in one place.

const RESOURCE = { tag: { resource: "tag", prefix: "A-" }, habit: { resource: "habit", prefix: "HB-" } } as const;

/**
 * Internal helper of the singularity plugin: turns a tag or habit title into its id (an id is returned as is).
 *
 * Titles match case-insensitively; an unknown title throws `no tag titled "…"`. Several values are resolved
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
    const spec = RESOURCE[opts.kind];
    if (!spec) throw new Error(`singularity.resolveId: unknown kind ${opts.kind}`);
    const values = (opts.values ?? []).map(v => String(v).trim());
    if (values.every(v => v.startsWith(spec.prefix))) return values;
    const all = (await ctx.fns.singularity.listAll({ resource: spec.resource })).items.filter((r: any) => !r.removed);
    const byTitle = new Map<string, string>(all.map((r: any) => [String(r.title).toLowerCase(), String(r.id)] as [string, string]));
    return values.map(v => {
        if (v.startsWith(spec.prefix)) return v;
        const id = byTitle.get(v.toLowerCase());
        if (!id) throw new Error(`singularity: no ${opts.kind} titled "${v}"`);
        return id;
    });
}
