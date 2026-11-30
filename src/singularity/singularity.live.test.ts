// Live test against the real account. Skipped unless SINGULARITY_LIVE=1, so `plugins.release` (which runs
// every *.test.ts) never touches a real account. Reads only, unless SINGULARITY_LIVE_WRITE=1 as well.
import { describe, expect, test } from "bun:test";
import { testCtx } from "hyper:test";

const live = process.env.SINGULARITY_LIVE === "1";
const write = live && process.env.SINGULARITY_LIVE_WRITE === "1";

describe.skipIf(!live)("singularity live", () => {
    test("reads projects, today and the last week's focus", async () => {
        const ctx = await testCtx({ env: { SINGULARITY_API_TOKEN: process.env.SINGULARITY_API_TOKEN ?? "" } });
        const projects = await ctx.fns.singularity.list({ what: "projects" });
        expect(Array.isArray(projects)).toBe(true);
        const today = await ctx.fns.singularity.tasks({ view: "today", limit: 5 });
        expect(Array.isArray(today.tasks)).toBe(true);
        const focus = await ctx.fns.singularity.focus({});
        expect(focus.period.days).toBeGreaterThan(0);
    }, 60_000);

    test.skipIf(!write)("creates, completes and deletes a test task", async () => {
        const ctx = await testCtx({ env: { SINGULARITY_API_TOKEN: process.env.SINGULARITY_API_TOKEN ?? "" } });
        const t = await ctx.fns.singularity.createTask({ title: `[hyper-test] ${new Date().toISOString()}` });
        try {
            const done = await ctx.fns.singularity.setTaskState({ id: String(t.id), action: "complete" });
            expect(done.id).toBe(t.id);
        } finally {
            await ctx.fns.singularity.remove({ entity: "task", id: String(t.id), confirm: true });
        }
    }, 60_000);
});
