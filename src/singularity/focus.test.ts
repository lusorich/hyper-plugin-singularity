import { afterEach, expect, test } from "bun:test";
import { fakeCtx, stubFetch } from "./fake.entry";

let stub: ReturnType<typeof stubFetch> | null = null;
afterEach(() => { stub?.restore(); stub = null; });

const input = () => ({
    from: "2026-03-09", to: "2026-03-11", days: ["2026-03-09", "2026-03-10", "2026-03-11"],
    projects: [{ id: "P-work", title: "Work" }, { id: "P-life", title: "Life" }],
    tasks: [
        { id: "T-ser", title: "Serbian", projectId: "P-life", recurrence: {} },
        { id: "T-ser-20260309", title: "Serbian", projectId: "P-life", recurrenceGeneratorId: "T-ser", journalDate: "2026-03-09T20:00:00Z", checked: 1 },
        { id: "T-ser-20260310", title: "Serbian", projectId: "P-life", recurrenceGeneratorId: "T-ser", journalDate: "2026-03-10T20:00:00Z", checked: 1 },
        { id: "T-rep", title: "Report", projectId: "P-work" },
        { id: "T-sub", title: "Report charts", parent: "T-rep" },
        { id: "T-inbox", title: "Random" },
    ],
    timeStats: [
        { id: "TS-1", relatedTaskId: "T-ser-20260309", secondsPassed: 1800 },
        { id: "TS-2", relatedTaskId: "T-ser-20260310", secondsPassed: 1800 },
        { id: "TS-3", relatedTaskId: "T-rep", secondsPassed: 3600 },
        { id: "TS-4", relatedTaskId: "T-sub", secondsPassed: 1800 },
        { id: "TS-5", relatedTaskId: "T-inbox", secondsPassed: 900 },
        { id: "TS-6", relatedTaskId: "T-gone", secondsPassed: 900 },
        { id: "TS-7", relatedTaskId: "T-rep", secondsPassed: 99999, removed: true },
    ],
    closed: [{ id: "T-ser-20260309", title: "Serbian", projectId: "P-life" }],
    overdue: [{ id: "T-old", title: "Taxes", projectId: "P-life", start: "2026-03-01T00:00:00Z" }, { id: "T-arch", title: "x", journalDate: "2026-01-01" }],
    habits: [{ id: "HB-run", title: "Run" }],
    habitProgress: [
        { habit: "HB-run", date: "2026-03-09", progress: 2 },
        { habit: "HB-run", date: "2026-03-10", progress: 1 },
        { habit: "HB-other", date: "2026-03-11", progress: 2 },
    ],
});

test("focusReport attributes time through instances and parents, and separates skip from miss", async () => {
    const r = await fakeCtx().fns.singularity.focusReport(input());
    expect(r.time.hours).toBe(3);
    expect(r.time.unattributedHours).toBe(0.25);
    expect(r.time.byProject).toEqual([
        { projectId: "P-work", project: "Work", hours: 1.5, share: 50 },
        { projectId: "P-life", project: "Life", hours: 1, share: 33 },
        { projectId: null, project: "(no project)", hours: 0.5, share: 17 },
    ]);
    expect(r.time.byTask.find((x: any) => x.taskId === "T-rep")).toEqual({ taskId: "T-rep", task: "Report", project: "Work", hours: 1, entries: 1 });
    expect(r.time.byTask.find((x: any) => x.task === "Serbian")).toEqual({ taskId: "T-ser", task: "Serbian", project: "Life", hours: 1, entries: 2 });
    expect(r.time.byTask.find((x: any) => x.task === "Report charts").project).toBe("Work");
    expect(r.closed.count).toBe(1);
    const gone = await fakeCtx().fns.singularity.focusReport({ ...input(), projects: [] });
    expect(gone.time.byProject[0].project).toBe("(deleted project)");
    expect(r.overdue.tasks).toEqual([{ id: "T-old", title: "Taxes", project: "Life", start: "2026-03-01T00:00:00Z" }]);
    expect(r.habits).toEqual([{ habitId: "HB-run", habit: "Run", done: 1, skipped: 1, missed: 1, missedDays: ["2026-03-11"] }]);
});

