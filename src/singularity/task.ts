/**
 * Reads one Singularity task by id, with its checklist items.
 *
 * Works for archived tasks and for recurring instances (`T-<uuid>-YYYYMMDD`) that the lists hide by default.
 *
 * @param opts.id Task id (`T-…`).
 * @param opts.raw Return the full API row instead of the compact shape. @default false
 * @returns The task with a `checklist` array.
 */
export default async function (ctx: Context, _session: Session | null, opts: {
    /** Task id (`T-…`). */
    id: string;
    /** Return the full API row instead of the compact shape. @default false */
    raw?: boolean;
}): Promise<Record<string, any>> {
    if (!/^T-[\w-]+$/.test(String(opts?.id ?? ""))) throw new Error("singularity.task: id must be a task id (T-…)");
    const [row, checklist] = await Promise.all([
        ctx.fns.singularity.api({ path: `/v2/task/${opts.id}` }),
        ctx.fns.singularity.list({ what: "checklist", parent: opts.id, raw: opts.raw }),
    ]);
    const task = opts.raw ? row : await ctx.fns.singularity.compact({ kind: "task", item: row });
    return { ...task, checklist };
}
