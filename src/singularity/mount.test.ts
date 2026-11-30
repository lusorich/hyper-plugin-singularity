// The plugin mounted into a real Hyper (script/plugin-test.ts): every function is reachable through ctx.fns
// and the settings declaration is picked up. Skipped when run with plain  outside Hyper.
import { expect, test } from "bun:test";

const inHyper = !!process.env.HYPER_PLUGIN_TEST_HOST;

test.skipIf(!inHyper)("mounts every function and declares the timezone setting", async () => {
    const { testCtx } = await import("hyper:test" as string);
    const ctx = await testCtx({});
    const fns = ["api", "listAll", "time", "compact", "checkId", "resolveId", "noteDelta", "tasks", "task", "list", "timeStats", "focus", "focusReport", "taskBody",
        "createTask", "updateTask", "setTaskState", "moveTask", "saveProject", "archiveProject", "markHabit", "logTime", "checklist", "remove"];
    for (const name of fns) expect(typeof (ctx.fns as any).singularity?.[name]).toBe("function");
    await expect((ctx.fns as any).singularity.remove({ entity: "task", id: "T-1" })).rejects.toThrow("confirm: true");
    const decl = (ctx.state as any).settings.registry.get("singularity.timezone");
    expect(decl?.type).toBe("string");
}, 30_000);
