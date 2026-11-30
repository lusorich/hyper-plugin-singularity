const ACTIONS = {
    complete: "complete", uncomplete: "uncomplete", cancel: "cancel", completeToday: "complete-today", archive: "archive", unarchive: "unarchive",
} as const;

/**
 * Completes, reopens, cancels, archives or unarchives a Singularity task. Runs at once, no confirmation needed.
 *
 * For recurring tasks the id decides the scope: `complete` on the series id (`T-<uuid>`) acts on the series,
 * on an instance id (`T-<uuid>-YYYYMMDD`) closes that one day; `completeToday` marks today's occurrence of the series.
 * Archiving hides the task from lists (it stays readable with includeArchived) — it is not a deletion.
 *
 * @param opts.id Task id (`T-…`).
 * @param opts.action complete, uncomplete, cancel, completeToday, archive or unarchive.
 * @returns The task after the change, compact (or `{ id, action }` when the API returns no body).
 */
export default async function (ctx: Context, _session: Session | null, opts: {
    /** Task id (`T-…`). */
    id: string;
    /** complete, uncomplete, cancel, completeToday, archive or unarchive. */
    action: "complete" | "uncomplete" | "cancel" | "completeToday" | "archive" | "unarchive";
}): Promise<Record<string, unknown>> {
    await ctx.fns.singularity.checkId({ entity: "task", id: opts?.id, field: "singularity.setTaskState: id" });
    const step = Object.hasOwn(ACTIONS, opts.action) ? ACTIONS[opts.action] : undefined;
    if (!step) throw new Error(`singularity.setTaskState: action must be one of ${Object.keys(ACTIONS).join(", ")}`);
    const row = await ctx.fns.singularity.api({ method: "POST", path: `/v2/task/${opts.id}/${step}`, ...(step === "archive" ? { body: {} } : {}) });
    return row && typeof row === "object" && row.id ? ctx.fns.singularity.compact({ kind: "task", item: row }) : { id: opts.id, action: opts.action };
}
