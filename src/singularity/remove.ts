const ENTITIES = {
    task: { path: "task", prefix: /^T-[\w-]+$/ },
    project: { path: "project", prefix: /^P-[\w-]+$/ },
    taskGroup: { path: "task-group", prefix: /^Q-[\w-]+$/ },
    habit: { path: "habit", prefix: /^HB-[\w-]+$/ },
    habitProgress: { path: "habit-progress", prefix: /^[\w-]+$/ },
    tag: { path: "tag", prefix: /^A-[\w-]+$/ },
    checklistItem: { path: "checklist-item", prefix: /^[\w-]+$/ },
    timeStat: { path: "time-stat", prefix: /^TS-[\w-]+$/ },
} as const;

/**
 * Deletes one Singularity object — only after the person explicitly agreed.
 *
 * Without `confirm: true` it refuses and changes nothing: first tell the person exactly what will be deleted
 * (title, id), ask, and repeat with `confirm: true` only on a clear yes. One id per call; there is no bulk delete.
 * To hide something without deleting, archive it (singularity.setTaskState / singularity.archiveProject).
 *
 * @param opts.entity task, project, taskGroup, habit, habitProgress, tag, checklistItem or timeStat.
 * @param opts.id Id of the object (`T-…`, `P-…`, `Q-…`, `HB-…`, `A-…`, `TS-…`).
 * @param opts.confirm Must be `true`, and only after the person explicitly agreed. @default false
 * @returns `{ entity, id, deleted: true }`.
 */
export default async function (ctx: Context, _session: Session | null, opts: {
    /** task, project, taskGroup, habit, habitProgress, tag, checklistItem or timeStat. */
    entity: keyof typeof ENTITIES;
    /** Id of the object (`T-…`, `P-…`, `Q-…`, `HB-…`, `A-…`, `TS-…`). */
    id: string;
    /** Must be `true`, and only after the person explicitly agreed. @default false */
    confirm?: boolean;
}): Promise<{ entity: string; id: string; deleted: true }> {
    const spec = ENTITIES[opts?.entity];
    if (!spec) throw new Error(`singularity.remove: entity must be one of ${Object.keys(ENTITIES).join(", ")}`);
    if (!spec.prefix.test(String(opts.id ?? ""))) throw new Error(`singularity.remove: ${String(opts.id)} is not a ${opts.entity} id`);
    if (opts.confirm !== true) throw new Error(`singularity.remove deletes ${opts.entity} ${opts.id}; tell the person what will be deleted, ask, and repeat with confirm: true only after a clear yes`);
    await ctx.fns.singularity.api({ method: "DELETE", path: `/v2/${spec.path}/${opts.id}`, confirm: true });
    return { entity: opts.entity, id: opts.id, deleted: true };
}
