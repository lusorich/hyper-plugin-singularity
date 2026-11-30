/**
 * Lists Singularity time-tracking entries (pomodoro and stopwatch) for a period, optionally for one task.
 *
 * Use it to see when and how long the person worked; for totals per project and task use singularity.focus.
 * Days are interpreted in the `singularity.timezone` setting. The API exposes finished entries only — a timer
 * that is running right now is not visible.
 *
 * @param opts.from First day (or instant) of the period, inclusive.
 * @param opts.to Last day of the period, inclusive (an instant is exclusive).
 * @param opts.taskId Only entries of this task (`T-…`, including a recurring instance id).
 * @param opts.raw Return full API rows instead of the compact shape. @default false
 * @returns The entries, their total in seconds, and `truncated: true` when the server list was cut.
 */
export default async function (ctx: Context, _session: Session | null, opts: {
    /** First day (or instant) of the period, inclusive. */
    from?: string;
    /** Last day of the period, inclusive (an instant is exclusive). */
    to?: string;
    /** Only entries of this task (`T-…`, including a recurring instance id). */
    taskId?: string;
    /** Return full API rows instead of the compact shape. @default false */
    raw?: boolean;
} = {}): Promise<{ entries: any[]; totalSeconds: number; truncated?: true }> {
    const q: Record<string, any> = {};
    if (opts.from) q["date.gte"] = opts.from;
    if (opts.to) q["date.lt"] = /^\d{4}-\d{2}-\d{2}$/.test(opts.to) ? (await ctx.fns.singularity.time({ value: opts.to })).end : opts.to;
    if (opts.taskId) q["relatedTaskId.eq"] = opts.taskId;
    const page = await ctx.fns.singularity.listAll({ resource: "time-stat", query: q });
    const rows = page.items;
    const totalSeconds = rows.reduce((s: number, r: any) => s + (Number(r.secondsPassed) || 0), 0);
    return {
        entries: opts.raw ? rows : await Promise.all(rows.map((item: any) => ctx.fns.singularity.compact({ kind: "timeStat", item }))),
        totalSeconds,
        ...(page.truncated ? { truncated: true as const } : {}),
    };
}
