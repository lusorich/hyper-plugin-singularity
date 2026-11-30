import { afterEach, describe, expect, test } from "bun:test";
import { fakeCtx, stubFetch } from "./fake.entry";

let stub: ReturnType<typeof stubFetch> | null = null;
afterEach(() => { stub?.restore(); stub = null; });
const page = (key: string, rows: any[]) => Response.json({ [key]: rows, pagination: { total: rows.length, count: rows.length, offset: 0 } });

describe("singularity.tasks", () => {
    test("today = open tasks planned before local tomorrow, compact shape", async () => {
        stub = stubFetch({ "GET /v2/task": page("tasks", [{ id: "T-1", title: "Serbian", checked: 0, priority: 0, note: '[{"insert":"20 min\\n"}]', modificatedDate: "1773074969183" }]) });
        const ctx = fakeCtx({ tz: "Europe/Belgrade" });
        const realNow = Date.now;
        Date.now = () => Date.parse("2026-12-01T10:00:00Z");
        try {
            const r = await ctx.fns.singularity.tasks({ view: "today" });
            const p = stub.calls[0]!.url.searchParams;
            expect(p.get("start.lt")).toBe("2026-12-01T23:00:00.000Z");
            expect(p.get("checked.eq")).toBe("0");
            expect(p.get("deleteDate.isSet")).toBe("false");
            expect(r.tasks[0]).toEqual({ id: "T-1", title: "Serbian", status: "open", priority: "high", note: "20 min", modified: "2026-03-09T16:49:29.183Z" });
        } finally { Date.now = realNow; }
    });

    test("overdue ends at local midnight today; inbox asks for no project and no parent", async () => {
        stub = stubFetch({ "GET /v2/task": page("tasks", []) });
        const ctx = fakeCtx({ tz: "Europe/Belgrade" });
        const realNow = Date.now;
        Date.now = () => Date.parse("2026-12-01T10:00:00Z");
        try {
            await ctx.fns.singularity.tasks({ view: "overdue" });
            await ctx.fns.singularity.tasks({ view: "inbox" });
        } finally { Date.now = realNow; }
        expect(stub.calls[0]!.url.searchParams.get("start.lt")).toBe("2026-11-30T23:00:00.000Z");
        expect(stub.calls[1]!.url.searchParams.get("projectId.isSet")).toBe("false");
        expect(stub.calls[1]!.url.searchParams.get("parent.isSet")).toBe("false");
    });

    test("a tag title resolves to its id; archived and basket rows are dropped; text search", async () => {
        stub = stubFetch({
            "GET /v2/tag": page("tags", [{ id: "A-9", title: "Deep" }]),
            "GET /v2/task": page("tasks", [
                { id: "T-1", title: "Write report", checked: 0 },
                { id: "T-2", title: "write tests", checked: 0, journalDate: "2026-01-01T00:00:00Z" },
                { id: "T-3", title: "Call", checked: 0, note: "about the REPORT" },
                { id: "T-4", title: "report old", checked: 0, deleteDate: "2026-01-01T00:00:00Z" },
            ]),
        });
        const r = await fakeCtx().fns.singularity.tasks({ tag: "deep", query: "report" });
        expect(stub.calls[1]!.url.searchParams.get("tags.in")).toBe("A-9");
        expect(r.tasks.map((t: any) => t.id)).toEqual(["T-1", "T-3"]);
    });

    test("includeArchived also asks for recurring instances", async () => {
        stub = stubFetch({ "GET /v2/task": page("tasks", []) });
        await fakeCtx().fns.singularity.tasks({ includeArchived: true, status: "done" });
        const p = stub.calls[0]!.url.searchParams;
        expect([p.get("includeArchived"), p.get("includeAllRecurrenceInstances"), p.get("checked.eq")]).toEqual(["true", "true", "1"]);
    });
});

