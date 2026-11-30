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
    const last = await t.time({ value: opts.to });
    const first = await t.time({ value: opts.from ?? last.date, addDays: opts.from ? 0 : -6 });
    if (first.start > last.start) throw new Error("singularity.focus: from is after to");
    const now = await t.time({});
    // Calendar days need no timezone arithmetic: step the date in UTC.
    const days: string[] = [];
    for (let d = new Date(`${first.date}T00:00:00Z`); days.length < 400; d.setUTCDate(d.getUTCDate() + 1)) {
        const day = d.toISOString().slice(0, 10);
        if (day > last.date || day > now.date) break;
        days.push(day);
    }

    const allTasks = { includeArchived: true, includeAllRecurrenceInstances: true, "deleteDate.isSet": false };
    const [timeStats, tasks, projects, closed, overdue, habits, habitProgress] = await Promise.all([
        t.listAll({ resource: "time-stat", query: { "date.gte": first.start, "date.lt": last.end } }),
        t.listAll({ resource: "task", query: { ...allTasks, fields: "id,title,projectId,parent,recurrenceGeneratorId,start,journalDate,deleteDate,checked" } }),
        t.listAll({ resource: "project", query: { includeArchived: true } }),
        // Closed tasks: done in the period. Instances carry no completeLast; their archive date is when they were closed.
        t.listAll({ resource: "task", query: { ...allTasks, "checked.eq": 1, modifiedSince: first.start } }),
        t.listAll({ resource: "task", query: { "checked.eq": 0, "deleteDate.isSet": false, "start.lt": last.end < now.end ? last.end : now.start } }),
        t.listAll({ resource: "habit", query: {} }),
        t.listAll({ resource: "habit-progress", query: { "date.gte": first.date, "date.lte": last.date } }),
    ]);
    const inPeriod = (row: any) => {
        const at = row.completeLast ?? row.journalDate ?? (row.modificatedDate ? new Date(Number(row.modificatedDate)).toISOString() : null);
        return at && at >= first.start && at < last.end;
    };
    const known = new Map(tasks.items.map((x: any) => [x.id, x]));
    // An entry may point at a task the list did not return (deleted parent, server filter): read it by id.
    const missing = [...new Set(timeStats.items.map((s: any) => s.relatedTaskId).filter((id: any) => id && !known.has(id)))].slice(0, 50) as string[];
    let lookupFailed = 0;
    const extra = await Promise.all(missing.map(id => t.api({ path: `/v2/task/${id}` }).catch(() => { lookupFailed++; return null; })));
    for (const x of extra) if (x?.id) known.set(x.id, x);

    const truncated = [timeStats, tasks, closed, overdue].some(r => r.truncated);
    const report = await t.focusReport({
        from: first.date, to: last.date, days,
        timeStats: timeStats.items, tasks: [...known.values()], projects: projects.items,
        closed: closed.items.filter(inPeriod), overdue: overdue.items,
        habits: habits.items, habitProgress: habitProgress.items,
    });
    const warnings = [
        ...(truncated ? ["some lists hit the 10000-row cap; totals may be incomplete"] : []),
        ...(lookupFailed ? [`${lookupFailed} task(s) of time entries could not be read (deleted?); their time is unattributed`] : []),
    ];
    return warnings.length ? { ...report, warning: warnings.join("; ") } : report;
}
