import { afterEach, describe, expect, test } from "bun:test";
import { fakeCtx, stubFetch } from "./fake.entry";

let stub: ReturnType<typeof stubFetch> | null = null;
afterEach(() => { stub?.restore(); stub = null; });
const echo = (req: any) => Response.json({ id: "X-1", ...req.body });

describe("task writes", () => {
    test("createTask maps friendly fields: priority, plain note, local day, tag titles", async () => {
        stub = stubFetch({
            "GET /v2/tag": Response.json({ tags: [{ id: "A-7", title: "Deep" }], pagination: { total: 1 } }),
            "POST /v2/task": (req) => Response.json({ id: "T-new", checked: 0, ...req.body }),
        });
        const r = await fakeCtx({ tz: "Europe/Belgrade" }).fns.singularity.createTask({ title: "Plan week", priority: "high", note: "first\nsecond", start: "2026-12-01", tags: ["deep", "A-1"], projectId: "P-1" });
        expect(stub.calls[1]!.body).toEqual({ title: "Plan week", priority: 0, note: '[{"insert":"first\\nsecond\\n"}]', start: "2026-11-30T23:00:00.000Z", tags: ["A-7", "A-1"], projectId: "P-1" });
        expect(r).toMatchObject({ id: "T-new", status: "open", priority: "high", note: "first\nsecond" });
    });

    test("updateTask refuses fields that delete or archive, and unknown fields", async () => {
        stub = stubFetch({});
        const s = fakeCtx().fns.singularity;
        await expect(s.updateTask({ id: "T-1", deleteDate: "2026-01-01" } as any)).rejects.toThrow("singularity.remove");
        await expect(s.updateTask({ id: "T-1", journalDate: "2026-01-01" } as any)).rejects.toThrow("cannot be set");
        await expect(s.updateTask({ id: "T-1", showInBasket: true } as any)).rejects.toThrow("cannot be set");
        await expect(s.updateTask({ id: "T-1", colour: "red" } as any)).rejects.toThrow("unknown task field");
        await expect(s.updateTask({ id: "T-1", projectId: "P-2" } as any)).rejects.toThrow("singularity.moveTask");
        await expect(s.createTask({ title: "x", priority: "urgent" } as any)).rejects.toThrow("priority");
        expect(stub.calls.length).toBe(0);
    });

    test("updateTask patches only the given fields", async () => {
        stub = stubFetch({ "PATCH /v2/task/T-1": echo });
        await fakeCtx().fns.singularity.updateTask({ id: "T-1", title: "Renamed", note: null });
        expect(stub.calls[0]!.body).toEqual({ title: "Renamed", note: "" });
    });

    test("setTaskState posts to the action endpoint; moveTask sends projectId and groupId", async () => {
        stub = stubFetch({
            "POST /v2/task/T-1-20260309/complete": Response.json({ id: "T-1-20260309", checked: 1 }),
            "POST /v2/task/T-1/complete-today": new Response(null, { status: 204 }),
            "POST /v2/task/T-1/move": new Response(null, { status: 204 }),
        });
        const s = fakeCtx().fns.singularity;
        expect(await s.setTaskState({ id: "T-1-20260309", action: "complete" })).toEqual({ id: "T-1-20260309", status: "done" });
        expect(await s.setTaskState({ id: "T-1", action: "completeToday" })).toEqual({ id: "T-1", action: "completeToday" });
        await s.moveTask({ id: "T-1", projectId: "P-2", groupId: "Q-3" });
        expect(stub.calls[2]!.body).toEqual({ projectId: "P-2", groupId: "Q-3" });
        await expect(s.setTaskState({ id: "T-1", action: "delete" } as any)).rejects.toThrow("action must be");
    });
});

