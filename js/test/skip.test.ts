import { describe, expect, it } from "vitest";
import { KEEP, Skip, TimeAxis, clockLabel } from "../src/core/time";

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
    const s = new Skip([[10, 10], [20 + 10 * KEEP, 5]]);
    const t = [0, 10, 15, 20, 25, 30, 34, 35, 40];
    // a skipped stretch keeps a sliver (KEEP of it), where its times are in order
    const k = KEEP;
    const want = [0, 10, 10 + 5 * k, 10 + 10 * k, 15 + 10 * k, 20 + 10 * k, 20 + 14 * k, 20 + 15 * k, 25 + 15 * k];
    t.forEach((v, i) => expect(s.place(v)).toBeCloseTo(want[i], 9));
    // and every position maps back to its time
    t.forEach((v) => expect(s.time(s.place(v))).toBeCloseTo(v, 6));
    expect(t.map((v) => s.inside(v))).toEqual([false, true, true, false, false, true, true, false, false]);
  });

  it("reads positions as times: a weekend taken out", () => {
    // Saturday and Sunday 10-11 October: at position 5 d, 2 d taken out
    const a = axis([[5 * D, 2 * D]]);
    expect(iso(a, 4 * D + 23 * H)).toBe("2026-10-09T23:00");
    expect(iso(a, 5 * D + 2 * D * KEEP + H)).toBe("2026-10-12T01:00");
    const weekend = 2 * D * KEEP;
    expect(a.tickOf(BigInt(Date.parse("2026-10-12T01:00:00Z")) * 1_000_000n)).toBeCloseTo(5 * D + weekend + H, 6);
    // a time in the weekend is at its break, in order, and reads back as itself
    const sat = a.tickOf(BigInt(Date.parse("2026-10-10T12:00:00Z")) * 1_000_000n);
    expect(sat).toBeCloseTo(5 * D + 12 * H * KEEP, 6);
    expect(iso(a, sat)).toBe("2026-10-10T12:00");
  });

  it("draws no ticks in skipped time, and labels a day at its break", () => {
    // nights (18:00 to 06:00) from Monday 00:00: Monday's early hours, then 12 h each
    const n = (h: number) => h * KEEP; // what the axis keeps of h hours
    const a = axis([[0, 6 * H], [12 * H + n(6 * H), 12 * H], [24 * H + n(18 * H), 12 * H]]);
    const t = a.ticks(0, 30 * H, 800);
    // the ticks' labels are daytime hours only (06:00 sits on its break)
    const hours = t.minor.map((k) => k.label).filter((l) => /^\d\d:\d\d$/.test(l)).map((l) => Number(l.slice(0, 2)));
    expect(hours.length).toBeGreaterThan(2);
    for (const h of hours) expect(h >= 6 && h <= 18).toBe(true);
    for (const k of t.minor) expect(Number.isNaN(k.x)).toBe(false);
    // Tuesday's midnight is skipped: its label is at the break where Tuesday's day starts
    const tue = t.context.find((k) => k.label.startsWith("Tue"));
    expect(tue?.x).toBeCloseTo(12 * H + n(18 * H), 6);
  });

  it("durations read across a break are elapsed time", () => {
    const a = axis([[5 * D, 2 * D]]); // the weekend
    const fri = a.tickOf(BigInt(Date.parse("2026-10-09T17:00:00Z")) * 1_000_000n);
    const mon = a.tickOf(BigInt(Date.parse("2026-10-12T09:00:00Z")) * 1_000_000n);
    expect(mon - fri).toBeCloseTo(16 * H, 0); // shown
    expect(a.elapsed(fri, mon)).toBeCloseTo(64 * H, 3); // elapsed: 2 d 16 h
    expect(a.formatSpan(a.elapsed(fri, mon))).toBe(a.formatSpan(64 * H));
    expect(axis([]).elapsed(1, 4)).toBe(3);
  });

  it("numbers: values in skipped ranges get no tick", () => {
    const a = axis([[10, 80]], "number"); // 10 to 90 taken out
    const t = a.ticks(0, 21, 400);
    const values = t.minor.map((k) => Number(k.label));
    expect(values).toContain(100);
    expect(values.some((v) => v > 10 && v < 90)).toBe(false);
    expect(a.formatNear(15 + 80 * KEEP, 0)).toBe("95");
  });
});

describe('fold="day"', () => {
  it("writes times of day as a clock does, as axis.py's clock_label", () => {
    const hour = 3_600e9;
    const minute = 60e9;
    expect(clockLabel(6 * hour, hour)).toBe("06:00");
    expect(clockLabel(6 * hour + 30 * minute + 15e9, 1e9)).toBe("06:30:15");
    expect(clockLabel(6 * hour + 15e9 + 250e6, 1e6)).toBe("06:00:15.250");
    expect(clockLabel(25 * hour + 30 * minute, hour)).toBe("25:30");
    expect(clockLabel(-12 * minute, minute)).toBe("−00:12");
  });

  it("labels a folded axis's ticks and times as clock times", () => {
    const a = new TimeAxis({ kind: "duration", unit: "s", origin_ns: "0", origin: 0, timezone: "UTC", extent: [0, 86400], fold: "day" });
    const labels = a.ticks(0, 86400, 800).minor.map((t) => t.label);
    expect(labels).toContain("00:00");
    expect(labels).toContain("12:00");
    expect(labels).toContain("24:00");
    expect(a.formatNear(8 * 3600 + 15, 1)).toBe("08:00:15");
    expect(a.formatCursor(8 * 3600, 0, 86400, 800)).toBe("08:00");
    expect(a.formatRange(8 * 3600, 9 * 3600)).toBe("08:00 and 09:00");
  });
});
