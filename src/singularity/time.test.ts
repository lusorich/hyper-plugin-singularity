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

    test("rejects an unknown timezone, a non-date and a day that does not exist", async () => {
        await expect(fakeCtx().fns.singularity.time({ tz: "Mars/Olympus" })).rejects.toThrow("unknown timezone");
        await expect(fakeCtx({ tz: "UTC" }).fns.singularity.time({ value: "soon" })).rejects.toThrow("not a date");
        await expect(fakeCtx({ tz: "UTC" }).fns.singularity.time({ value: "2026-02-30" })).rejects.toThrow("no such day");
    });

    test("a date-time without an offset is a wall-clock time in the Singularity timezone, not the machine's", async () => {
        // Tokyo is never the machine's zone in CI and has no DST: 10:00 there is 01:00 UTC.
        const r = await fakeCtx({ tz: "Asia/Tokyo" }).fns.singularity.time({ value: "2026-12-01T10:00" });
        expect(r).toMatchObject({ date: "2026-12-01", instant: "2026-12-01T01:00:00.000Z" });
        const ny = await fakeCtx({ tz: "America/New_York" }).fns.singularity.time({ value: "2026-07-04T23:30:15.5" });
        expect(ny).toMatchObject({ date: "2026-07-04", instant: "2026-07-05T03:30:15.500Z" });
        // An explicit offset still wins.
        expect((await fakeCtx({ tz: "Asia/Tokyo" }).fns.singularity.time({ value: "2026-12-01T10:00:00Z" })).instant).toBe("2026-12-01T10:00:00.000Z");
    });

    test("addDays keeps the wall-clock time across a DST change", async () => {
        const r = await fakeCtx({ tz: "Europe/Belgrade" }).fns.singularity.time({ value: "2026-03-28T09:00", addDays: 1 });
        expect(r).toMatchObject({ date: "2026-03-29", instant: "2026-03-29T07:00:00.000Z" });
    });
});
