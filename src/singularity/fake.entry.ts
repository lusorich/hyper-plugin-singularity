// Test kit (the `.entry.ts` suffix keeps the scanner away): a minimal ctx whose `ctx.fns.singularity.*`
// are the real files of this plugin, plus a scripted `fetch` that records every request.

import { readdirSync } from "node:fs";
import { join } from "node:path";

export type Recorded = { method: string; url: URL; headers: Headers; body: any; redirect?: string };
export type Reply = Response | ((req: Recorded) => Response | Promise<Response>);

export function fakeCtx(opts: { token?: string | null; tz?: string; env?: Record<string, string> } = {}) {
    const ns: Record<string, any> = {};
    const ctx: any = {
        env: opts.env ?? {},
        state: {},
        fns: {
            singularity: ns,
            secrets: {
                // Only the plugin's declared secret has a value, so a read of any other reference fails the test.
                get: async ({ ref }: { ref: string }) => {
                    if (ref !== "secret://singularity/api-token") throw new Error(`fake ctx: unexpected secret ${ref}`);
                    return opts.token === undefined ? "test-token-abc" : opts.token;
                },
                resolve: async () => { throw new Error("secrets.resolve must not be used"); },
            },
            settings: {
                getString: async ({ module, key, fallback }: any) => {
                    if (module !== "singularity" || key !== "timezone") throw new Error(`fake ctx: unexpected setting ${module}.${key}`);
                    return opts.tz ?? fallback;
                },
            },
        },
    };
    for (const file of readdirSync(import.meta.dir)) {
        if (!/^[a-z]\w*\.ts$/.test(file) || file.endsWith(".test.ts") || file.endsWith(".entry.ts")) continue;
        const name = file.replace(/\.ts$/, "");
        ns[name] = async (o: any) => (await import(join(import.meta.dir, file))).default(ctx, null, o);
    }
    return ctx;
}

/** Replaces globalThis.fetch: `routes` maps "METHOD /v2/path" (no query) to a reply; unknown requests get 404. */
export function stubFetch(routes: Record<string, Reply | Reply[]>) {
    const original = globalThis.fetch;
    const calls: Recorded[] = [];
    const queues: Record<string, Reply[]> = {};
    for (const [k, v] of Object.entries(routes)) queues[k] = Array.isArray(v) ? [...v] : [v];
    globalThis.fetch = (async (input: any, init?: any) => {
        const req = new Request(input, init);
        const text = init?.body ? String(init.body) : "";
        const rec: Recorded = { method: req.method, url: new URL(req.url), headers: req.headers, body: text ? JSON.parse(text) : undefined, redirect: init?.redirect };
        calls.push(rec);
        const key = `${rec.method} ${rec.url.pathname}`;
        const q = queues[key];
        if (!q || q.length === 0) return Response.json({ statusCode: 404, message: `no stub for ${key}` }, { status: 404 });
        const reply = q.length > 1 ? q.shift()! : q[0]!;
        const res = typeof reply === "function" ? await reply(rec) : reply;
        return res.clone();
    }) as any;
    return { calls, restore: () => { globalThis.fetch = original; } };
}
