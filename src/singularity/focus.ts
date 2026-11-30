/**
 * Shows where the person's time and effort went in a period: hours per project and task, tasks closed,
 * tasks overdue and habit days (done / deliberately skipped / missed).
 *
 * Use it for "what did I do this week", "where did my time go", "am I focused on the right projects".
 * Time comes from finished timer entries (pomodoro and stopwatch); recurring task instances are attributed to
 * their series and project. Days are local days in the `singularity.timezone` setting. Read-only.
 *
 * @param opts.from First day `YYYY-MM-DD`, inclusive. Omitted: 6 days before `to`.
 * @param opts.to Last day `YYYY-MM-DD`, inclusive. Omitted: today.
 * @returns period, time (hours, byProject with share %, byTask), closed, overdue and habits.
 */
export default async function (ctx: Context, _session: Session | null, opts: {
    /** First day `YYYY-MM-DD`, inclusive. Omitted: 6 days before `to`. */
    from?: string;
    /** Last day `YYYY-MM-DD`, inclusive. Omitted: today. */
    to?: string;
} = {}) {
    const t = ctx.fns.singularity;
    // A period given only by its start runs 7 days from it; one given by nothing is the last 7 days.
    const last = opts.to || !opts.from ? await t.time({ value: opts.to }) : await t.time({ value: opts.from, addDays: 6 });
    const first = await t.time({ value: opts.from ?? last.date, addDays: opts.from ? 0 : -6 });
    if (first.start > last.start) throw new Error(`singularity.focus: from (${first.date}) is after to (${last.date})`);
    const now = await t.time({});
    // Calendar days need no timezone arithmetic: step the date in UTC.
    const days: string[] = [];
    for (let d = new Date(`${first.date}T00:00:00Z`); days.length < 400; d.setUTCDate(d.getUTCDate() + 1)) {
        const day = d.toISOString().slice(0, 10);
        if (day > last.date || day > now.date) break;
        days.push(day);
    }

    const allTasks = { includeArchived: true, includeAllRecurrenceInstances: true, "deleteDate.isSet": false };
    // Completing or cancelling archives a task; the archive date is when it was closed (completeLast stays empty on instances).
    const closedIn = (checked: number) => t.listAll({ resource: "task", query: { ...allTasks, "checked.eq": checked, "journalDate.gte": first.start, "journalDate.lt": last.end } });
    const [timeStats, tasks, projects, closed, cancelled, overdue, habits, habitProgress] = await Promise.all([
        t.listAll({ resource: "time-stat", query: { "date.gte": first.start, "date.lt": last.end } }),
        t.listAll({ resource: "task", includeRemoved: true, query: { ...allTasks, fields: "id,title,projectId,parent,recurrenceGeneratorId,start,journalDate,deleteDate,checked" } }),
        t.listAll({ resource: "project", query: { includeArchived: true } }),
        closedIn(1),
        closedIn(2),
        t.listAll({ resource: "task", query: { "checked.eq": 0, "deleteDate.isSet": false, "start.lt": last.end < now.end ? last.end : now.start } }),
        t.listAll({ resource: "habit", query: { "status.eq": 0 } }),
        t.listAll({ resource: "habit-progress", query: { "date.gte": first.date, "date.lte": last.date } }),
    ]);
    const known = new Map(tasks.items.map((x: any) => [x.id, x]));
    // An entry may point at a task the list did not return (deleted for good, server filter): read it by id.
    const missing = [...new Set(timeStats.items.map((s: any) => s.relatedTaskId).filter((id: any) => id && !known.has(id)))].slice(0, 50) as string[];
    let lookupFailed = 0;
    const extra = await Promise.all(missing.map(id => t.api({ path: `/v2/task/${id}`, query: { includeRemoved: true } }).catch(() => { lookupFailed++; return null; })));
    for (const x of extra) if (x?.id) known.set(x.id, x);
    // A habit mark may come as a date-time (the UTC instant of a local midnight): name its local day.
    const progress = await Promise.all(habitProgress.items.map(async (r: any) =>
        /T/.test(String(r.date ?? "")) ? { ...r, date: (await t.time({ value: r.date })).date } : r));

    const truncated = [timeStats, tasks, closed, cancelled, overdue].some(r => r.truncated);
    const report = await t.focusReport({
        from: first.date, to: last.date, days,
        timeStats: timeStats.items, tasks: [...known.values()], projects: projects.items,
        closed: closed.items, cancelled: cancelled.items, overdue: overdue.items,
        habits: habits.items, habitProgress: progress,
    });
    const warnings = [
        ...(truncated ? ["some lists hit the 10000-row cap; totals may be incomplete"] : []),
        ...(lookupFailed ? [`${lookupFailed} task(s) of time entries could not be read (deleted?); their time is unattributed`] : []),
    ];
    return warnings.length ? { ...report, warning: warnings.join("; ") } : report;
}
