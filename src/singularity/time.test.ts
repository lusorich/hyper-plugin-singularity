import { describe, expect, test } from "bun:test";
import { fakeCtx } from "./fake.entry";

describe("singularity.time", () => {
    test("a local day becomes the UTC instant of its local midnight", async () => {
        const ctx = fakeCtx({ tz: "Europe/Belgrade" });
        const r = await ctx.fns.singularity.time({ value: "2026-12-01" });
        expect(r).toMatchObject({ date: "2026-12-01", start: "2026-11-30T23:00:00.000Z", end: "2026-12-01T23:00:00.000Z" });
    });

    test("summer time shifts the offset", async () => {
        const r = await fakeCtx().fns.singularity.time({ value: "2026-07-01", tz: "Europe/Belgrade" });
        expect(r.start).toBe("2026-06-30T22:00:00.000Z");
    });

    test("a date-time falls on its local day; addDays moves the day", async () => {
        const ctx = fakeCtx({ tz: "Asia/Tokyo" });
        const r = await ctx.fns.singularity.time({ value: "2026-03-09T16:19:54.000Z" });
        expect(r.date).toBe("2026-03-10");
        expect(r.instant).toBe("2026-03-09T16:19:54.000Z");
        const prev = await ctx.fns.singularity.time({ value: "2026-03-01", addDays: -1 });
        expect(prev.date).toBe("2026-02-28");
    });

    test("rejects an unknown timezone and a non-date", async () => {
        await expect(fakeCtx().fns.singularity.time({ tz: "Mars/Olympus" })).rejects.toThrow("unknown timezone");
        await expect(fakeCtx({ tz: "UTC" }).fns.singularity.time({ value: "soon" })).rejects.toThrow("not a date");
    });
});
