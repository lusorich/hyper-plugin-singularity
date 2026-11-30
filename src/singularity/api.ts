// The one door to the Singularity REST API v2. Every other function of the plugin goes through it, so the
// safety rules live here once: deletions (DELETE, batch, a body that moves something to the basket) need
// confirm: true, a collection DELETE also needs bulk: true, and both checks run before the token is read.

const BASE = "https://api.singularity-app.com";
const TOKEN_REF = "secret://singularity/api-token";
const PATH_RE = /^\/v2\/[a-z][a-z-]*(\/[A-Za-z0-9][A-Za-z0-9_-]*(\/[a-z][a-z-]*)?)?$/;
// Filters that the server reads as an instant and rejects as a date-only value or with an offset.
const INSTANT_FILTERS: Record<string, string[]> = {
    task: ["start", "deadline", "completeLast", "journalDate", "deleteDate", "startDateFrom", "startDateTo"],
    project: ["journalDate", "deleteDate"],
    "time-stat": ["date", "dateFrom", "dateTo"],
};
// Filters that the server reads as a calendar day `YYYY-MM-DD`.
const DAY_FILTERS: Record<string, string[]> = { "habit-progress": ["date", "startDate", "endDate"] };
const OPS = new Set(["eq", "gt", "gte", "lt", "lte", "ne"]);

type Query = Record<string, string | number | boolean | string[] | null | undefined>;

function normalizePath(raw: string): string {
    let p = String(raw ?? "").trim();
    for (let i = 0; i < 3; i++) {
        let next: string;
        try { next = decodeURIComponent(p); } catch { throw new Error("singularity.api: path is not a valid API path"); }
        if (next === p) break;
        p = next;
    }
    p = p.replace(/\/{2,}/g, "/").replace(/\/+$/, "");
    const [head, v2, resource, ...rest] = p.split("/");
    p = [head, (v2 ?? "").toLowerCase(), (resource ?? "").toLowerCase(), ...rest].join("/");
    if (p.includes("..") || !PATH_RE.test(p)) throw new Error("singularity.api: path must look like /v2/<resource>[/<id>[/<action>]]");
    return p;
}

function movesToBasket(body: unknown): boolean {
    if (!body || typeof body !== "object") return false;
    const b = body as Record<string, unknown>;
    // Habit status 3 is DELETED; `removed` is the server's own deletion flag.
    return (b.deleteDate != null && b.deleteDate !== "") || b.showInBasket === true || b.removed === true || b.status === 3;
}

// A batch carries its own operations; each one is checked like a direct call, so a batch cannot smuggle a
// collection DELETE or a foreign path past the guard.
function batchNeedsBulk(body: unknown): boolean {
    const ops = (body as any)?.operations ?? (Array.isArray(body) ? body : null);
    if (ops == null) return false;
    if (!Array.isArray(ops)) throw new Error("singularity.api: batch body must have an operations array");
    let bulk = false;
    for (const op of ops) {
        const p = normalizePath(op?.path ?? op?.url ?? "");
        if (p.split("/").slice(2)[0] === "batch") throw new Error("singularity.api: a batch cannot contain a batch");
        if (String(op?.method ?? "").toUpperCase() === "DELETE" && p.split("/").length === 3) bulk = true;
    }
    return bulk;
}

/**
 * Calls one Singularity REST API v2 endpoint with the stored token, retries and the plugin's deletion guard.
 *
 * Use the named functions (singularity.tasks, createTask, remove, …) for ordinary work; use this for an endpoint
 * they do not cover. Reads and ordinary writes run at once. A DELETE, any `/v2/batch` call and a body that sets
 * `deleteDate` or `showInBasket: true` are deletions: they are refused unless `confirm: true` is passed after
 * the person explicitly agreed. A DELETE without an id (bulk delete by filters) additionally needs `bulk: true`.
 * Date filters are normalised per resource: task, project and time-stat filters become UTC instants of the
 * local day (`2026-12-01` → `2026-11-30T23:00:00.000Z` in UTC+1), habit-progress filters become `YYYY-MM-DD`.
 * GET is retried on network errors, 429 and 5xx; writes are never retried.
 *
 * @param opts.method HTTP method. @default GET
 * @param opts.path API path such as `/v2/task` or `/v2/task/T-123/complete`.
 * @param opts.query Query parameters; arrays become comma-separated lists, null/undefined are omitted.
 * @param opts.body JSON request body for POST and PATCH.
 * @param opts.confirm Must be `true` for deletions, and only after the person explicitly agreed. @default false
 * @param opts.bulk Must be `true` (with confirm) for a DELETE on a collection path, which deletes by filters. @default false
 * @param opts.timeoutMs Per-attempt timeout in milliseconds. @default 30000 @minimum 1000 @maximum 120000
 * @returns Parsed JSON response, or null for an empty response.
 */
