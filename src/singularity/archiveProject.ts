/**
 * Archives a Singularity project, or returns it from the archive. Runs at once, no confirmation needed.
 *
 * Archiving hides the project and its tasks from everyday lists; it is not a deletion and can be undone
 * with `unarchive: true`. Deleting a project is singularity.remove.
 *
 * @param opts.id Project id (`P-…`).
 * @param opts.unarchive Return the project from the archive instead. @default false
 * @returns `{ id, archived }`.
 */
export default async function (ctx: Context, _session: Session | null, opts: {
    /** Project id (`P-…`). */
    id: string;
    /** Return the project from the archive instead. @default false */
    unarchive?: boolean;
}): Promise<{ id: string; archived: boolean }> {
    if (!/^P-[\w-]+$/.test(String(opts?.id ?? ""))) throw new Error("singularity.archiveProject: id must be a project id (P-…)");
    await ctx.fns.singularity.api({ method: "POST", path: `/v2/project/${opts.id}/${opts.unarchive ? "unarchive" : "archive"}`, ...(opts.unarchive ? {} : { body: {} }) });
    return { id: opts.id, archived: !opts.unarchive };
}
