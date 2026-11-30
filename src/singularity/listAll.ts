// Every Singularity list endpoint wraps its rows in a resource-specific key and pages with maxCount/offset.
// The server filters some rows after paging (recurring instances), so a short page does not mean the end:
// the loop follows pagination.total and stops on it, on an empty page, or on the item cap.

const KEYS: Record<string, string> = {
    project: "projects", "task-group": "taskGroups", task: "tasks", habit: "habits", "habit-progress": "progressRecords",
    "checklist-item": "checklistItems", tag: "tags", "time-stat": "timeStats", "kanban-status": "kanbanStatuses",
    "kanban-task-status": "kanbanTaskStatuses",
};
const PAGE = 1000;

/**
 * Reads every row of one Singularity list endpoint across pages, with the same filters and date handling as singularity.api.
 *
 * Use it when a function needs a complete list (all projects, all time entries of a period) rather than one page.
 * It unwraps the resource key (`tasks`, `progressRecords`, `timeStats`, …) and stops at `maxItems`, reporting `truncated`.
 *
 * @param opts.resource List resource: project, task-group, task, habit, habit-progress, checklist-item, tag, time-stat, kanban-status or kanban-task-status.
 * @param opts.query Filters passed to every page; maxCount, offset and paginationData are managed here.
 * @param opts.maxItems Stop after this many rows. @default 10000 @minimum 1 @maximum 50000
 * @returns The rows, the server's total and whether the cap cut the list.
 */
export default async function (ctx: Context, _session: Session | null, opts: {
    /** List resource: project, task-group, task, habit, habit-progress, checklist-item, tag, time-stat, kanban-status or kanban-task-status. */
    resource: string;
    /** Filters passed to every page; maxCount, offset and paginationData are managed here. */
    query?: Record<string, string | number | boolean | string[] | null | undefined>;
    /** Stop after this many rows. @default 10000 @minimum 1 @maximum 50000 */
    maxItems?: number;
}): Promise<{ items: any[]; total: number; truncated: boolean }> {
    const key = KEYS[opts?.resource];
    if (!key) throw new Error(`singularity.listAll: unknown resource ${opts?.resource}; one of ${Object.keys(KEYS).join(", ")}`);
    const maxItems = Math.min(Math.max(Math.trunc(Number(opts.maxItems ?? 10_000)), 1), 50_000);
    const items: any[] = [];
    let total = 0;
    for (let offset = 0, page = 0; page < 100; page++, offset += PAGE) {
        const res = await ctx.fns.singularity.api({
            path: `/v2/${opts.resource}`,
            query: { ...opts.query, maxCount: PAGE, offset, paginationData: true },
        });
        const rows: any[] = Array.isArray(res?.[key]) ? res[key] : [];
        total = Number(res?.pagination?.total ?? (offset + rows.length));
        for (const row of rows) {
            if (items.length >= maxItems) return { items, total, truncated: true };
            items.push(row);
        }
        if (offset + PAGE >= total || (rows.length === 0 && res?.pagination == null)) break;
    }
    return { items, total, truncated: items.length < total && items.length >= maxItems };
}
