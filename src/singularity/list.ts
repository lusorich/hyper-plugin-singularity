// The simple lists — everything that is not a task list or a time report — share one function: they differ
// only in resource, parent filter and compact shape.

const KINDS = {
    projects: { resource: "project", kind: "project", parent: "parent" },
    taskGroups: { resource: "task-group", kind: "taskGroup", parent: "parent" },
    habits: { resource: "habit", kind: "habit", parent: null },
    habitProgress: { resource: "habit-progress", kind: "habitProgress", parent: "habit" },
    tags: { resource: "tag", kind: "tag", parent: "parent" },
    checklist: { resource: "checklist-item", kind: "checklistItem", parent: "parent" },
} as const;

/**
 * Lists Singularity projects, task groups (sections), habits, habit progress, tags or checklist items in a compact shape.
 *
 * Use `parent` to narrow: the project of task groups, the habit of progress records, the task of checklist
 * items, the parent project or tag. Habit progress takes `from`/`to` days. For tasks use singularity.tasks,
 * for time use singularity.timeStats.
 *
 * @param opts.what projects, taskGroups, habits, habitProgress, tags or checklist.
 * @param opts.parent Parent id: project of task groups (`P-…`), habit of progress (`HB-…`), task of checklist items (`T-…`), parent project or tag.
 * @param opts.from habitProgress only: first day, inclusive.
 * @param opts.to habitProgress only: last day, inclusive.
 * @param opts.includeArchived projects and habits: include archived ones. @default false
 * @param opts.raw Return full API rows instead of the compact shape. @default false
 * @returns The rows.
 */
export default async function (ctx: Context, _session: Session | null, opts: {
    /** projects, taskGroups, habits, habitProgress, tags or checklist. */
    what: "projects" | "taskGroups" | "habits" | "habitProgress" | "tags" | "checklist";
    /** Parent id: project of task groups (`P-…`), habit of progress (`HB-…`), task of checklist items (`T-…`), parent project or tag. */
    parent?: string;
    /** habitProgress only: first day, inclusive. */
    from?: string;
    /** habitProgress only: last day, inclusive. */
    to?: string;
    /** projects and habits: include archived ones. @default false */
    includeArchived?: boolean;
    /** Return full API rows instead of the compact shape. @default false */
    raw?: boolean;
}): Promise<any[]> {
    const spec = Object.hasOwn(KINDS, opts?.what) ? KINDS[opts.what] : undefined;
    if (!spec) throw new Error(`singularity.list: what must be one of ${Object.keys(KINDS).join(", ")}`);
    const q: Record<string, any> = {};
    if (opts.parent && spec.parent) q[spec.parent] = opts.parent;
    if (opts.includeArchived && (opts.what === "projects" || opts.what === "habits")) q.includeArchived = true;
    if (opts.what === "habitProgress") {
        if (opts.from) q["date.gte"] = opts.from;
        if (opts.to) q["date.lte"] = opts.to;
    } else if (opts.from || opts.to) throw new Error("singularity.list: from/to apply to habitProgress only");
    const rows = (await ctx.fns.singularity.listAll({ resource: spec.resource, query: q })).items;
    if (opts.raw) return rows;
    // A habit mark may come as a date-time (the UTC instant of a local midnight): name its local day, as focus does.
    if (opts.what === "habitProgress") for (const r of rows) if (/T/.test(String(r.date ?? ""))) r.date = (await ctx.fns.singularity.time({ value: r.date })).date;
    return Promise.all(rows.map((item: any) => ctx.fns.singularity.compact({ kind: spec.kind, item })));
}
