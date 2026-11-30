const PROGRESS = { empty: 0, skip: 1, done: 2 } as const;

/**
 * Marks a Singularity habit for one day: done, skip (a deliberate skip) or empty (clears the mark). Runs at once.
 *
 * Finds the record of that habit and day and changes it, or creates one. The day is a local calendar day;
 * omitted means today in the `singularity.timezone` setting.
 *
 * @param opts.habit Habit id (`HB-…`) or exact habit title.
 * @param opts.progress done, skip or empty. @default done
 * @param opts.date Day `YYYY-MM-DD` (or a date-time on that day); omitted means today.
 * @returns The habit progress record, compact.
 */
export default async function (ctx: Context, _session: Session | null, opts: {
    /** Habit id (`HB-…`) or exact habit title. */
    habit: string;
    /** done, skip or empty. @default done */
    progress?: "done" | "skip" | "empty";
    /** Day `YYYY-MM-DD` (or a date-time on that day); omitted means today. */
    date?: string;
}): Promise<Record<string, unknown>> {
    const key = opts?.progress ?? "done";
    const progress = Object.hasOwn(PROGRESS, key) ? PROGRESS[key] : undefined;
    if (progress === undefined) throw new Error("singularity.markHabit: progress must be done, skip or empty");
    if (!String(opts?.habit ?? "").trim()) throw new Error("singularity.markHabit: habit is required");
    const [found0] = await ctx.fns.singularity.resolveId({ kind: "habit", values: [opts.habit] });
    const habit = await ctx.fns.singularity.checkId({ entity: "habit", id: found0, field: "singularity.markHabit: habit" });
    const date = (await ctx.fns.singularity.time({ value: opts.date })).date;
    const found = await ctx.fns.singularity.api({ path: "/v2/habit-progress", query: { habit, date } });
    // Only a record of this very habit and day may be changed, whatever the server's filter returned.
    const dayOf = async (v: unknown) => /T/.test(String(v ?? "")) ? (await ctx.fns.singularity.time({ value: String(v) })).date : String(v ?? "").slice(0, 10);
    let existing: any;
    for (const r of found?.progressRecords ?? []) if (!r.removed && r.habit === habit && await dayOf(r.date) === date) { existing = r; break; }
    const body = { habit, date, progress };
    const row = existing
        ? await ctx.fns.singularity.api({ method: "PATCH", path: `/v2/habit-progress/${existing.id}`, body })
        : await ctx.fns.singularity.api({ method: "POST", path: "/v2/habit-progress", body });
    return ctx.fns.singularity.compact({ kind: "habitProgress", item: { ...(row ?? { ...body, id: existing?.id }), date } });
}
