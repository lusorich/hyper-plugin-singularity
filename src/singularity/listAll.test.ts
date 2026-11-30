import { afterEach, expect, test } from "bun:test";
import { fakeCtx, stubFetch } from "./fake.entry";

let stub: ReturnType<typeof stubFetch> | null = null;
afterEach(() => { stub?.restore(); stub = null; });

test("a short page moves the offset by the rows received, so a capped page skips nothing; overlaps are de-duplicated", async () => {
    stub = stubFetch({
        "GET /v2/task": (req) => {
            const offset = Number(req.url.searchParams.get("offset"));
            // Page 1 is short (the server capped it); page 2 overlaps it by one row.
            const rows = offset === 0 ? Array.from({ length: 940 }, (_, i) => ({ id: `T-${i}` })) : [{ id: "T-939" }, { id: "T-last" }];
            return Response.json({ tasks: rows, pagination: { total: 942, count: rows.length, offset } });
        },
    });
    const r = await fakeCtx().fns.singularity.listAll({ resource: "task", query: { checked: 0 } });
    expect(r.items.length).toBe(941);
    expect(r.items.at(-1).id).toBe("T-last");
    expect(r.truncated).toBe(false);
    expect(stub.calls.map(c => c.url.searchParams.get("offset"))).toEqual(["0", "940"]);
    expect(stub.calls[0]!.url.searchParams.get("paginationData")).toBe("true");
    expect(stub.calls[0]!.url.searchParams.get("checked")).toBe("0");
});

test("without pagination data it reads until an empty page; removed rows are dropped unless asked for", async () => {
    stub = stubFetch({
        "GET /v2/tag": (req) => Response.json({ tags: req.url.searchParams.get("offset") === "0" ? [{ id: "A-1" }, { id: "A-2", removed: true }] : [] }),
    });
    const r = await fakeCtx().fns.singularity.listAll({ resource: "tag" });
    expect(r).toEqual({ items: [{ id: "A-1" }], total: 2, truncated: false });
    expect(stub.calls.length).toBe(2);
    expect((await fakeCtx().fns.singularity.listAll({ resource: "tag", includeRemoved: true })).items.length).toBe(2);
    await expect(fakeCtx().fns.singularity.listAll({ resource: "constructor" })).rejects.toThrow("unknown resource");
});

test("unwraps the resource key of habit progress and stops at maxItems", async () => {
    stub = stubFetch({ "GET /v2/habit-progress": Response.json({ progressRecords: [{ id: "1" }, { id: "2" }, { id: "3" }], pagination: { total: 3, count: 3, offset: 0 } }) });
    const r = await fakeCtx().fns.singularity.listAll({ resource: "habit-progress", maxItems: 2 });
    expect(r).toEqual({ items: [{ id: "1" }, { id: "2" }], total: 3, truncated: true });
});

test("rejects an unknown resource", async () => {
    await expect(fakeCtx().fns.singularity.listAll({ resource: "batch" })).rejects.toThrow("unknown resource");
});
