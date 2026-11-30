// Task lists. The views follow how Singularity itself (and singularity-mcp) defines them, in the person's
// timezone: today = planned before tomorrow, onlyToday = planned for today, overdue = planned before today,
// inbox = no project and no parent. Views list open tasks only (not done, not archived, not in the basket).

/**
 * Lists Singularity tasks by view, project, tag, planned date, status or text, in a compact shape.
 *
 * Use `view` for the everyday lists (today, onlyToday, overdue, inbox), `projectId`/`tag`/`from`/`to` to narrow,
 * and `query` for a case-insensitive text search in title and note (the API has no full-text search).
 * Archived tasks — including past instances of recurring tasks — are hidden unless `includeArchived` is set.
 *
 * @param opts.view today (planned before tomorrow), onlyToday, overdue (planned before today) or inbox (no project, no parent).
 * @param opts.projectId Only tasks of this project (`P-…`).
 * @param opts.tag Tag id (`A-…`) or tag title.
 * @param opts.from Planned start on or after this day or instant.
 * @param opts.to Planned start on or before this day (inclusive), or before this instant.
 * @param opts.status open, done or cancelled. Omitted: open for a view, any status otherwise.
 * @param opts.includeArchived Include archived tasks and past recurring instances. @default false
 * @param opts.query Case-insensitive text matched against title and note.
 * @param opts.limit Maximum tasks returned. @default 200 @minimum 1 @maximum 5000
 * @param opts.raw Return full API rows instead of the compact shape. @default false
 * @returns The tasks and the number that matched before `limit`.
 */
export default async function (ctx: Context, _session: Session | null, opts: {
    /** today (planned before tomorrow), onlyToday, overdue (planned before today) or inbox (no project, no parent). */
    view?: "today" | "onlyToday" | "overdue" | "inbox";
    /** Only tasks of this project (`P-…`). */
    projectId?: string;
    /** Tag id (`A-…`) or tag title. */
    tag?: string;
    /** Planned start on or after this day or instant. */
    from?: string;
    /** Planned start on or before this day (inclusive), or before this instant. */
    to?: string;
    /** open, done or cancelled. Omitted: open for a view, any status otherwise. */
    status?: "open" | "done" | "cancelled";
    /** Include archived tasks and past recurring instances. @default false */
    includeArchived?: boolean;
    /** Case-insensitive text matched against title and note. */
    query?: string;
    /** Maximum tasks returned. @default 200 @minimum 1 @maximum 5000 */
    limit?: number;
    /** Return full API rows instead of the compact shape. @default false */
    raw?: boolean;
} = {}): Promise<{ tasks: any[]; matched: number }> {
    const q: Record<string, any> = { "deleteDate.isSet": false };
    const status = opts.status ?? (opts.view ? "open" : undefined);
    if (status) q["checked.eq"] = { open: 0, done: 1, cancelled: 2 }[status];
    if (opts.includeArchived) { q.includeArchived = true; q.includeAllRecurrenceInstances = true; }
    if (opts.projectId) q["projectId.eq"] = opts.projectId;
    if (opts.from) q["start.gte"] = opts.from;
    if (opts.to) q["start.lt"] = /^\d{4}-\d{2}-\d{2}$/.test(opts.to) ? (await ctx.fns.singularity.time({ value: opts.to })).end : opts.to;
    if (opts.tag) q["tags.in"] = (await ctx.fns.singularity.resolveId({ kind: "tag", values: [opts.tag] }))[0];
    if (opts.view === "today" || opts.view === "onlyToday" || opts.view === "overdue") {
        const today = await ctx.fns.singularity.time({});
        if (opts.view === "today") q["start.lt"] = today.end;
        if (opts.view === "onlyToday") { q["start.gte"] = today.start; q["start.lt"] = today.end; }
        if (opts.view === "overdue") q["start.lt"] = today.start;
    } else if (opts.view === "inbox") {
        q["projectId.isSet"] = false;
        q["parent.isSet"] = false;
    } else if (opts.view) throw new Error(`singularity.tasks: unknown view ${opts.view}`);

    let rows = (await ctx.fns.singularity.listAll({ resource: "task", query: q })).items;
    // The server keeps archived instances out by default; a view must also never show archived or basket rows.
    rows = rows.filter((t: any) => !t.removed && !t.deleteDate && (opts.includeArchived || !t.journalDate));
    if (opts.query) {
        const needle = opts.query.toLowerCase();
        rows = rows.filter((t: any) => `${t.title ?? ""}\n${t.note ?? ""}`.toLowerCase().includes(needle));
    }
    const limit = Math.min(Math.max(Math.trunc(Number(opts.limit ?? 200)), 1), 5000);
    const out = rows.slice(0, limit);
    return {
        tasks: opts.raw ? out : await Promise.all(out.map((item: any) => ctx.fns.singularity.compact({ kind: "task", item }))),
        matched: rows.length,
    };
}
