import { afterEach, describe, expect, test } from "bun:test";
import { fakeCtx, stubFetch } from "./fake.entry";

let stub: ReturnType<typeof stubFetch> | null = null;
afterEach(() => { stub?.restore(); stub = null; });

describe("singularity.api", () => {
    test("GET sends the bearer token and returns the parsed body", async () => {
        stub = stubFetch({ "GET /v2/project": Response.json({ projects: [{ id: "P-1" }] }) });
        const r = await fakeCtx().fns.singularity.api({ path: "/v2/project", query: { maxCount: 10, skip: null } });
        expect(r).toEqual({ projects: [{ id: "P-1" }] });
        expect(stub.calls[0]!.headers.get("authorization")).toBe("Bearer test-token-abc");
        expect(stub.calls[0]!.url.search).toBe("?maxCount=10");
    });

    test("task and time-stat date filters become UTC instants of the local day", async () => {
        stub = stubFetch({ "GET /v2/task": Response.json({ tasks: [] }), "GET /v2/time-stat": Response.json({ timeStats: [] }) });
        const ctx = fakeCtx({ tz: "Europe/Belgrade" });
        await ctx.fns.singularity.api({ path: "/v2/task", query: { "start.lt": "2026-12-01", "deadline.gte": "2026-12-01T10:00:00+03:00" } });
        await ctx.fns.singularity.api({ path: "/v2/time-stat", query: { "date.gte": "2026-03-01" } });
        expect(stub.calls[0]!.url.searchParams.get("start.lt")).toBe("2026-11-30T23:00:00.000Z");
        expect(stub.calls[0]!.url.searchParams.get("deadline.gte")).toBe("2026-12-01T07:00:00.000Z");
        expect(stub.calls[1]!.url.searchParams.get("date.gte")).toBe("2026-02-28T23:00:00.000Z");
    });

    test("habit-progress dates stay calendar days", async () => {
        stub = stubFetch({ "GET /v2/habit-progress": Response.json({ progressRecords: [] }) });
        await fakeCtx({ tz: "Europe/Belgrade" }).fns.singularity.api({ path: "/v2/habit-progress", query: { "date.gte": "2026-03-01T12:00:00Z", date: "2026-03-05" } });
        expect(stub.calls[0]!.url.searchParams.get("date.gte")).toBe("2026-03-01");
        expect(stub.calls[0]!.url.searchParams.get("date")).toBe("2026-03-05");
    });

    test("POST and PATCH run without confirmation", async () => {
        stub = stubFetch({ "POST /v2/task": Response.json({ id: "T-1" }), "PATCH /v2/task/T-1": Response.json({ id: "T-1" }) });
        const ctx = fakeCtx();
        await ctx.fns.singularity.api({ method: "POST", path: "/v2/task", body: { title: "x" } });
        await ctx.fns.singularity.api({ method: "PATCH", path: "/v2/task/T-1", body: { title: "y", deleteDate: null } });
        expect(stub.calls.map(c => c.method)).toEqual(["POST", "PATCH"]);
        expect(stub.calls[0]!.body).toEqual({ title: "x" });
    });

    test("204 No Content returns null", async () => {
        stub = stubFetch({ "DELETE /v2/task/T-1": new Response(null, { status: 204 }) });
        expect(await fakeCtx().fns.singularity.api({ method: "DELETE", path: "/v2/task/T-1", confirm: true })).toBeNull();
    });
});

