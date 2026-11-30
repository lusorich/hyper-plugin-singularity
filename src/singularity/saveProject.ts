/**
 * Creates a Singularity project, or changes one when `id` is given. Runs at once, no confirmation needed.
 *
 * Archiving is singularity.archiveProject, deleting is singularity.remove. `note` is plain text.
 *
 * @param opts.id Project id (`P-…`) to change; omitted creates a new project.
 * @param opts.title Project title (required when creating).
 * @param opts.note Plain-text description; null clears it.
 * @param opts.emoji Emoji shown before the title.
 * @param opts.color Project color as hex `#RRGGBB`.
 * @param opts.parent Parent project id (`P-…`) for a subproject.
 * @param opts.start Planned start day.
 * @param opts.end Planned end day.
 * @returns The project, compact.
 */
export default async function (ctx: Context, _session: Session | null, opts: {
    /** Project id (`P-…`) to change; omitted creates a new project. */
    id?: string;
    /** Project title (required when creating). */
    title?: string;
    /** Plain-text description; null clears it. */
    note?: string | null;
    /** Emoji shown before the title. */
    emoji?: string;
    /** Project color as hex `#RRGGBB`. */
    color?: string;
    /** Parent project id (`P-…`) for a subproject. */
    parent?: string;
    /** Planned start day. */
    start?: string;
    /** Planned end day. */
    end?: string;
}): Promise<Record<string, unknown>> {
    const { id, ...f } = opts ?? ({} as any);
    for (const k of ["deleteDate", "showInBasket", "journalDate"]) if (k in (opts as any)) throw new Error(`singularity.saveProject: ${k} cannot be set here; use singularity.remove or singularity.archiveProject`);
    if (id !== undefined) await ctx.fns.singularity.checkId({ entity: "project", id, field: "singularity.saveProject: id" });
    if (id === undefined && !String(f.title ?? "").trim()) throw new Error("singularity.saveProject: title is required to create a project");
    if (f.parent !== undefined) await ctx.fns.singularity.checkId({ entity: "project", id: f.parent, field: "singularity.saveProject: parent" });
    const body: Record<string, unknown> = {};
    if (f.color !== undefined && !/^#[0-9a-f]{6}$/i.test(String(f.color))) throw new Error("singularity.saveProject: color must be hex #RRGGBB");
    for (const k of ["title", "emoji", "color", "parent"] as const) if (f[k] !== undefined) body[k] = f[k];
    if (f.note !== undefined) body.note = await ctx.fns.singularity.noteDelta({ text: f.note });
    for (const k of ["start", "end"] as const) if (f[k]) body[k] = (await ctx.fns.singularity.time({ value: f[k] })).instant;
    if (!Object.keys(body).length) throw new Error("singularity.saveProject: nothing to change");
    const row = id
        ? await ctx.fns.singularity.api({ method: "PATCH", path: `/v2/project/${id}`, body })
        : await ctx.fns.singularity.api({ method: "POST", path: "/v2/project", body });
    return ctx.fns.singularity.compact({ kind: "project", item: row });
}