describe("singularity.list, task, timeStats", () => {
    test("done tasks are searched in the archive (completing archives a task)", async () => {
        stub = stubFetch({ "GET /v2/task": page("tasks", [{ id: "T-1", title: "Done", checked: 1, journalDate: "2026-03-09T18:00:00Z" }]) });
        const r = await fakeCtx().fns.singularity.tasks({ status: "done" });
        const p = stub.calls[0]!.url.searchParams;
        expect([p.get("includeArchived"), p.get("checked.eq")]).toEqual(["true", "1"]);
        expect(r.tasks).toEqual([{ id: "T-1", title: "Done", status: "done", archived: true, closedAt: "2026-03-09T18:00:00Z" }]);
    });

    test("open occurrences of one recurring task fold into one row; text search reads the note text, not its JSON", async () => {
        stub = stubFetch({ "GET /v2/task": page("tasks", [
            { id: "T-s-20260301", title: "Serbian", checked: 0, recurrenceGeneratorId: "T-s", start: "2026-03-01T00:00:00Z" },
            { id: "T-x", title: "Taxes", checked: 0, note: '[{"insert":"pay\\n"}]' },
            { id: "T-s-20260303", title: "Serbian", checked: 0, recurrenceGeneratorId: "T-s", start: "2026-03-03T00:00:00Z" },
        ]) });
        const s = fakeCtx().fns.singularity;
        const r = await s.tasks({ view: "inbox" });
        expect(r.matched).toBe(2);
        expect(r.tasks[0]).toMatchObject({ id: "T-s-20260303", instanceOf: "T-s", occurrences: 2, firstStart: "2026-03-01T00:00:00Z", lastStart: "2026-03-03T00:00:00Z" });
        expect((await s.tasks({ view: "inbox", query: "insert" })).matched).toBe(0);
        expect((await s.tasks({ view: "inbox", query: "PAY" })).matched).toBe(1);
        expect((await s.tasks({ view: "inbox", groupRecurring: false })).matched).toBe(3);
    });

    test("text search reads the whole note, past the 500 characters a compact row keeps", async () => {
        const note = JSON.stringify([{ insert: `${"x".repeat(800)} needle-at-the-end\n` }]);
        stub = stubFetch({ "GET /v2/task": page("tasks", [{ id: "T-long", title: "Long", checked: 0, note }]) });
        const r = await fakeCtx().fns.singularity.tasks({ view: "inbox", query: "needle-at-the-end" });
        expect(r.matched).toBe(1);
        expect(String(r.tasks[0].note).length).toBe(501);
    });
    test("habit progress uses progressRecords and calendar days", async () => {
        stub = stubFetch({ "GET /v2/habit-progress": page("progressRecords", [{ id: "1", habit: "HB-1", date: "2026-03-05T00:00:00.000Z", progress: 1 }]) });
        const r = await fakeCtx({ tz: "UTC" }).fns.singularity.list({ what: "habitProgress", parent: "HB-1", from: "2026-03-01", to: "2026-03-07" });
        expect(r).toEqual([{ id: "1", habit: "HB-1", date: "2026-03-05", progress: "skip" }]);
        expect(stub.calls[0]!.url.searchParams.get("habit")).toBe("HB-1");
        expect(stub.calls[0]!.url.searchParams.get("date.lte")).toBe("2026-03-07");
    });

    test("task reads one task with its checklist", async () => {
        stub = stubFetch({
            "GET /v2/task/T-1-20260309": Response.json({ id: "T-1-20260309", title: "Work", checked: 1, recurrenceGeneratorId: "T-1" }),
            "GET /v2/checklist-item": page("checklistItems", [{ id: "C-1", parent: "T-1-20260309", title: "step", done: true }]),
        });
        const r = await fakeCtx().fns.singularity.task({ id: "T-1-20260309" });
        expect(r).toEqual({ id: "T-1-20260309", title: "Work", status: "done", instanceOf: "T-1", checklist: [{ id: "C-1", taskId: "T-1-20260309", title: "step", done: true }] });
    });

    test("timeStats sums seconds; an inclusive last day becomes the next local midnight", async () => {
        stub = stubFetch({ "GET /v2/time-stat": page("timeStats", [
            { id: "TS-1", relatedTaskId: "T-1", start: "2026-03-09T16:19:54.000Z", secondsPassed: 1800, source: 0 },
            { id: "TS-2", relatedTaskId: "T-2", start: "2026-03-10T08:00:00.000Z", secondsPassed: 600, source: 1, removed: true },
        ]) });
        const r = await fakeCtx({ tz: "Europe/Belgrade" }).fns.singularity.timeStats({ from: "2026-03-09", to: "2026-03-15" });
        expect(r.totalSeconds).toBe(1800);
        expect(r.entries).toEqual([{ id: "TS-1", taskId: "T-1", start: "2026-03-09T16:19:54.000Z", seconds: 1800, source: "pomodoro" }]);
        const p = stub.calls[0]!.url.searchParams;
        expect(p.get("date.gte")).toBe("2026-03-08T23:00:00.000Z");
        expect(p.get("date.lt")).toBe("2026-03-15T23:00:00.000Z");
    });
});
