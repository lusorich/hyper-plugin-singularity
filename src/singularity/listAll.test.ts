import { afterEach, expect, test } from "bun:test";
import { fakeCtx, stubFetch } from "./fake.entry";

let stub: ReturnType<typeof stubFetch> | null = null;
afterEach(() => { stub?.restore(); stub = null; });

test("follows pagination.total even when the server returns a short page", async () => {
    stub = stubFetch({
        "GET /v2/task": (req) => {
            const offset = Number(req.url.searchParams.get("offset"));
            // Page 1 is short (server-side filtering), page 2 still has rows.
            const rows = offset === 0 ? Array.from({ length: 940 }, (_, i) => ({ id: `T-${i}` })) : [{ id: "T-last" }];
            return Response.json({ tasks: rows, pagination: { total: 1001, count: rows.length, offset } });
        },
    });
    const r = await fakeCtx().fns.singularity.listAll({ resource: "task", query: { checked: 0 } });
    expect(r.items.length).toBe(941);
    expect(r.items.at(-1).id).toBe("T-last");
    expect(stub.calls.map(c => c.url.searchParams.get("offset"))).toEqual(["0", "1000"]);
    expect(stub.calls[0]!.url.searchParams.get("paginationData")).toBe("true");
    expect(stub.calls[0]!.url.searchParams.get("checked")).toBe("0");
});

test("unwraps the resource key of habit progress and stops at maxItems", async () => {
    stub = stubFetch({ "GET /v2/habit-progress": Response.json({ progressRecords: [{ id: "1" }, { id: "2" }, { id: "3" }], pagination: { total: 3, count: 3, offset: 0 } }) });
    const r = await fakeCtx().fns.singularity.listAll({ resource: "habit-progress", maxItems: 2 });
    expect(r).toEqual({ items: [{ id: "1" }, { id: "2" }], total: 3, truncated: true });
});

test("rejects an unknown resource", async () => {
    await expect(fakeCtx().fns.singularity.listAll({ resource: "batch" })).rejects.toThrow("unknown resource");
});
