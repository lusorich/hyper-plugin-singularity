// Calendar arithmetic in the person's timezone. Singularity stores a local day as the UTC instant of its
// local midnight (1 Dec in UTC+1 is 2026-11-30T23:00:00.000Z), so every "today", "overdue" and day bucket
// goes through here instead of `new Date().toISOString().slice(0, 10)`.

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function offsetMs(tz: string, at: number): number {
    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).formatToParts(new Date(at));
    const n = (type: string) => Number(parts.find(p => p.type === type)?.value);
    return Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second")) - Math.floor(at / 1000) * 1000;
}

function localDate(at: number, tz: string): string {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(at));
}

function shiftDay(day: string, days: number): string {
    const [y, m, d] = day.split("-").map(Number);
    return new Date(Date.UTC(y!, m! - 1, d! + days)).toISOString().slice(0, 10);
}

function localMidnight(day: string, tz: string): number {
    const [y, m, d] = day.split("-").map(Number);
    const guess = Date.UTC(y!, m! - 1, d!);
    const first = guess - offsetMs(tz, guess);
    const second = guess - offsetMs(tz, first);
    return second;
}

/**
 * Resolves a date or date-time to a calendar day in the Singularity timezone and returns that day's bounds
 * as the UTC instants the Singularity API expects.
 *
 * Use it for "today", "overdue", day buckets and any filter that must match how Singularity stores local days.
 * A date-only value (`2026-12-01`) names that local day; a date-time names the day it falls on; no value means now.
 *
 * @param opts.value Date `YYYY-MM-DD` or ISO date-time; omitted means the current moment.
 * @param opts.addDays Calendar days to add to the resolved day (negative goes back). @default 0
 * @param opts.tz IANA timezone; defaults to the `singularity.timezone` setting, then the system timezone.
 * @returns `date` (local `YYYY-MM-DD`), `start`/`end` (UTC ISO of that local midnight and the next one), `instant` (UTC ISO of the value, or of `start` for a date-only value) and the `tz` used.
 */
export default async function (ctx: Context, _session: Session | null, opts: {
    /** Date `YYYY-MM-DD` or ISO date-time; omitted means the current moment. */
    value?: string;
    /** Calendar days to add to the resolved day (negative goes back). @default 0 */
    addDays?: number;
    /** IANA timezone; defaults to the `singularity.timezone` setting, then the system timezone. */
    tz?: string;
} = {}): Promise<{ date: string; start: string; end: string; instant: string; tz: string }> {
    let tz = String(opts.tz ?? "").trim();
    if (!tz) tz = String(await ctx.fns.settings.getString({ module: "singularity", key: "timezone", scopeType: "global", fallback: "" }) ?? "").trim();
    if (!tz) tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); } catch { throw new Error(`singularity.time: unknown timezone ${tz}`); }

    const raw = opts.value == null ? "" : String(opts.value).trim();
    let day: string;
    let instant: number | null = null;
    if (!raw) { instant = Date.now(); day = localDate(instant, tz); }
    else if (DAY_RE.test(raw)) day = raw;
    else {
        const at = Date.parse(raw);
        if (Number.isNaN(at)) throw new Error(`singularity.time: not a date: ${raw}`);
        instant = at;
        day = localDate(at, tz);
    }
    if (opts.addDays) {
        // Keep the local wall-clock time across a DST change: shift by the distance between the two local midnights.
        const from = localMidnight(day, tz);
        day = shiftDay(day, Math.trunc(opts.addDays));
        if (instant != null) instant += localMidnight(day, tz) - from;
    }
    const start = localMidnight(day, tz);
    const end = localMidnight(shiftDay(day, 1), tz);
    return { date: day, start: new Date(start).toISOString(), end: new Date(end).toISOString(), instant: new Date(instant ?? start).toISOString(), tz };
}
