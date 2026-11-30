// The pure half of singularity.focus: everything is given, nothing is fetched, so tests write the inputs by hand.

type Row = Record<string, any>;

/**
 * Internal helper of singularity.focus: aggregates already-loaded Singularity data into a focus report: time per project and task, closed tasks,
 * overdue tasks and habit days. Pure: it reads nothing and is what singularity.focus calls after loading.
 *
 * Time entries are attributed through their task (recurring instances folded into their series) to its project,
 * or to its parent task's project for a subtask; entries without a known task and tasks without a project get
 * their own rows. Closed and overdue lists show one row per task with `times` for repeated occurrences; the long
 * lists are cut to `top` rows, the counts are full. Habits count only active ones; `missed` means no mark that day
 * (the API exposes no habit schedule).
 *
 * @param opts.from First day of the period `YYYY-MM-DD`.
 * @param opts.to Last day of the period `YYYY-MM-DD`, inclusive.
 * @param opts.days The local days of the period that have already started, `YYYY-MM-DD`.
 * @param opts.timeStats Raw time entries of the period.
 * @param opts.tasks Raw tasks that the entries, closed and overdue lists refer to (any superset).
 * @param opts.projects Raw projects.
 * @param opts.closed Raw tasks completed in the period.
 * @param opts.cancelled Raw tasks cancelled in the period.
 * @param opts.overdue Raw open tasks planned before the end of the period.
 * @param opts.habits Raw active habits.
 * @param opts.habitProgress Raw habit progress records of the period.
 * @param opts.top Rows kept in byTask, closed and overdue. @default 20 @minimum 1
 * @returns The report.
 */
export default function (_ctx: Context, _session: Session | null, opts: {
    /** First day of the period `YYYY-MM-DD`. */
    from: string;
    /** Last day of the period `YYYY-MM-DD`, inclusive. */
    to: string;
    /** The local days of the period that have already started, `YYYY-MM-DD`. */
    days: string[];
    /** Raw time entries of the period. */
    timeStats: Row[];
    /** Raw tasks that the entries, closed and overdue lists refer to (any superset). */
    tasks: Row[];
    /** Raw projects. */
    projects: Row[];
    /** Raw tasks completed in the period. */
    closed: Row[];
    /** Raw tasks cancelled in the period. */
    cancelled?: Row[];
    /** Raw open tasks planned before the end of the period. */
    overdue: Row[];
    /** Raw active habits. */
    habits: Row[];
    /** Raw habit progress records of the period. */
    habitProgress: Row[];
    /** Rows kept in byTask, closed and overdue. @default 20 @minimum 1 */
    top?: number;
}) {
    const hours = (s: number) => Math.round(s / 36) / 100;
    const taskById = new Map(opts.tasks.map(t => [t.id, t]));
    const projectById = new Map(opts.projects.map(p => [p.id, p]));
    const projectOf = (t: Row | undefined): string | null => {
        for (let i = 0; t && i < 10; i++) {
            if (t.projectId) return t.projectId;
            t = t.parent ? taskById.get(t.parent) : undefined;
        }
        return null;
    };
    // A project deleted for good is gone from the API while old time entries still point into it.
    const projectTitle = (id: string | null) => id ? (projectById.get(id)?.title ?? "(deleted project)") : "(no project)";

    const perTask = new Map<string, { seconds: number; entries: number }>();
    const perProject = new Map<string | null, number>();
    let total = 0, unknownTask = 0;
    const titleByKey = new Map<string, Row>();
    for (const s of opts.timeStats) {
        if (s.removed) continue;
        const sec = Number(s.secondsPassed) || 0;
        total += sec;
        const task = s.relatedTaskId ? taskById.get(s.relatedTaskId) : undefined;
        if (!task) unknownTask += sec;
        // Recurring instances are folded into their series (even when the series row itself is not loaded).
        const key = task ? (task.recurrenceGeneratorId ?? task.id) : "(unknown task)";
        const cur = perTask.get(key) ?? { seconds: 0, entries: 0 };
        cur.seconds += sec; cur.entries += 1; perTask.set(key, cur);
        if (task && !titleByKey.has(key)) titleByKey.set(key, task);
        const pid = projectOf(task);
        perProject.set(pid, (perProject.get(pid) ?? 0) + sec);
    }

    const byProject = [...perProject.entries()].sort((a, b) => b[1] - a[1]).map(([id, sec]) => ({
        projectId: id, project: projectTitle(id), hours: hours(sec), share: total ? Math.round((sec / total) * 100) : 0,
    }));
    const byTask = [...perTask.entries()].sort((a, b) => b[1].seconds - a[1].seconds).map(([id, v]) => {
        const t = taskById.get(id) ?? titleByKey.get(id);
        return { taskId: t ? id : null, task: t?.title ?? id, project: projectTitle(projectOf(t)), hours: hours(v.seconds), entries: v.entries };
    });

    // Closed and overdue tasks: one row per task, occurrences of a recurring task counted together.
    const group = (rows: Row[]) => {
        const out = new Map<string, Row>();
        for (const t of rows) {
            const key = t.recurrenceGeneratorId ?? t.id;
            const g = out.get(key);
            if (g) { g.times++; if (t.start && (!g.start || t.start < g.start)) g.start = t.start; continue; }
            out.set(key, { id: key, title: t.title, project: projectTitle(projectOf(t)), ...(t.start ? { start: t.start } : {}), times: 1 });
        }
        return [...out.values()].map(g => g.times === 1 ? (({ times, ...rest }) => rest)(g) : g).sort((a, b) => (b.times ?? 1) - (a.times ?? 1));
    };
    const seen = new Set<string>();
    const once = (rows: Row[]) => rows.filter(t => !seen.has(t.id) && seen.add(t.id));
    const closedRows = once(opts.closed);
    const closed = group(closedRows);
    const cancelled = once(opts.cancelled ?? []);
    const overdueRows = opts.overdue.filter(t => !t.journalDate && !t.deleteDate && !t.removed);
    const overdue = group(overdueRows);
    const top = opts.top ?? 20;

    const days = opts.days;
    const habits = opts.habits.filter(h => !h.removed && (h.status ?? 0) === 0).map(h => {
        const mark = new Map<string, number>();
        for (const r of opts.habitProgress) if (r.habit === h.id && !r.removed) mark.set(String(r.date).slice(0, 10), Number(r.progress));
        const done = days.filter(d => mark.get(d) === 2);
        const skipped = days.filter(d => mark.get(d) === 1);
        const missed = days.filter(d => !mark.has(d) || mark.get(d) === 0);
        return { habitId: h.id, habit: h.title, done: done.length, skipped: skipped.length, missed: missed.length, missedDays: missed };
    });

    return {
        period: { from: opts.from, to: opts.to, days: days.length },
        time: { hours: hours(total), entries: opts.timeStats.filter(s => !s.removed).length, unattributedHours: hours(unknownTask), byProject, byTask: byTask.slice(0, top), tasksWithTime: byTask.length },
        closed: { count: closedRows.length, cancelled: cancelled.length, tasks: closed.slice(0, top) },
        overdue: { count: overdueRows.length, tasks: overdue.slice(0, top) },
        habits,
    };
}
