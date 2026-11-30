// Builds a task create/update body from friendly fields. Fields that delete or archive (deleteDate,
// showInBasket, journalDate) are not accepted here at all: deletion goes through singularity.remove,
// archiving through singularity.setTaskState.

const FORBIDDEN = ["deleteDate", "showInBasket", "journalDate"];
const PASS = ["projectId", "parent", "group", "start", "deadline", "useTime", "deferred"];

/**
 * Internal helper of the singularity plugin: converts friendly task fields into a Singularity task body for create or update.
 *
 * `priority` high|normal|low → 0|1|2, `note` plain text → Quill Delta string, `minutes` → timeLength,
 * `tags` → ids; `start`/`deadline` dates go through singularity.time so a day means the local day.
 * Refuses deleteDate, showInBasket and journalDate: deleting and archiving have their own functions.
 *
 * @param opts.fields Friendly task fields: title, note, priority, projectId, parent, group, start, deadline, useTime, minutes, tags, deferred.
 * @returns The API body.
 */
export default async function (ctx: Context, _session: Session | null, opts: {
    /** Friendly task fields: title, note, priority, projectId, parent, group, start, deadline, useTime, minutes, tags, deferred. */
    fields: Record<string, any>;
}): Promise<Record<string, unknown>> {
    const f = opts?.fields ?? {};
    for (const k of FORBIDDEN) if (k in f) throw new Error(`singularity: ${k} cannot be set here; use singularity.remove (with confirmation) or singularity.setTaskState`);
    const known = new Set([...PASS, "title", "note", "priority", "minutes", "tags"]);
    const unknown = Object.keys(f).filter(k => !known.has(k));
    if (unknown.length) throw new Error(`singularity: unknown task field(s) ${unknown.join(", ")}`);
    const body: Record<string, unknown> = {};
    if (f.title !== undefined) body.title = String(f.title);
    if (f.note !== undefined) body.note = await ctx.fns.singularity.noteDelta({ text: f.note });
    if (f.priority !== undefined) {
        const p = ({ high: 0, normal: 1, low: 2 } as Record<string, number>)[String(f.priority)] ?? (([0, 1, 2] as unknown[]).includes(f.priority) ? f.priority : undefined);
        if (p === undefined) throw new Error("singularity: priority must be high, normal or low");
        body.priority = p;
    }
    if (f.minutes !== undefined) body.timeLength = Number(f.minutes);
    if (f.tags !== undefined) body.tags = await ctx.fns.singularity.resolveId({ kind: "tag", values: (Array.isArray(f.tags) ? f.tags : [f.tags]).map(String) });
    for (const k of PASS) if (f[k] !== undefined) body[k] = f[k];
    for (const k of ["start", "deadline"]) {
        if (typeof body[k] === "string" && body[k]) body[k] = (await ctx.fns.singularity.time({ value: body[k] as string })).instant;
    }
    const s = ctx.fns.singularity;
    if (body.projectId != null) await s.checkId({ entity: "project", id: body.projectId, field: "singularity: projectId" });
    if (body.parent != null) await s.checkId({ entity: "task", id: body.parent, field: "singularity: parent" });
    if (body.group != null) await s.checkId({ entity: "taskGroup", id: body.group, field: "singularity: group" });
    return body;
}
