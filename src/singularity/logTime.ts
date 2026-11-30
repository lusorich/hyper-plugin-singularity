const LIMIT = { pomodoro: 7200, stopwatch: 86400 } as const;

/**
 * Adds a time-tracking entry to a Singularity task, or changes one when `id` is given. Runs at once.
 *
 * Use it to record work done outside the app's timer or to fix an entry. `start` is a date-time (a day means
 * its local midnight). The API limits one entry to 2 h for pomodoro and 24 h for stopwatch.
 *
 * @param opts.id Time entry id (`TS-…`) to change; omitted creates a new entry.
 * @param opts.taskId Task id (`T-…`) the time belongs to (required when creating).
 * @param opts.start When the work started.
 * @param opts.minutes Duration in minutes (or give `seconds`).
 * @param opts.seconds Duration in seconds.
 * @param opts.source stopwatch or pomodoro. @default stopwatch
 * @returns The entry, compact.
 */
export default async function (ctx: Context, _session: Session | null, opts: {
    /** Time entry id (`TS-…`) to change; omitted creates a new entry. */
    id?: string;
    /** Task id (`T-…`) the time belongs to (required when creating). */
    taskId?: string;
    /** When the work started. */
    start?: string;
    /** Duration in minutes (or give `seconds`). */
    minutes?: number;
    /** Duration in seconds. */
    seconds?: number;
    /** stopwatch or pomodoro. @default stopwatch */
    source?: "stopwatch" | "pomodoro";
}): Promise<Record<string, unknown>> {
    const o = opts ?? ({} as any);
    if (o.id !== undefined) await ctx.fns.singularity.checkId({ entity: "timeStat", id: o.id, field: "singularity.logTime: id" });
    if (o.taskId !== undefined) await ctx.fns.singularity.checkId({ entity: "task", id: o.taskId, field: "singularity.logTime: taskId" });
    if (o.source !== undefined && !Object.hasOwn(LIMIT, o.source)) throw new Error("singularity.logTime: source must be stopwatch or pomodoro");
    const seconds = o.seconds ?? (o.minutes !== undefined ? Math.round(Number(o.minutes) * 60) : undefined);
    let source = o.source ?? (o.id ? undefined : "stopwatch");
    if (o.id && !source && (o.seconds !== undefined || o.minutes !== undefined)) {
        // The cap depends on the entry's own source, which the caller did not repeat.
        const cur = await ctx.fns.singularity.api({ path: `/v2/time-stat/${o.id}` });
        source = cur?.source === 0 ? "pomodoro" : "stopwatch";
    }
    if (seconds !== undefined) {
        if (!Number.isFinite(seconds) || seconds <= 0) throw new Error("singularity.logTime: duration must be positive");
        const cap = LIMIT[source ?? "stopwatch"];
        if (seconds > cap) throw new Error(`singularity.logTime: one ${source ?? "stopwatch"} entry is at most ${cap / 3600} h`);
    }
    const body: Record<string, unknown> = {};
    if (o.taskId) body.relatedTaskId = o.taskId;
    if (o.start) body.start = (await ctx.fns.singularity.time({ value: o.start })).instant;
    if (seconds !== undefined) body.secondsPassed = seconds;
    // Only an explicit source is sent on update, so changing a pomodoro's length keeps it a pomodoro.
    if (o.source || !o.id) body.source = source === "pomodoro" ? 0 : 1;
    if (!o.id) {
        if (!body.relatedTaskId || !body.start || body.secondsPassed === undefined) throw new Error("singularity.logTime: taskId, start and minutes (or seconds) are required to create an entry");
    } else if (!Object.keys(body).length) throw new Error("singularity.logTime: nothing to change");
    const row = o.id
        ? await ctx.fns.singularity.api({ method: "PATCH", path: `/v2/time-stat/${o.id}`, body })
        : await ctx.fns.singularity.api({ method: "POST", path: "/v2/time-stat", body });
    return ctx.fns.singularity.compact({ kind: "timeStat", item: row });
}
