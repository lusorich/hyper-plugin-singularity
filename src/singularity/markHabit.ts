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
    progress?: keyof typeof PROGRESS;
    /** Day `YYYY-MM-DD` (or a date-time on that day); omitted means today. */
    date?: string;
}): Promise<Record<string, unknown>> {
    const progress = PROGRESS[opts?.progress ?? "done"];
    if (progress === undefined) throw new Error("singularity.markHabit: progress must be done, skip or empty");
    let habit = String(opts?.habit ?? "").trim();
    if (!habit) throw new Error("singularity.markHabit: habit is required");
    if (!/^HB-/.test(habit)) {
        const all = (await ctx.fns.singularity.listAll({ resource: "habit" })).items;
        const hit = all.find((h: any) => String(h.title).toLowerCase() === habit.toLowerCase());
        if (!hit) throw new Error(`singularity.markHabit: no habit titled "${habit}"`);
        habit = hit.id;
    }
    const date = (await ctx.fns.singularity.time({ value: opts.date })).date;
    const found = await ctx.fns.singularity.api({ path: "/v2/habit-progress", query: { habit, date } });
    const existing = (found?.progressRecords ?? []).find((r: any) => !r.removed);
    const body = { habit, date, progress };
    const row = existing
        ? await ctx.fns.singularity.api({ method: "PATCH", path: `/v2/habit-progress/${existing.id}`, body })
        : await ctx.fns.singularity.api({ method: "POST", path: "/v2/habit-progress", body });
    return ctx.fns.singularity.compact({ kind: "habitProgress", item: row ?? { ...body, id: existing?.id } });
}