test("focusReport folds instances without their series, groups repeated overdue occurrences and caps lists", async () => {
    const base = input();
    const r = await fakeCtx().fns.singularity.focusReport({
        ...base, top: 1,
        tasks: base.tasks.filter(t => t.id !== "T-ser"),
        overdue: [
            { id: "T-d-20260301", title: "Daily", recurrenceGeneratorId: "T-d", start: "2026-03-01T00:00:00Z" },
            { id: "T-d-20260302", title: "Daily", recurrenceGeneratorId: "T-d", start: "2026-03-02T00:00:00Z" },
            { id: "T-old", title: "Taxes" },
        ],
        cancelled: [{ id: "T-c", title: "Dropped" }],
        habits: [{ id: "HB-run", title: "Run" }, { id: "HB-paused", title: "Paused", status: 1 }],
    });
    expect(r.time.byTask.length).toBe(1);
    expect(r.time.tasksWithTime).toBe(5);
    const all = await fakeCtx().fns.singularity.focusReport({ ...base, tasks: base.tasks.filter(t => t.id !== "T-ser") });
    expect(all.time.byTask.find((x: any) => x.task === "Serbian")).toMatchObject({ taskId: "T-ser", hours: 1, entries: 2 });
    expect(r.overdue).toEqual({ count: 3, tasks: [{ id: "T-d", title: "Daily", project: "(no project)", start: "2026-03-01T00:00:00Z", times: 2 }] });
    expect(r.closed.cancelled).toBe(1);
    expect(r.habits.map((h: any) => h.habitId)).toEqual(["HB-run"]);
});

test("focus loads archived instances and the period's entries, then reports", async () => {
    const lists: Record<string, any[]> = {
        "time-stat": [{ id: "TS-1", relatedTaskId: "T-a-20260309", secondsPassed: 3600, start: "2026-03-09T10:00:00Z" }],
        project: [{ id: "P-1", title: "Work" }],
        habit: [], "habit-progress": [],
    };
    const key: Record<string, string> = { "time-stat": "timeStats", project: "projects", habit: "habits", "habit-progress": "progressRecords", task: "tasks" };
    const reply = (res: string) => (req: any) => {
        let rows = lists[res] ?? [];
        if (res === "task") rows = req.url.searchParams.get("checked.eq") === "0" ? [] : req.url.searchParams.get("checked.eq") === "1"
            ? [{ id: "T-a-20260309", title: "Work block", projectId: "P-1", checked: 1, journalDate: "2026-03-09T18:00:00Z" }]
            : [{ id: "T-a-20260309", title: "Work block", projectId: "P-1", recurrenceGeneratorId: "T-a" }];
        return Response.json({ [key[res]!]: rows, pagination: { total: rows.length } });
    };
    stub = stubFetch(Object.fromEntries(["time-stat", "project", "habit", "habit-progress", "task"].map(r => [`GET /v2/${r}`, reply(r)])));
    const r = await fakeCtx({ tz: "UTC" }).fns.singularity.focus({ from: "2026-03-09", to: "2026-03-15" });
    expect(r.time.byProject).toEqual([{ projectId: "P-1", project: "Work", hours: 1, share: 100 }]);
    expect(r.closed.count).toBe(1);
    const taskCall = stub.calls.find(c => c.url.pathname === "/v2/task" && !c.url.searchParams.get("checked.eq"))!;
    expect(taskCall.url.searchParams.get("includeAllRecurrenceInstances")).toBe("true");
    expect(taskCall.url.searchParams.get("includeArchived")).toBe("true");
    const ts = stub.calls.find(c => c.url.pathname === "/v2/time-stat")!;
    expect([ts.url.searchParams.get("date.gte"), ts.url.searchParams.get("date.lt")]).toEqual(["2026-03-09T00:00:00.000Z", "2026-03-16T00:00:00.000Z"]);
});
