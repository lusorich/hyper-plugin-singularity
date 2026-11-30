// One place that turns raw Singularity rows into the small shapes the plugin returns, so agents see the same
// field names everywhere and the context stays small.

const PRIORITY = ["high", "normal", "low"] as const;
const CHECKED = ["open", "done", "cancelled"] as const;
const HABIT_PROGRESS = ["empty", "skip", "done"] as const;

function iso(ms: unknown): string | null {
    if (ms == null || ms === "") return null;
    const n = Number(ms);
    if (Number.isFinite(n) && String(ms).match(/^\d+$/)) return new Date(n).toISOString();
    return String(ms);
}

function noteText(note: unknown, limit = 500): string | null {
    const text = fullNoteText(note);
    // Compact rows stay small; singularity.task with raw: true returns the whole note.
    return text && limit > 0 && text.length > limit ? `${text.slice(0, limit)}…` : text;
}

function fullNoteText(note: unknown): string | null {
    if (note == null || note === "") return null;
    try {
        const ops = JSON.parse(String(note));
        const list = Array.isArray(ops) ? ops : Array.isArray(ops?.ops) ? ops.ops : null;
        if (list) return list.map((op: any) => typeof op?.insert === "string" ? op.insert : "").join("").trim() || null;
    } catch { /* a plain-text note is returned as it is */ }
    return String(note);
}

/**
 * Internal helper of the singularity plugin: converts one raw Singularity row into the compact shape returned by the plugin's read functions.
 *
 * Tasks get readable `priority`/`status`, a plain-text `note` and ISO `modified`; time entries get `seconds`
 * and `source`; habit progress gets `progress` as done/skip/empty. Other kinds keep id, title and their main links.
 *
 * @param opts.kind Row kind: project, taskGroup, task, habit, habitProgress, tag, checklistItem or timeStat.
 * @param opts.item Raw row as returned by the Singularity API.
 * @param opts.noteLimit Characters of a note kept before it is cut; 0 keeps the whole note. @default 500 @minimum 0
 * @returns The compact row; null and empty fields are dropped.
 */
export default function (_ctx: Context, _session: Session | null, opts: {
    /** Row kind: project, taskGroup, task, habit, habitProgress, tag, checklistItem or timeStat. */
    kind: "project" | "taskGroup" | "task" | "habit" | "habitProgress" | "tag" | "checklistItem" | "timeStat";
    /** Raw row as returned by the Singularity API. */
    item: Record<string, any>;
    /** Characters of a note kept before it is cut; 0 keeps the whole note. @default 500 @minimum 0 */
    noteLimit?: number;
}): Record<string, unknown> {
    const x = opts.item ?? {};
    const limit = Math.max(0, Math.trunc(Number(opts.noteLimit ?? 500)) || 0);
    let out: Record<string, unknown>;
    switch (opts.kind) {
        case "project":
            out = { id: x.id, title: x.title, emoji: x.emoji, parent: x.parent, archived: x.journalDate ? true : undefined, inBasket: x.deleteDate ? true : undefined, note: noteText(x.note, limit), modified: iso(x.modificatedDate) };
            break;
        case "taskGroup":
            out = { id: x.id, title: x.title || (x.fake ? "(base)" : ""), projectId: x.parent, base: x.fake || undefined };
            break;
        case "task":
            out = {
                id: x.id, title: x.title, status: CHECKED[x.checked as 0 | 1 | 2] ?? x.checked, priority: PRIORITY[x.priority as 0 | 1 | 2] ?? x.priority,
                projectId: x.projectId, parent: x.parent, group: x.group, start: x.start, deadline: x.deadline,
                recurring: x.recurrence ? true : undefined, instanceOf: x.recurrenceGeneratorId,
                archived: x.journalDate ? true : undefined, closedAt: x.journalDate || undefined, inBasket: x.deleteDate ? true : undefined,
                tags: Array.isArray(x.tags) && x.tags.length ? x.tags : undefined, minutes: x.timeLength || undefined,
                note: noteText(x.note, limit), modified: iso(x.modificatedDate),
            };
            break;
        case "habit":
            out = { id: x.id, title: x.title, description: x.description, status: x.status, color: x.color };
            break;
        case "habitProgress":
            out = { id: x.id, habit: x.habit, date: String(x.date ?? "").slice(0, 10), progress: HABIT_PROGRESS[x.progress as 0 | 1 | 2] ?? x.progress };
            break;
        case "tag":
            out = { id: x.id, title: x.title, parent: x.parent };
            break;
        case "checklistItem":
            out = { id: x.id, taskId: x.parent, title: x.title, done: !!x.done };
            break;
        case "timeStat":
            out = { id: x.id, taskId: x.relatedTaskId, start: x.start, end: x.end, seconds: x.secondsPassed, source: x.source === 0 ? "pomodoro" : x.source === 1 ? "stopwatch" : undefined };
            break;
        default:
            throw new Error(`singularity.compact: unknown kind ${opts.kind}`);
    }
    for (const k of Object.keys(out)) if (out[k] == null || out[k] === "") delete out[k];
    return out;
}
