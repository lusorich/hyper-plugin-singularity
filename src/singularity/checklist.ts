/**
 * Adds a checklist item to a Singularity task, or checks / unchecks / renames an existing one. Runs at once.
 *
 * Give `taskId` + `title` to add; give `id` with `done` and/or `title` to change. Deleting an item is singularity.remove.
 *
 * @param opts.id Checklist item id to change; omitted adds a new item.
 * @param opts.taskId Task id (`T-…`) to add the item to.
 * @param opts.title Item text.
 * @param opts.done Checked state. When adding, omitted means unchecked; when changing, omitted means unchanged.
 * @returns The item, compact.
 */
export default async function (ctx: Context, _session: Session | null, opts: {
    /** Checklist item id to change; omitted adds a new item. */
    id?: string;
    /** Task id (`T-…`) to add the item to. */
    taskId?: string;
    /** Item text. */
    title?: string;
    /** Checked state. When adding, omitted means unchecked; when changing, omitted means unchanged. */
    done?: boolean;
}): Promise<Record<string, unknown>> {
    const o = opts ?? ({} as any);
    if (!o.id) {
        await ctx.fns.singularity.checkId({ entity: "task", id: o.taskId, field: "singularity.checklist: taskId" });
        if (!String(o.title ?? "").trim()) throw new Error("singularity.checklist: title is required to add an item");
        const row = await ctx.fns.singularity.api({ method: "POST", path: "/v2/checklist-item", body: { parent: o.taskId, title: o.title, done: !!o.done } });
        return ctx.fns.singularity.compact({ kind: "checklistItem", item: row });
    }
    await ctx.fns.singularity.checkId({ entity: "checklistItem", id: o.id, field: "singularity.checklist: id" });
    if (o.title === undefined && o.done === undefined) throw new Error("singularity.checklist: nothing to change");
    let row: any = null;
    if (o.title !== undefined) row = await ctx.fns.singularity.api({ method: "PATCH", path: `/v2/checklist-item/${o.id}`, body: { title: o.title } });
    if (o.done !== undefined) row = await ctx.fns.singularity.api({ method: "POST", path: `/v2/checklist-item/${o.id}/${o.done ? "check" : "uncheck"}` }) ?? row;
    return row && row.id ? ctx.fns.singularity.compact({ kind: "checklistItem", item: row }) : { id: o.id, ...(o.title !== undefined ? { title: o.title } : {}), ...(o.done !== undefined ? { done: o.done } : {}) };
}
