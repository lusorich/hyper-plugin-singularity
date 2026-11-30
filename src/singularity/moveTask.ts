/**
 * Moves a Singularity task to another project, section or parent task. Runs at once, no confirmation needed.
 *
 * @param opts.id Task id (`T-…`).
 * @param opts.projectId Target project id (`P-…`).
 * @param opts.groupId Target task group (section) id (`Q-…`) inside that project.
 * @param opts.parent New parent task id (`T-…`) to make it a subtask.
 * @returns The moved task, compact (or `{ id, projectId }` when the API returns no body).
 */
export default async function (ctx: Context, _session: Session | null, opts: {
    /** Task id (`T-…`). */
    id: string;
    /** Target project id (`P-…`). */
    projectId: string;
    /** Target task group (section) id (`Q-…`) inside that project. */
    groupId?: string;
    /** New parent task id (`T-…`) to make it a subtask. */
    parent?: string;
}): Promise<Record<string, unknown>> {
    await ctx.fns.singularity.checkId({ entity: "task", id: opts?.id, field: "singularity.moveTask: id" });
    await ctx.fns.singularity.checkId({ entity: "project", id: opts.projectId, field: "singularity.moveTask: projectId" });
    if (opts.groupId !== undefined) await ctx.fns.singularity.checkId({ entity: "taskGroup", id: opts.groupId, field: "singularity.moveTask: groupId" });
    if (opts.parent !== undefined) await ctx.fns.singularity.checkId({ entity: "task", id: opts.parent, field: "singularity.moveTask: parent" });
    const body: Record<string, string> = { projectId: opts.projectId };
    if (opts.groupId) body.groupId = opts.groupId;
    if (opts.parent) body.parent = opts.parent;
    const row = await ctx.fns.singularity.api({ method: "POST", path: `/v2/task/${opts.id}/move`, body });
    return row && typeof row === "object" && row.id ? ctx.fns.singularity.compact({ kind: "task", item: row }) : { id: opts.id, projectId: opts.projectId };
}
