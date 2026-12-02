import { describe, expect, it } from "vitest";
import { merged, repeating, stretches } from "../src/core/shade";
import { TimeAxis } from "../src/core/time";
import type { ShadeSpec } from "../src/core/types";

const H = 3_600_000; // ms: the axis below is in milliseconds
const ORIGIN = Date.parse("2026-10-22T12:00:00Z");

/** A plot in milliseconds from 2026-10-22 12:00 UTC, in `timezone`. */
function axis(timezone: string): TimeAxis {
  return new TimeAxis({ kind: "datetime", unit: "ms", origin_ns: String(BigInt(ORIGIN) * 1_000_000n), origin: 0, timezone, extent: [0, 120 * H] });
}
const iso = (x: number) => new Date(ORIGIN + x).toISOString().slice(0, 16);
const shown = (got: [number, number][]) => got.map(([a, b]) => [iso(a), iso(b)]);
const PX_PER_DAY = (px: number) => px / (24 * H);
const spec = (s: Partial<ShadeSpec>): ShadeSpec => ({ weekends: false, hours: [], ranges: [], ...s });

describe("shade=", () => {
  it("follows the wall clock across a change of summer time (as shade.py)", () => {
    // Europe/Amsterdam leaves summer time on Sunday 25 October 2026 at 03:00
    const got = stretches(spec({ weekends: true, hours: [[1080, 360]] }), axis("Europe/Amsterdam"), 0, 120 * H, PX_PER_DAY(100));
    expect(shown(got)).toEqual([
      ["2026-10-22T16:00", "2026-10-23T04:00"], // 18:00 to 06:00, summer time (UTC+2)
      ["2026-10-23T16:00", "2026-10-26T05:00"], // Friday night to Monday morning: 61 h
      ["2026-10-26T17:00", "2026-10-27T05:00"], // winter time (UTC+1)
    ]);
  });

  it("runs hours past midnight, and to the day's end", () => {
    // 22:00 to 02:00 and 10:00 to 24:00, from Thursday 12:00 to Friday 18:00 (UTC)
    const got = repeating(spec({ hours: [[1320, 120], [600, 1440]] }), axis("UTC"), 0, 30 * H, PX_PER_DAY(100));
    expect(shown(merged(got))).toEqual([
      ["2026-10-22T10:00", "2026-10-23T02:00"],
      ["2026-10-23T10:00", "2026-10-24T00:00"],
    ]);
  });

  it("leaves out stripes narrower than 4 px, never ranges", () => {
    const range: [number, number] = [2 * H, 2 * H + 1000];
    const s = spec({ weekends: true, hours: [[1080, 360]], ranges: [range] });
    const a = axis("UTC");
    // a day 8.5 px wide: the range, a night, Friday night to Monday morning, a night
    expect(stretches(s, a, 0, 120 * H, PX_PER_DAY(8.5)).length).toBe(4);
    // 7.5 px: nights are 3.75 px, left out
    expect(shown(stretches(s, a, 0, 120 * H, PX_PER_DAY(7.5)))).toEqual([
      ["2026-10-22T14:00", "2026-10-22T14:00"],
      ["2026-10-24T00:00", "2026-10-26T00:00"],
    ]);
    expect(stretches(s, a, 0, 120 * H, PX_PER_DAY(1.9))).toEqual([range]);
  });

  it("merges what touches or overlaps", () => {
    expect(merged([[5, 6], [1, 3], [2, 4], [4, 4.5]])).toEqual([[1, 4.5], [5, 6]]);
  });
});
