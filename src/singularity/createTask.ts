/**
 * Creates a Singularity task. Runs at once, no confirmation needed.
 *
 * Without `projectId` the task lands in the Inbox. `start` and `deadline` accept a day (`2026-12-01`, the local
 * day) or an ISO date-time; set `useTime: true` when the time of day matters. `note` is plain text.
 *
 * @param opts.title Task title.
 * @param opts.note Plain-text description.
 * @param opts.priority high, normal or low. @default normal
 * @param opts.projectId Project id (`P-…`); omitted means Inbox.
 * @param opts.parent Parent task id (`T-…`) for a subtask.
 * @param opts.group Task group (section) id (`Q-…`).
 * @param opts.start Planned day or date-time.
 * @param opts.deadline Deadline day or date-time.
 * @param opts.useTime Treat `start` as a time of day, not just a day. @default false
 * @param opts.minutes Planned duration in minutes.
 * @param opts.tags Tag ids (`A-…`) or tag titles.
 * @returns The created task, compact.
 */
export default async function (ctx: Context, _session: Session | null, opts: {
    /** Task title. */
    title: string;
    /** Plain-text description. */
    note?: string;
    /** high, normal or low. @default normal */
    priority?: "high" | "normal" | "low";
    /** Project id (`P-…`); omitted means Inbox. */
    projectId?: string;
    /** Parent task id (`T-…`) for a subtask. */
    parent?: string;
    /** Task group (section) id (`Q-…`). */
    group?: string;
    /** Planned day or date-time. */
    start?: string;
    /** Deadline day or date-time. */
    deadline?: string;
    /** Treat `start` as a time of day, not just a day. @default false */
    useTime?: boolean;
    /** Planned duration in minutes. */
    minutes?: number;
    /** Tag ids (`A-…`) or tag titles. */
    tags?: string[];
}): Promise<Record<string, unknown>> {
    if (!String(opts?.title ?? "").trim()) throw new Error("singularity.createTask: title is required");
    const body = await ctx.fns.singularity.taskBody({ fields: opts });
    const row = await ctx.fns.singularity.api({ method: "POST", path: "/v2/task", body });
    return ctx.fns.singularity.compact({ kind: "task", item: row });
}
