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
    if (!/^T-[\w-]+$/.test(String(opts?.id ?? ""))) throw new Error("singularity.moveTask: id must be a task id (T-…)");
    if (!/^P-[\w-]+$/.test(String(opts.projectId ?? ""))) throw new Error("singularity.moveTask: projectId must be a project id (P-…)");
    if (opts.groupId && !/^Q-/.test(opts.groupId)) throw new Error("singularity.moveTask: groupId must start with Q-");
    if (opts.parent && !/^T-/.test(opts.parent)) throw new Error("singularity.moveTask: parent must start with T-");
    const body: Record<string, string> = { projectId: opts.projectId };
    if (opts.groupId) body.groupId = opts.groupId;
    if (opts.parent) body.parent = opts.parent;
    const row = await ctx.fns.singularity.api({ method: "POST", path: `/v2/task/${opts.id}/move`, body });
    return row && typeof row === "object" && row.id ? ctx.fns.singularity.compact({ kind: "task", item: row }) : { id: opts.id, projectId: opts.projectId };
}
