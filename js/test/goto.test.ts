import { describe, expect, it } from "vitest";
import { durationNs, parseGoto, type GotoContext } from "../src/core/goto";
import { TimeAxis } from "../src/core/time";
import type { TimeSpec } from "../src/core/types";

const H = 3_600_000; // ms: the axis below is in milliseconds

/** A plot of a day and a half in milliseconds from 2026-10-12 08:00 (in `timezone`). */
function ctx(timezone = "UTC", extra: Partial<TimeSpec> = {}): GotoContext {
  const origin = BigInt(Date.parse("2026-10-12T08:00:00Z")) * 1_000_000n;
  const axis = new TimeAxis({ kind: "datetime", unit: "ms", origin_ns: String(origin), origin: 0, timezone, extent: [0, 36 * H], ...extra });
  return { axis, origin: 0, reference: 2 * H, extent: [0, 36 * H] };
}
const at = (iso: string) => Date.parse(iso) - Date.parse("2026-10-12T08:00:00Z");
const range = (a: string, b: string) => ({ range: [at(a), at(b)] });

describe("a typed range", () => {
  it("reads times on the view's day, and past midnight", () => {
    expect(parseGoto("14:00 to 14:30", ctx())).toEqual(range("2026-10-12T14:00Z", "2026-10-12T14:30Z"));
    expect(parseGoto("2pm – 3:15 pm", ctx())).toEqual(range("2026-10-12T14:00Z", "2026-10-12T15:15Z"));
    expect(parseGoto("23:00 - 01:00", ctx())).toEqual(range("2026-10-12T23:00Z", "2026-10-13T01:00Z"));
    expect(parseGoto("14:00:30.25 .. 14:00:31", ctx())).toEqual(range("2026-10-12T14:00:30.250Z", "2026-10-12T14:00:31Z"));
  });

  it("reads dates as written and as the axis writes them", () => {
    expect(parseGoto("Oct 12", ctx())).toEqual(range("2026-10-12T00:00Z", "2026-10-13T00:00Z"));
    expect(parseGoto("Mon Oct 12, 2026", ctx())).toEqual(range("2026-10-12T00:00Z", "2026-10-13T00:00Z"));
    expect(parseGoto("12 october 2026", ctx())).toEqual(range("2026-10-12T00:00Z", "2026-10-13T00:00Z"));
    expect(parseGoto("2026-10", ctx())).toEqual(range("2026-10-01T00:00Z", "2026-11-01T00:00Z"));
    expect(parseGoto("2026", ctx())).toEqual(range("2026-01-01T00:00Z", "2027-01-01T00:00Z"));
    // a date as the end: all of it
    expect(parseGoto("Oct 12 to Oct 13", ctx())).toEqual(range("2026-10-12T00:00Z", "2026-10-14T00:00Z"));
    // a time after a date: that date's
    expect(parseGoto("2026-10-13T09:00 to 10:30", ctx())).toEqual(range("2026-10-13T09:00Z", "2026-10-13T10:30Z"));
  });

  it("in the plot's time zone", () => {
    // Amsterdam is UTC+2 on 12 October 2026
    expect(parseGoto("14:00 to 15:00", ctx("Europe/Amsterdam"))).toEqual(range("2026-10-12T12:00Z", "2026-10-12T13:00Z"));
    expect(parseGoto("Oct 13", ctx("Europe/Amsterdam"))).toEqual(range("2026-10-12T22:00Z", "2026-10-13T22:00Z"));
  });

  it("reads the last and first of the data, a time to go to, and all", () => {
    expect(parseGoto("last 2 h", ctx())).toEqual({ range: [34 * H, 36 * H] });
    expect(parseGoto("first 90 minutes", ctx())).toEqual({ range: [0, 1.5 * H] });
    expect(parseGoto("last hour", ctx())).toEqual({ range: [35 * H, 36 * H] });
    expect(parseGoto("15:30", ctx())).toEqual({ at: at("2026-10-12T15:30Z") });
    expect(parseGoto("All", ctx())).toEqual({ all: true });
  });

  it("refuses what it cannot read, saying what it can", () => {
    for (const text of ["", "soon", "12", "25:00", "13pm", "14:00 to", "last", "last 2 parsecs", "Oct 12 to Oct 11", "1 to 2 to 3"]) {
      const answer = parseGoto(text, ctx());
      expect("error" in answer, text).toBe(true);
    }
    expect(parseGoto("Oct 12 to Oct 11", ctx())).toEqual({ error: "The end is not after the start" });
    expect((parseGoto("soon", ctx()) as { error: string }).error).toContain("14:00 to 14:30");
  });

  it("reads T+ on an axis relative to a time", () => {
    const anchor = String(BigInt(Date.parse("2026-10-12T09:00:00Z")) * 1_000_000n);
    const c = ctx("UTC", { axis: { anchor_ns: anchor } });
    expect(parseGoto("T+5min to T+10min", c)).toEqual(range("2026-10-12T09:05Z", "2026-10-12T09:10Z"));
    expect(parseGoto("T-1h to T", c)).toEqual(range("2026-10-12T08:00Z", "2026-10-12T09:00Z"));
  });

  it("reads durations and numbers on such plots", () => {
    const dur = new TimeAxis({ kind: "duration", unit: "s", origin_ns: "0", origin: 0, timezone: "UTC", extent: [0, 600] });
    const d: GotoContext = { axis: dur, origin: 0, reference: 300, extent: [0, 600] };
    expect(parseGoto("1 min to 2min 30s", d)).toEqual({ range: [60, 150] });
    expect(parseGoto("last 30s", d)).toEqual({ range: [570, 600] });
    const num = new TimeAxis({ kind: "number", unit: "", origin_ns: "0", origin: 100, timezone: "UTC", extent: [0, 50] });
    const n: GotoContext = { axis: num, origin: 100, reference: 25, extent: [0, 50] };
    expect(parseGoto("110 to 125.5", n)).toEqual({ range: [10, 25.5] });
    expect(parseGoto("last 5", n)).toEqual({ range: [45, 50] });
    expect("error" in parseGoto("last 5 min", n)).toBe(true);
  });

  it("reads durations", () => {
    expect(durationNs("1 h 30 min")).toBe(5_400e9);
    expect(durationNs("250ms")).toBe(250e6);
    expect(durationNs("hour")).toBe(3_600e9);
    expect(durationNs("2 parsecs")).toBeNull();
    expect(durationNs("min min")).toBeNull();
  });
});