describe("projects, habits, time, checklist", () => {
    test("saveProject creates without id and patches with id; refuses deleteDate", async () => {
        stub = stubFetch({ "POST /v2/project": echo, "PATCH /v2/project/P-1": echo, "POST /v2/project/P-1/archive": new Response(null, { status: 204 }) });
        const s = fakeCtx().fns.singularity;
        await s.saveProject({ title: "Health", emoji: "🏃" });
        await s.saveProject({ id: "P-1", title: "Health 2" });
        expect(stub.calls.map(c => `${c.method} ${c.url.pathname}`)).toEqual(["POST /v2/project", "PATCH /v2/project/P-1"]);
        await expect(s.saveProject({ id: "P-1", deleteDate: "x" } as any)).rejects.toThrow("cannot be set");
        expect(await s.archiveProject({ id: "P-1" })).toEqual({ id: "P-1", archived: true });
    });

    test("markHabit patches an existing day record and creates a missing one, with habit and date in the body", async () => {
        stub = stubFetch({
            "GET /v2/habit": Response.json({ habits: [{ id: "HB-1", title: "Run" }], pagination: { total: 1 } }),
            "GET /v2/habit-progress": [Response.json({ progressRecords: [{ id: "HP-1", habit: "HB-1", date: "2026-03-05", progress: 0 }] }), Response.json({ progressRecords: [] })],
            "PATCH /v2/habit-progress/HP-1": echo,
            "POST /v2/habit-progress": echo,
        });
        const s = fakeCtx({ tz: "UTC" }).fns.singularity;
        await s.markHabit({ habit: "run", date: "2026-03-05" });
        await s.markHabit({ habit: "HB-1", date: "2026-03-06", progress: "skip" });
        expect(stub.calls[1]!.url.searchParams.get("date")).toBe("2026-03-05");
        expect(stub.calls[2]!.body).toEqual({ habit: "HB-1", date: "2026-03-05", progress: 2 });
        expect(`${stub.calls[4]!.method} ${stub.calls[4]!.url.pathname}`).toBe("POST /v2/habit-progress");
        expect(stub.calls[4]!.body).toEqual({ habit: "HB-1", date: "2026-03-06", progress: 1 });
    });

    test("markHabit never patches a record of another habit or day; a title shared by two habits is ambiguous", async () => {
        stub = stubFetch({
            "GET /v2/habit": Response.json({ habits: [{ id: "HB-1", title: "Run" }, { id: "HB-2", title: "Read" }, { id: "HB-3", title: "Read" }, { id: "HB-4", title: "Run", status: 3 }], pagination: { total: 4 } }),
            "GET /v2/habit-progress": Response.json({ progressRecords: [{ id: "HP-9", habit: "HB-2", date: "2026-03-05" }, { id: "HP-8", habit: "HB-1", date: "2026-03-04" }] }),
            "POST /v2/habit-progress": echo,
        });
        const s = fakeCtx({ tz: "UTC" }).fns.singularity;
        await s.markHabit({ habit: "run", date: "2026-03-05" });
        expect(stub.calls.map(c => c.method)).toEqual(["GET", "GET", "POST"]);
        await expect(s.markHabit({ habit: "read" })).rejects.toThrow("2 habits are titled");
    });

    test("logTime builds a stopwatch entry and enforces the API limits", async () => {
        stub = stubFetch({ "POST /v2/time-stat": (req) => Response.json({ id: "TS-1", ...req.body }) });
        const s = fakeCtx({ tz: "UTC" }).fns.singularity;
        const r = await s.logTime({ taskId: "T-1", start: "2026-03-09T10:00:00Z", minutes: 45 });
        expect(stub.calls[0]!.body).toEqual({ relatedTaskId: "T-1", start: "2026-03-09T10:00:00.000Z", secondsPassed: 2700, source: 1 });
        expect(r).toEqual({ id: "TS-1", taskId: "T-1", start: "2026-03-09T10:00:00.000Z", seconds: 2700, source: "stopwatch" });
        await expect(s.logTime({ taskId: "T-1", start: "2026-03-09", minutes: 150, source: "pomodoro" })).rejects.toThrow("at most 2 h");
        await expect(s.logTime({ taskId: "T-1", minutes: 10 })).rejects.toThrow("required");
    });

    test("logTime changes only the given fields of an existing entry", async () => {
        stub = stubFetch({
            "GET /v2/time-stat/TS-1": Response.json({ id: "TS-1", source: 0, secondsPassed: 1500 }),
            "PATCH /v2/time-stat/TS-1": (req) => Response.json({ id: "TS-1", relatedTaskId: "T-1", ...req.body }),
        });
        await fakeCtx({ tz: "UTC" }).fns.singularity.logTime({ id: "TS-1", minutes: 30 });
        expect(stub.calls[1]!.body).toEqual({ secondsPassed: 1800 });
        await expect(fakeCtx().fns.singularity.logTime({ id: "TS-1", minutes: 150 })).rejects.toThrow("pomodoro entry is at most 2 h");
        await expect(fakeCtx().fns.singularity.logTime({ id: "T-1", minutes: 5 })).rejects.toThrow("timeStat id");
    });

    test("checklist adds an item and checks / unchecks one", async () => {
        stub = stubFetch({ "POST /v2/checklist-item": echo, "POST /v2/checklist-item/C-1/uncheck": new Response(null, { status: 204 }) });
        const s = fakeCtx().fns.singularity;
        await s.checklist({ taskId: "T-1", title: "step" });
        expect(stub.calls[0]!.body).toEqual({ parent: "T-1", title: "step", done: false });
        expect(await s.checklist({ id: "C-1", done: false })).toEqual({ id: "C-1", done: false });
    });
});

describe("singularity.remove", () => {
    test("refuses without confirm and never calls the API", async () => {
        stub = stubFetch({});
        await expect(fakeCtx().fns.singularity.remove({ entity: "task", id: "T-1" })).rejects.toThrow("confirm: true");
        expect(stub.calls.length).toBe(0);
    });
    test("checks the id prefix for the entity", async () => {
        stub = stubFetch({});
        await expect(fakeCtx().fns.singularity.remove({ entity: "project", id: "T-1", confirm: true })).rejects.toThrow("must be a project id");
        await expect(fakeCtx().fns.singularity.remove({ entity: "timeStat", id: "", confirm: true })).rejects.toThrow("must be a timeStat id");
        expect(stub.calls.length).toBe(0);
    });
    test("deletes one object with confirm", async () => {
        stub = stubFetch({ "DELETE /v2/time-stat/TS-1": new Response(null, { status: 204 }) });
        expect(await fakeCtx().fns.singularity.remove({ entity: "timeStat", id: "TS-1", confirm: true })).toEqual({ entity: "timeStat", id: "TS-1", deleted: true });
    });
});