export default async function (ctx: Context, _session: Session | null, opts: {
    /** HTTP method. @default GET */
    method?: "GET" | "POST" | "PATCH" | "DELETE";
    /** API path such as `/v2/task` or `/v2/task/T-123/complete`. */
    path: string;
    /** Query parameters; arrays become comma-separated lists, null/undefined are omitted. */
    query?: Query;
    /** JSON request body for POST and PATCH. */
    body?: unknown;
    /** Must be `true` for deletions, and only after the person explicitly agreed. @default false */
    confirm?: boolean;
    /** Must be `true` (with confirm) for a DELETE on a collection path, which deletes by filters. @default false */
    bulk?: boolean;
    /** Per-attempt timeout in milliseconds. @default 30000 @minimum 1000 @maximum 120000 */
    timeoutMs?: number;
}): Promise<any> {
    const method = String(opts?.method ?? "GET").toUpperCase();
    if (!["GET", "POST", "PATCH", "DELETE"].includes(method)) throw new Error(`singularity.api: unsupported method ${method}`);
    const path = normalizePath(opts?.path);
    const segments = path.split("/").slice(2);
    const resource = segments[0]!;

    const deletion = method === "DELETE" || resource === "batch" || movesToBasket(opts.body)
        || (Array.isArray((opts.body as any)?.operations) && (opts.body as any).operations.some((op: any) => movesToBasket(op?.body ?? op?.data)));
    if (deletion && opts.confirm !== true)
        throw new Error(`singularity.api: ${method} ${path} deletes data; ask the person first, then repeat with confirm: true`);
    const bulkDelete = (method === "DELETE" && segments.length === 1) || (resource === "batch" && batchNeedsBulk(opts.body));
    if (bulkDelete && opts.bulk !== true)
        throw new Error(`singularity.api: ${method} ${path} deletes everything matching filters (a DELETE without an id); repeat with bulk: true and confirm: true only if that is really intended`);

    const url = new URL(BASE + path);
    for (const [key, value] of Object.entries(opts.query ?? {})) {
        if (value === undefined || value === null) continue;
        let v = Array.isArray(value) ? value.join(",") : String(value);
        const [field, op] = key.split(".");
        const dated = (op === undefined || OPS.has(op)) && typeof value === "string";
        if (dated && INSTANT_FILTERS[resource]?.includes(field!)) v = (await ctx.fns.singularity.time({ value: v })).instant;
        else if (dated && DAY_FILTERS[resource]?.includes(field!)) v = (await ctx.fns.singularity.time({ value: v })).date;
        else if (field === "modifiedSince" && /^\d{4}-\d{2}-\d{2}$/.test(v)) v = (await ctx.fns.singularity.time({ value: v })).start;
        url.searchParams.set(key, v);
    }

    let token: string | null = null;
    try { token = String(await ctx.fns.secrets.get({ ref: TOKEN_REF }) ?? "").trim() || null; }
    catch { throw new Error(`singularity.api: the API token at ${TOKEN_REF} could not be read`); }
    if (!token) throw new Error(`Singularity API token is not configured; save it to ${TOKEN_REF} (plugin settings page)`);
    const scrub = (s: string) => s.split(token).join("***");

    const timeoutMs = Math.min(Math.max(Number(opts.timeoutMs ?? 30_000), 1000), 120_000);
    const attempts = method === "GET" ? 3 : 1;
    for (let attempt = 1; ; attempt++) {
        let res: Response;
        try {
            res = await fetch(url, {
                method,
                headers: { Authorization: `Bearer ${token}`, Accept: "application/json", ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}) },
                body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
                signal: AbortSignal.timeout(timeoutMs),
                // Never follow a redirect with the token attached.
                redirect: "error",
            });
        } catch (e) {
            if (attempt < attempts) { await Bun.sleep(200 * 2 ** (attempt - 1)); continue; }
            throw new Error(`Singularity API ${method} ${path}: network error (${scrub(String((e as Error)?.message ?? e)).slice(0, 200)})`);
        }
        if ((res.status === 429 || res.status >= 500) && attempt < attempts) {
            const after = Number(res.headers.get("retry-after"));
            await Bun.sleep(Number.isFinite(after) && after > 0 ? Math.min(after * 1000, 5000) : 200 * 2 ** (attempt - 1));
            continue;
        }
        const text = await res.text();
        let json: any = null;
        if (text) { try { json = JSON.parse(text); } catch { json = undefined; } }
        if (!res.ok) {
            const msg = json?.message ? (Array.isArray(json.message) ? json.message.join("; ") : String(json.message)) : `HTTP ${res.status}`;
            throw new Error(`Singularity API ${res.status} ${method} ${path}: ${scrub(msg).slice(0, 500)}`);
        }
        if (json === undefined) throw new Error(`Singularity API ${method} ${path}: non-JSON response`);
        return json;
    }
}
