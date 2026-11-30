/**
 * Changes fields of a Singularity task. Runs at once, no confirmation needed.
 *
 * Only the given fields change. To complete, cancel or archive use singularity.setTaskState, to move between
 * projects singularity.moveTask, to delete singularity.remove. `note` is plain text; null clears it.
 *
 * @param opts.id Task id (`T-…`).
 * @param opts.title New title.
 * @param opts.note New plain-text description; null clears it.
 * @param opts.priority high, normal or low.
 * @param opts.start Planned day or date-time; null clears it.
 * @param opts.deadline Deadline day or date-time; null clears it.
 * @param opts.useTime Treat `start` as a time of day.
 * @param opts.minutes Planned duration in minutes.
 * @param opts.tags Replaces the tags: ids (`A-…`) or titles.
 * @param opts.group Task group (section) id (`Q-…`) inside the same project.
 * @param opts.deferred Mark as deferred ("someday").
 * @returns The updated task, compact.
 */
export default async function (ctx: Context, _session: Session | null, opts: {
    /** Task id (`T-…`). */
    id: string;
    /** New title. */
    title?: string;
    /** New plain-text description; null clears it. */
    note?: string | null;
    /** high, normal or low. */
    priority?: "high" | "normal" | "low";
    /** Planned day or date-time; null clears it. */
    start?: string | null;
    /** Deadline day or date-time; null clears it. */
    deadline?: string | null;
    /** Treat `start` as a time of day. */
    useTime?: boolean;
    /** Planned duration in minutes. */
    minutes?: number;
    /** Replaces the tags: ids (`A-…`) or titles. */
    tags?: string[];
    /** Task group (section) id (`Q-…`) inside the same project. */
    group?: string;
    /** Mark as deferred ("someday"). */
    deferred?: boolean;
}): Promise<Record<string, unknown>> {
    const { id, ...fields } = opts ?? ({} as any);
    // Moving to another project or section changes more than one field on the server: it has its own endpoint.
    for (const k of ["projectId", "groupId"]) if (k in fields) throw new Error(`singularity.updateTask: ${k} cannot be changed here; use singularity.moveTask`);
    await ctx.fns.singularity.checkId({ entity: "task", id: id, field: "singularity.updateTask: id" });
    const body = await ctx.fns.singularity.taskBody({ fields });
    if (!Object.keys(body).length) throw new Error("singularity.updateTask: nothing to change");
    const row = await ctx.fns.singularity.api({ method: "PATCH", path: `/v2/task/${id}`, body });
    return ctx.fns.singularity.compact({ kind: "task", item: row });
}
