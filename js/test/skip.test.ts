import { describe, expect, it } from "vitest";
import { Skip, TimeAxis } from "../src/core/time";

const H = 3600; // seconds: the axis below is in seconds
const D = 24 * H;
const ORIGIN = Date.parse("2026-10-05T00:00:00Z"); // a Monday

/** A week and a half in seconds from Monday 5 October 2026 (UTC), `breaks` skipped. */
function axis(breaks: [number, number][], kind: "datetime" | "number" = "datetime"): TimeAxis {
  return new TimeAxis({ kind, unit: kind === "number" ? "" : "s", origin_ns: kind === "number" ? "0" : String(BigInt(ORIGIN) * 1_000_000n), origin: 0, timezone: "UTC", extent: [0, 10 * D], skip: { breaks } });
}
const iso = (a: TimeAxis, x: number) => new Date(Number(a.nsOf(x) / 1_000_000n)).toISOString().slice(0, 16);

describe("skip=", () => {
  it("maps ticks to positions and back, as timebase.py's Skip", () => {
    const s = new Skip([[10, 10], [20, 5]]);
    const t = [0, 10, 15, 20, 25, 30, 34, 35, 40];
    expect(t.map((v) => s.place(v))).toEqual([0, 10, 10, 10, 15, 20, 20, 20, 25]);
    expect(t.map((v) => s.time(s.place(v)))).toEqual([0, 10, 10, 10, 25, 30, 30, 30, 40]);
    expect(t.map((v) => s.inside(v))).toEqual([false, true, true, false, false, true, true, false, false]);
  });

  it("reads positions as times: a weekend taken out", () => {
    // Saturday and Sunday 10-11 October: at position 5 d, 2 d taken out
    const a = axis([[5 * D, 2 * D]]);
    expect(iso(a, 4 * D + 23 * H)).toBe("2026-10-09T23:00");
    expect(iso(a, 5 * D + H)).toBe("2026-10-12T01:00");
    expect(a.tickOf(BigInt(Date.parse("2026-10-12T01:00:00Z")) * 1_000_000n)).toBe(5 * D + H);
    // a time in the weekend is at its break
    expect(a.tickOf(BigInt(Date.parse("2026-10-10T12:00:00Z")) * 1_000_000n)).toBe(5 * D);
  });

  it("draws no ticks in skipped time, and labels a day at its break", () => {
    // nights (18:00 to 06:00) from Monday 00:00: Monday's early hours, then 12 h each
    const a = axis([[0, 6 * H], [12 * H, 12 * H], [24 * H, 12 * H]]);
    const t = a.ticks(0, 30 * H, 800);
    // the ticks' labels are daytime hours only (06:00 sits on its break)
    const hours = t.minor.map((k) => k.label).filter((l) => /^\d\d:\d\d$/.test(l)).map((l) => Number(l.slice(0, 2)));
    expect(hours.length).toBeGreaterThan(2);
    for (const h of hours) expect(h >= 6 && h <= 18).toBe(true);
    for (const k of t.minor) expect(Number.isNaN(k.x)).toBe(false);
    // Tuesday's midnight is skipped: its label is at the break where Tuesday's day starts
    const tue = t.context.find((k) => k.label.startsWith("Tue"));
    expect(tue?.x).toBe(12 * H);
  });

  it("numbers: values in skipped ranges get no tick", () => {
    const a = axis([[10, 80]], "number"); // 10 to 90 taken out
    const t = a.ticks(0, 20, 400);
    const values = t.minor.map((k) => Number(k.label));
    expect(values).toContain(100);
    expect(values.some((v) => v > 10 && v < 90)).toBe(false);
    expect(a.formatNear(15, 0)).toBe("95");
  });
});