describe("singularity.api deletion guard", () => {
    // `why` names the refusal that must happen, so a refusal for another reason does not pass the test.
    const CONFIRM = /deletes data; ask the person first/, BULK = /repeat with bulk: true/, PATH = /path must look like/;
    const refused = async (opts: any, why: RegExp = CONFIRM) => {
        stub = stubFetch({});
        let tokenRead = false;
        const ctx = fakeCtx();
        ctx.fns.secrets.get = async () => { tokenRead = true; return "test-token-abc"; };
        await expect(ctx.fns.singularity.api(opts)).rejects.toThrow(why);
        expect(tokenRead).toBe(false);
        expect(stub.calls.length).toBe(0);
    };

    test("DELETE in any case needs confirm", async () => {
        await refused({ method: "DELETE", path: "/v2/task/T-1" });
        await refused({ method: "delete", path: "/v2/task/T-1" });
    });
    test("batch needs confirm", async () => { await refused({ method: "POST", path: "/v2/batch", body: { operations: [] } }); });
    test("moving to the basket through a body needs confirm", async () => {
        await refused({ method: "PATCH", path: "/v2/task/T-1", body: { deleteDate: "2026-01-01T00:00:00.000Z" } });
        await refused({ method: "POST", path: "/v2/project", body: { title: "x", showInBasket: true } });
    });
    test("disguised paths are normalised before the check", async () => {
        await refused({ method: "POST", path: "/V2//batch/" });
        await refused({ method: "POST", path: "/v2/%62atch" });
    });
    test("a collection DELETE needs bulk even with confirm", async () => {
        await refused({ method: "DELETE", path: "/v2/time-stat", confirm: true }, BULK);
    });
    test("a batch is checked operation by operation", async () => {
        await refused({ method: "POST", path: "/v2/batch", confirm: true, body: { operations: [{ method: "DELETE", path: "/v2/time-stat" }] } }, BULK);
        await refused({ method: "POST", path: "/v2/batch", confirm: true, body: { operations: [{ method: "DELETE", path: "/v2//Time-Stat/" }] } }, BULK);
        await refused({ method: "POST", path: "/v2/batch", confirm: true, body: { operations: [{ method: "GET", path: "https://evil.example/v2/task" }] } }, PATH);
        await refused({ method: "PATCH", path: "/v2/habit/HB-1", body: { status: 3 } });
    });
    test("redirects are never followed with the token", async () => {
        stub = stubFetch({ "GET /v2/tag": Response.json({ tags: [] }) });
        await fakeCtx().fns.singularity.api({ path: "/v2/tag" });
        expect(stub.calls[0]!.redirect).toBe("error");
    });
    test("unsafe paths are refused", async () => {
        stub = stubFetch({});
        const api = fakeCtx().fns.singularity.api;
        await expect(api({ path: "/v2/task/%2e%2e/project" })).rejects.toThrow("path");
        await expect(api({ path: "https://evil.example/v2/task" })).rejects.toThrow("path");
        await expect(api({ path: "/v1/task" })).rejects.toThrow("path");
        expect(stub.calls.length).toBe(0);
    });
});

describe("singularity.api errors and retries", () => {
    test("retries a GET on 503 and 429, never a POST", async () => {
        stub = stubFetch({
            "GET /v2/tag": [new Response("", { status: 503 }), new Response("", { status: 429, headers: { "retry-after": "0" } }), Response.json({ tags: [] })],
            "POST /v2/tag": [new Response("", { status: 503 }), Response.json({ id: "A-1" })],
        });
        const api = fakeCtx().fns.singularity.api;
        expect(await api({ path: "/v2/tag" })).toEqual({ tags: [] });
        await expect(api({ method: "POST", path: "/v2/tag", body: { title: "x" } })).rejects.toThrow("503");
        expect(stub.calls.filter(c => c.method === "POST").length).toBe(1);
    });

    test("the token never appears in an error", async () => {
        stub = stubFetch({ "GET /v2/task": Response.json({ statusCode: 401, message: "bad token test-token-abc" }, { status: 401 }) });
        const err = await fakeCtx().fns.singularity.api({ path: "/v2/task" }).catch((e: Error) => e);
        expect(String(err.message)).toContain("401");
        expect(String(err.message)).not.toContain("test-token-abc");
    });

    test("a missing token says where to save it", async () => {
        stub = stubFetch({});
        await expect(fakeCtx({ token: null }).fns.singularity.api({ path: "/v2/task" })).rejects.toThrow("secret://singularity/api-token");
    });

    test("the token comes only from the declared secret, never from env", async () => {
        stub = stubFetch({ "GET /v2/tag": Response.json({ tags: [] }) });
        await fakeCtx({ env: { SINGULARITY_API_TOKEN: "env-token" } }).fns.singularity.api({ path: "/v2/tag" });
        expect(stub.calls[0]!.headers.get("authorization")).toBe("Bearer test-token-abc");
    });

    test("a failing secret store gives a clear error without details", async () => {
        stub = stubFetch({});
        const ctx = fakeCtx();
        ctx.fns.secrets.get = async () => { throw new Error("vault locked: secret-detail"); };
        const err = await ctx.fns.singularity.api({ path: "/v2/task" }).catch((e: Error) => e);
        expect(err.message).toContain("could not be read");
        expect(err.message).not.toContain("secret-detail");
    });

    test("a 404 becomes an error with the API message", async () => {
        stub = stubFetch({});
        await expect(fakeCtx().fns.singularity.api({ path: "/v2/task/T-x" })).rejects.toThrow("404");
    });
});
