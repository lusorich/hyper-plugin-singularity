// Builds a task create/update body from friendly fields. Fields that delete or archive (deleteDate,
// showInBasket, journalDate) are not accepted here at all: deletion goes through singularity.remove,
// archiving through singularity.setTaskState.

const FORBIDDEN = ["deleteDate", "showInBasket", "journalDate"];
const PASS = ["projectId", "parent", "group", "start", "deadline", "useTime", "deferred", "isNote", "notifies", "alarmNotify", "externalId", "scheduleOrder", "parentOrder", "complete", "state"];

/**
 * Converts friendly task fields into a Singularity task body for create or update.
 *
 * `priority` high|normal|low → 0|1|2, `note` plain text → Quill Delta string, `minutes` → timeLength,
 * `tags` → ids; `start`/`deadline` dates go through singularity.time so a day means the local day.
 * Refuses deleteDate, showInBasket and journalDate: deleting and archiving have their own functions.
 *
 * @param opts.fields Friendly task fields: title, note, priority, projectId, parent, group, start, deadline, useTime, minutes, tags, deferred, isNote, notifies, externalId.
 * @returns The API body.
 */
export default async function (ctx: Context, _session: Session | null, opts: {
    /** Friendly task fields: title, note, priority, projectId, parent, group, start, deadline, useTime, minutes, tags, deferred, isNote, notifies, externalId. */
    fields: Record<string, any>;
}): Promise<Record<string, unknown>> {
    const f = opts?.fields ?? {};
    for (const k of FORBIDDEN) if (k in f) throw new Error(`singularity: ${k} cannot be set here; use singularity.remove (with confirmation) or singularity.setTaskState`);
    const known = new Set([...PASS, "title", "note", "priority", "minutes", "tags"]);
    const unknown = Object.keys(f).filter(k => !known.has(k));
    if (unknown.length) throw new Error(`singularity: unknown task field(s) ${unknown.join(", ")}`);
    const body: Record<string, unknown> = {};
    if (f.title !== undefined) body.title = String(f.title);
    if (f.note !== undefined) body.note = f.note === null || f.note === "" ? null : JSON.stringify([{ insert: String(f.note).replace(/\n?$/, "\n") }]);
    if (f.priority !== undefined) {
        const p = ({ high: 0, normal: 1, low: 2 } as Record<string, number>)[String(f.priority)] ?? (([0, 1, 2] as unknown[]).includes(f.priority) ? f.priority : undefined);
        if (p === undefined) throw new Error("singularity: priority must be high, normal or low");
        body.priority = p;
    }
    if (f.minutes !== undefined) body.timeLength = Number(f.minutes);
    if (f.tags !== undefined) {
        const tags: string[] = Array.isArray(f.tags) ? f.tags.map(String) : [String(f.tags)];
        const titles = tags.filter(t => !/^A-/.test(t));
        let byTitle = new Map<string, string>();
        if (titles.length) {
            const all = (await ctx.fns.singularity.listAll({ resource: "tag" })).items;
            byTitle = new Map(all.map((t: any) => [String(t.title).toLowerCase(), t.id]));
        }
        body.tags = tags.map(t => {
            if (/^A-/.test(t)) return t;
            const id = byTitle.get(t.toLowerCase());
            if (!id) throw new Error(`singularity: no tag titled "${t}"`);
            return id;
        });
    }
    for (const k of PASS) if (f[k] !== undefined) body[k] = f[k];
    for (const k of ["start", "deadline"]) {
        if (typeof body[k] === "string" && body[k]) body[k] = (await ctx.fns.singularity.time({ value: body[k] as string })).instant;
    }
    if (body.projectId != null && !/^P-/.test(String(body.projectId))) throw new Error("singularity: projectId must start with P-");
    if (body.parent != null && !/^T-/.test(String(body.parent))) throw new Error("singularity: parent must start with T-");
    if (body.group != null && !/^Q-/.test(String(body.group))) throw new Error("singularity: group must start with Q-");
    return body;
}
