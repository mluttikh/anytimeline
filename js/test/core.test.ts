import { describe, expect, it } from "vitest";
import { besideMilestone, inkFor, progressTint } from "../src/core/bars";
import { TimeCamera } from "../src/core/camera";
import { dodge, MIN_STEP, rowOffset, rowsFor, spacing } from "../src/core/dodge";
import { lowerBound, stepped, toStep, upperBound } from "../src/core/scene";
import { Skip, TimeAxis, formatDuration, localToUtc, niceStep, offsetMs } from "../src/core/time";
import type { TimeSpec } from "../src/core/types";
import { findGaps } from "../src/core/view";
import { compatible, convert, type LinkFrame } from "../src/core/link";
import { clusterHidden, levelOffset, levelOrder, levelsFor, placeStems, type StemPlaced, wrapText } from "../src/core/stems";

const NS = 1_000_000_000n;

function datetimeAxis(isoUtc: string, unit: TimeSpec["unit"], timezone = "UTC"): TimeAxis {
  const originNs = BigInt(Date.parse(isoUtc)) * 1_000_000n;
  return new TimeAxis({ kind: "datetime", unit, origin_ns: String(originNs), origin: 0, timezone, extent: [0, 1] });
}

describe("time axis", () => {
  it("labels an hour of minutes with the day as context", () => {
    const axis = datetimeAxis("2026-10-12T08:00:00Z", "s");
    const t = axis.ticks(0, 3600, 800);
    expect(t.minor[0].label).toBe("08:00");
    expect(t.minor.map((m) => m.label)).toContain("08:30");
    expect(t.pinned).toBe("Mon Oct 12, 2026");
  });

  it("counts months and days on across a new year", () => {
    const axis = datetimeAxis("2023-10-01T00:00:00Z", "s");
    const months = axis.ticks(0, 200 * 86400, 900).minor.map((m) => m.label);
    expect(months.slice(0, 5)).toEqual(["Oct", "Nov", "Dec", "2024", "Feb"]);
    const days = axis.ticks(88 * 86400, 95 * 86400, 900).minor.map((m) => m.label);
    expect(days).toEqual(["28", "29", "30", "31", "1", "2", "3", "4"]);
  });

  it("labels sub-second ticks as fractions with the second as context", () => {
    const axis = datetimeAxis("2026-10-12T08:00:00Z", "ns");
    const t = axis.ticks(1e9, 1e9 + 2_000_000, 800); // 2 ms after 08:00:01
    expect(t.minor.length).toBeGreaterThan(3);
    expect(t.minor[0].label).toMatch(/^\.000/);
    expect(t.pinned).toBe("Oct 12, 2026 08:00:01");
  });

  it("reaches single nanoseconds", () => {
    const axis = datetimeAxis("2026-10-12T00:00:00Z", "ns");
    const t = axis.ticks(100, 120, 800);
    const labels = t.minor.map((m) => m.label);
    expect(labels).toContain(".000 000 110");
  });

  it("ticks centuries as years, before 1677 too", () => {
    // 1066 in seconds: below what nanoseconds reach
    const originNs = BigInt(Date.UTC(1066, 9, 14)) * 1_000_000n;
    const axis = new TimeAxis({ kind: "datetime", unit: "s", origin_ns: String(originNs), origin: 0, timezone: "UTC", extent: [0, 1] });
    const span = 950 * 365.25 * 86400;
    const t = axis.ticks(0, span, 800);
    expect(t.minor.map((m) => m.label)).toEqual(expect.arrayContaining(["1100", "1500", "1900"]));
  });

  it("keeps hour ticks on the local clock across a daylight-saving change", () => {
    // Europe/Amsterdam: 2026-03-29 02:00 local jumps to 03:00 (UTC+1 → UTC+2)
    const axis = datetimeAxis("2026-03-28T22:00:00Z", "s", "Europe/Amsterdam");
    const t = axis.ticks(0, 8 * 3600, 900);
    const labels = t.minor.map((m) => m.label);
    expect(labels).not.toContain("02:00");
    expect(labels).toContain("03:00");
    expect(labels).toContain("04:00");
    // 23-hour day: midnight to midnight around the change
    const day0 = localToUtc(2026, 3, 29, 0, 0, 0, "Europe/Amsterdam");
    const day1 = localToUtc(2026, 3, 30, 0, 0, 0, "Europe/Amsterdam");
    expect((day1 - day0) / 3_600_000).toBe(23);
    expect(offsetMs(Date.UTC(2026, 6, 1), "Europe/Amsterdam")).toBe(2 * 3_600_000);
  });

  it("formats full precision for tooltips in the data's unit", () => {
    const axis = datetimeAxis("2026-10-12T08:00:00Z", "us");
    expect(axis.formatFull(1_500_250)).toBe("2026-10-12 08:00:01.500 250 UTC");
    const days = datetimeAxis("2026-10-12T00:00:00Z", "s");
    expect(days.formatFull(86_400)).toBe("2026-10-13"); // midnight: the date alone
    expect(days.formatFull(86_401)).toBe("2026-10-13 00:00:01 UTC");
    expect(axis.nsOf(1).toString()).toBe((BigInt(Date.parse("2026-10-12T08:00:00Z")) * 1_000_000n + 1000n).toString());
    expect(axis.nsOf(1) % NS).toBe(1000n);
  });

  it("formats durations", () => {
    expect(formatDuration(1_500_000, 0)).toBe("1.5 ms");
    expect(formatDuration(90e9, 0)).toBe("1.5 min");
    expect(formatDuration(5000, 1000)).toBe("5 µs");
    const axis = new TimeAxis({ kind: "duration", unit: "ns", origin_ns: "0", origin: 0, timezone: "UTC", extent: [0, 1] });
    const labels = axis.ticks(0, 50_000, 800).minor.map((m) => m.label);
    expect(labels).toContain("10 µs");
  });

  it("the time cursor from an anchor (Axis.relative_to): T0, T+, T−", () => {
    const s = 1e9;
    const origin = BigInt(Date.parse("2026-10-12T08:00:00Z")) * 1_000_000n;
    const anchor = String(origin + 300_000_000_000n); // 08:05
    const axis = new TimeAxis({ kind: "datetime", unit: "ns", origin_ns: String(origin), origin: 0, timezone: "UTC", extent: [0, 1], axis: { anchor_ns: anchor } });
    expect(axis.formatCursor(300 * s, 0, 3600 * s, 800)).toBe("T0");
    expect(axis.formatCursor(600 * s, 0, 3600 * s, 800)).toBe("T+5.00 min"); // (4.5 s a px)
    expect(axis.formatCursor(270 * s, 0, 3600 * s, 800)).toBe("T−30 s");
    // numbers have no anchor: absolute
    const n = new TimeAxis({ kind: "number", unit: "", origin_ns: "0", origin: 0, timezone: "UTC", extent: [0, 9], axis: { anchor_ns: "5" } });
    expect(n.anchor).toBe(null);
    expect(n.formatCursor(2, 0, 9, 800)).toBe("2");
  });

  it("the time cursor: as precise as a px, the date only over more than a day", () => {
    const axis = datetimeAxis("2026-10-12T08:00:00Z", "ns");
    const s = 1e9;
    // an hour on 800 px: 4.5 s a px
    expect(axis.formatCursor(2095.5 * s, 0, 3600 * s, 800)).toBe("08:34:55");
    // ten seconds: 12.5 ms a px, to the ms
    expect(axis.formatCursor(2095.7121 * s, 2090 * s, 2100 * s, 800)).toBe("08:34:55.712");
    // 10 µs: to the ns (grouped as the tooltip groups them)
    expect(axis.formatCursor(2095.712345678 * s, 2095.7123 * s, 2095.71231 * s, 800)).toBe("08:34:55.712\u2009345\u2009678");
    // across midnight: the date too
    expect(axis.formatCursor(3600 * 17 * s, 3600 * 15 * s, 3600 * 18 * s, 800)).toBe("2026-10-13 01:00:00");
    // a week: to the minute, with the date
    expect(axis.formatCursor(86400 * 3 * s, 0, 86400 * 7 * s, 800)).toBe("2026-10-15 08:00");
    // a year: days; a century: months; ten centuries: years
    expect(axis.formatCursor(86400 * 3 * s, 0, 86400 * 365 * s, 300)).toBe("2026-10-15");
    expect(axis.formatCursor(86400 * 3 * s, 0, 86400 * 36500 * s, 300)).toBe("2026-10");
    expect(axis.formatCursor(86400 * 3 * s, 0, 86400 * 365000 * s, 300)).toBe("2026");
    // a data unit of seconds: no decimals, however close
    const secs = datetimeAxis("2026-10-12T08:00:00Z", "s");
    expect(secs.formatCursor(2095, 2094, 2096, 800)).toBe("08:34:55");
    // in the plot's time zone
    const ams = datetimeAxis("2026-10-12T08:00:00Z", "s", "Europe/Amsterdam");
    expect(ams.formatCursor(60, 0, 3600, 800)).toBe("10:01:00");
    // ranks, numbers, durations: as the tooltip writes them
    const order = new TimeAxis({ kind: "order", unit: "", origin_ns: "0", origin: 0, timezone: "UTC", extent: [0, 9] });
    expect(order.formatCursor(1182.4, 1100, 1300, 800)).toBe("#1\u2009183");
  });

  it("numbers and ranks", () => {
    expect(niceStep(0.13, false)).toBeCloseTo(0.2);
    expect(niceStep(0.3, true)).toBe(1);
    const order = new TimeAxis({ kind: "order", unit: "", origin_ns: "0", origin: 0, timezone: "UTC", extent: [0, 9] });
    expect(order.ticks(-0.5, 9.5, 800).minor[0].label).toBe("#1");
    const nums = new TimeAxis({ kind: "number", unit: "", origin_ns: "0", origin: 100, timezone: "UTC", extent: [0, 1] });
    expect(nums.ticks(0, 1, 800).minor[0].label).toBe("100");
  });
});

describe("camera", () => {
  it("zooms around a point and keeps it in place", () => {
    const c = new TimeCamera();
    c.width = 1000;
    c.setLimits([0, 1000], 1e-6);
    c.fit(0, 1000, 0);
    const before = c.fromPx(250);
    c.zoomAt(250, 4);
    expect(c.fromPx(250)).toBeCloseTo(before, 9);
    expect(c.span).toBeCloseTo(250, 6);
  });

  it("stops at the smallest span per pixel", () => {
    const c = new TimeCamera();
    c.width = 1000;
    c.setLimits([0, 1e9], 0.05);
    c.fit(0, 1e9, 0);
    for (let i = 0; i < 100; i++) c.zoomAt(500, 10);
    expect(c.span).toBeCloseTo(50, 6);
  });

  it("keeps the view between zoom_min and zoom_max, about its middle when it has to", () => {
    const c = new TimeCamera();
    c.width = 1000;
    c.setLimits([0, 10_000], 1e-6);
    c.setSpans(100, 2_000);
    // zooming in stops at zoom_min, keeping the point under the pointer
    c.fit(4_000, 6_000, 0);
    const at = c.fromPx(300);
    for (let i = 0; i < 20; i++) c.zoomAt(300, 2);
    expect(c.span).toBeCloseTo(100, 6);
    expect(c.fromPx(300)).toBeCloseTo(at, 6);
    // out stops at zoom_max
    for (let i = 0; i < 20; i++) c.zoomAt(300, 0.5);
    expect(c.span).toBeCloseTo(2_000, 6);
    // fitting a range shorter or longer: its middle, at the limit
    c.fit(5_000, 5_010, 0);
    expect(c.span).toBeCloseTo(100, 6);
    expect(c.left + c.span / 2).toBeCloseTo(5_005, 6);
    c.fitExtent();
    expect(c.span).toBeCloseTo(2_000, 6);
    expect(c.left + c.span / 2).toBeCloseTo(5_000, 6);
    // a wider plot shows the same span (the limits are spans, not scales)
    c.setWidth(2000);
    expect(c.span).toBeCloseTo(2_000, 6);
    // no limits again: zoom out past 2000
    c.setSpans(null, null);
    c.zoomAt(500, 0.5);
    expect(c.span).toBeCloseTo(4_000, 6);
  });
});

describe("dodge", () => {
  it("spreads ties over sub-rows: center, above, below", () => {
    expect([0, 1, 2, 3, 4].map(rowOffset)).toEqual([0, -1, 1, -2, 2]);
    const xs = new Float64Array([10, 10, 10, 30, 30.5]);
    const out = new Float32Array(5);
    dodge(xs, 0, 5, 8, 3, 5, out);
    expect(Array.from(out)).toEqual([0, -5, 5, 0, -5]);
  });

  it("overlays on the longest-free row when all are taken", () => {
    const xs = new Float64Array([0, 0, 0, 0]);
    const out = new Float32Array(4);
    dodge(xs, 0, 4, 8, 3, 5, out);
    expect(Array.from(out)).toEqual([0, -5, 5, 0]);
  });

  it("fits the rows to the lane", () => {
    expect(rowsFor(30, 8, 5)).toBe(5); // offsets up to ±10 px: marks stay in the lane
    expect(rowsFor(12, 8, 5)).toBe(1);
    expect(rowsFor(400, 8, 5)).toBe(79); // a full-screen lane: many sub-rows
    expect(rowsFor(2000, 8, 5)).toBe(101); // at most MAX_ROWS
  });
});

describe("helpers", () => {
  it("binary searches", () => {
    const a = [1, 2, 2, 2, 5];
    expect(lowerBound(a, 2)).toBe(1);
    expect(upperBound(a, 2)).toBe(4);
    expect(lowerBound(a, 2, 2, 4)).toBe(2);
  });

  it("finds long gaps in the order of events", () => {
    const t = new Float64Array([0, 1, 2, 3, 4, 1000, 1001, 1002]);
    const gaps = findGaps(t);
    expect(gaps).toEqual([{ at: 4.5, span: 996 }]);
  });
});

describe("linked plots: times between time bases", () => {
  const base = (origin: string, unit: "s" | "ms" | "us" | "ns", start = 0): LinkFrame => ({ kind: "datetime", originNs: BigInt(origin), origin: 0, unitNs: { s: 1e9, ms: 1e6, us: 1e3, ns: 1 }[unit], start, skip: null });

  it("aligns absolute times across origins and units", () => {
    const a = base("1791792000000000000", "us"); // 2026-10-12 08:00 UTC
    const b = base("1791795600000000000", "ms"); // an hour later, in ms
    // 90 minutes after a's origin is 30 minutes after b's
    expect(convert(90 * 60e6, a, b, "time")).toBeCloseTo(30 * 60e3, 6);
    expect(convert(30 * 60e3, b, a, "time")).toBeCloseTo(90 * 60e6, 6);
  });

  it("aligns plots from their own start with align 'start'", () => {
    const monday = base("1791792000000000000", "ms", 5_000);
    const tuesday = base("1791878400000000000", "us", 2_000_000);
    // 10 s after Monday's first time is 10 s after Tuesday's
    expect(convert(15_000, monday, tuesday, "start")).toBeCloseTo(12_000_000, 6);
  });

  it("converts through times when the plots skip different stretches", () => {
    const H = 3600e3; // ms
    // plot a skips 10:00-12:00 of its day, b nothing: a's 13:00 is at 11:00 + a sliver
    const a = { ...base("1791792000000000000", "ms"), skip: new Skip([[2 * H, 2 * H]]) }; // from 08:00
    const b = base("1791792000000000000", "ms");
    const at13 = a.skip.place(5 * H);
    expect(convert(at13, a, b, "time")).toBeCloseTo(5 * H, 3);
    expect(convert(5 * H, b, a, "time")).toBeCloseTo(at13, 6);
    // a time a skips is at its break, and back
    expect(convert(convert(3 * H, b, a, "time"), a, b, "time")).toBeCloseTo(3 * H, 0);
  });

  it("links only comparable kinds", () => {
    const t = base("0", "ms");
    const n: LinkFrame = { kind: "number", originNs: 0n, origin: 10, unitNs: 1, start: 0, skip: null };
    expect(compatible(t, n, "time")).toBe(false);
    expect(compatible(t, { ...t, kind: "duration" }, "time")).toBe(false);
    expect(compatible(t, { ...t, kind: "duration" }, "start")).toBe(true);
    expect(convert(5, n, { ...n, origin: 12 }, "time")).toBe(3);
  });
});

describe("dodging: the spacing of sub-rows", () => {
  it("is a mark and a pixel apart when there is room (marks do not overlap)", () => {
    expect(spacing(184, 8, 6)).toBe(9);
    expect(spacing(184, 8, 0)).toBe(9);
  });
  it("closes up to fit the rows the events need, down to MIN_STEP of a mark", () => {
    expect(spacing(184, 8, 12)).toBeCloseTo((92 - 4 - 18.4) / 12, 6); // 5.8 px: fills the lane
    expect(spacing(30, 8, 2)).toBe(8 * MIN_STEP); // a normal lane: as before
    expect(spacing(30, 8, 40)).toBe(8 * MIN_STEP);
    expect(spacing(30, 2, 1)).toBe(3); // a tiny mark: at least 2.5 px, at most a mark + 1
  });
});

describe("story timelines: stem labels", () => {
  const space = { levels: 3, gap: 6, inset: 8, left: 0, right: 1000, shape: "straight" as const };
  /** Boxes of a level that overlap, and stems that pass behind a box nearer the line. */
  const problems = (placed: StemPlaced[]) => {
    let overlaps = 0;
    let behind = 0;
    for (const a of placed) {
      for (const b of placed) {
        if (a === b) continue;
        if (a.level === b.level && a.x0 < b.x0 + b.w && b.x0 < a.x0 + a.w) overlaps++;
        const sameSide = Math.sign(a.level) === Math.sign(b.level);
        if (sameSide && Math.abs(b.level) < Math.abs(a.level) && a.cx > b.x0 && a.cx < b.x0 + b.w) behind++;
      }
    }
    return { overlaps, behind };
  };
  const random = (n: number, seed: number) => {
    let s = seed;
    const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
    return Array.from({ length: n }, (_, index) => ({ index, x: rnd() * 1000, w: 60 + rnd() * 120, importance: Math.floor(rnd() * 3) }));
  };

  it("alternates levels above and below", () => {
    expect(levelOrder(2)).toEqual([1, -1, 2, -2]);
    const placed = placeStems([0, 20, 40, 60].map((x, index) => ({ index, x: 100 + x, w: 100, importance: 0 })), space);
    expect(placed.map((p) => p.level).slice(0, 2)).toEqual([1, -1]);
  });

  it("never overlaps boxes, and no stem passes behind a box (straight and curved)", () => {
    for (const shape of ["straight", "curved"] as const) {
      for (const seed of [1, 2, 3, 4, 5]) {
        const placed = placeStems(random(40, seed), { ...space, shape });
        expect(problems(placed)).toEqual({ overlaps: 0, behind: 0 });
        for (const p of placed) {
          if (shape === "straight") expect(p.cx).toBe(p.x); // the box is over its event
          expect(p.cx).toBeGreaterThanOrEqual(p.x0);
          expect(p.cx).toBeLessThanOrEqual(p.x0 + p.w);
        }
      }
    }
  });

  it("curved stems fit more boxes where events crowd", () => {
    const crowd = random(40, 7).map((it) => ({ ...it, x: 400 + it.x / 5 }));
    const straight = placeStems(crowd, space).length;
    const curved = placeStems(crowd, { ...space, shape: "curved" }).length;
    expect(curved).toBeGreaterThan(straight);
  });

  it("places the important first", () => {
    const crowded = [0, 10, 20].map((x, index) => ({ index, x: 300 + x, w: 80, importance: index === 2 ? 3 : 1 }));
    const placed = placeStems(crowded, { ...space, levels: 1 });
    expect(placed.find((p) => p.index === 2)?.level).toBe(1);
  });

  it("an event at the edge keeps its box, within a stem's margin of the bounds", () => {
    const [first] = placeStems([{ index: 0, x: 0, w: 120, importance: 0 }], space);
    expect(first.x0).toBeGreaterThanOrEqual(-7);
    expect(first.cx).toBe(0);
    const [last] = placeStems([{ index: 0, x: 1000, w: 120, importance: 0 }], space);
    expect(last.x0 + last.w).toBeLessThanOrEqual(1007);
  });

  it("fits as many levels as the lane holds", () => {
    expect(levelsFor(460, 38, 6, 14)).toBe(4); // (230 − 3 − 14 + 6) / 44
    expect(levelsFor(40, 38, 6, 14)).toBe(0);
    expect(levelOffset(1, 38, 6, 14)).toBe(-33);
    expect(levelOffset(-2, 38, 6, 14)).toBe(77);
  });
});

describe("story timelines: wrapping and badges", () => {
  const measure = (t: string) => t.length * 7; // 7 px a character

  it("keeps a title that fits on one line", () => {
    expect(wrapText("Rollback started", 200, 2, measure)).toEqual(["Rollback started"]);
    expect(wrapText("Rollback started", Infinity, 2, measure)).toEqual(["Rollback started"]);
  });

  it("wraps at spaces onto at most two lines, the rest cut with an ellipsis", () => {
    const lines = wrapText("Queue of failed payments retried after the fix was deployed", 140, 2, measure);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe("Queue of failed");
    expect(lines[1].endsWith("…")).toBe(true);
    for (const l of lines) expect(measure(l)).toBeLessThanOrEqual(140);
    expect(wrapText("Supercalifragilistic", 70, 2, measure)[0].endsWith("…")).toBe(true);
  });

  it("groups events without a box, never across one with a box", () => {
    const hidden = [10, 20, 30, 200, 400].map((x, index) => ({ index, x }));
    expect(clusterHidden(hidden, 48).map((c) => c.indices)).toEqual([[0, 1, 2], [3], [4]]);
    expect(clusterHidden(hidden, 48, [25]).map((c) => c.indices)).toEqual([[0, 1], [2], [3], [4]]);
  });

  it("places badges after every event, and they do not push events out", () => {
    const space = { levels: 2, gap: 6, inset: 8, left: 0, right: 1000, shape: "straight" as const };
    const events = [100, 400, 700].map((x, index) => ({ index, x, w: 120, importance: 0 }));
    const without = placeStems(events, space);
    const withBadge = placeStems([...events, { index: -1, x: 110, w: 30, importance: -Infinity, badge: true }], space);
    expect(withBadge.filter((p) => p.index >= 0)).toEqual(without);
  });
});

describe("the palette's steps for light and dark backgrounds", () => {
  const steps: [string, string][] = [
    ["#2a78d6", "#3987e5"],
    ["#eb6834", "#d95926"],
  ];
  it("swaps the light steps for the dark ones and back, keeping alpha and other colors", () => {
    // blue (opaque), orange (half), the gray of missing values
    const color = new Uint8Array([0x2a, 0x78, 0xd6, 255, 0xeb, 0x68, 0x34, 128, 0xa8, 0xad, 0xb3, 255]);
    const held = { dark: false };
    expect(toStep(held, color, steps, true)).toBe(true);
    expect([...color]).toEqual([0x39, 0x87, 0xe5, 255, 0xd9, 0x59, 0x26, 128, 0xa8, 0xad, 0xb3, 255]);
    expect(toStep(held, color, steps, true)).toBe(false); // already dark
    expect(toStep(held, color, steps, false)).toBe(true);
    expect([...color]).toEqual([0x2a, 0x78, 0xd6, 255, 0xeb, 0x68, 0x34, 128, 0xa8, 0xad, 0xb3, 255]);
  });
  it("leaves a layer without steps as it is", () => {
    const color = new Uint8Array([0x2a, 0x78, 0xd6, 255]);
    const held = { dark: false };
    expect(toStep(held, color, null, true)).toBe(false);
    expect(held.dark).toBe(true);
    expect([...color]).toEqual([0x2a, 0x78, 0xd6, 255]);
  });
  it("gives a legend color its step", () => {
    expect(stepped("#2A78D6", steps, true)).toBe("#3987e5");
    expect(stepped("#2a78d6", steps, false)).toBe("#2a78d6");
    expect(stepped("#123456", steps, true)).toBe("#123456");
  });
});

describe("text that is never cut off", () => {
  const width = (t: string) => t.length * 7;
  const cut = (t: string, room: number) => {
    for (let n = t.length; n >= 4; n--) if ((n + 1) * 7 <= room) return t.slice(0, n) + "…";
    return "";
  };
  it("puts a milestone's text right of it, or left at the plot's right edge", () => {
    expect(besideMilestone("Release", 100, 10, 0, 500, width, cut)).toEqual({ text: "Release", x: 110 });
    // 7 letters (49 px) do not fit between 490 and 500: left of the diamond
    expect(besideMilestone("Release", 480, 10, 0, 500, width, cut)).toEqual({ text: "Release", x: 421 });
  });
  it("cuts it on the side with more room when it fits on neither, or leaves it out", () => {
    expect(besideMilestone("Release candidate", 60, 10, 0, 130, width, cut)).toEqual({ text: "Release…", x: 70 });
    expect(besideMilestone("Release candidate", 20, 10, 0, 40, width, cut)).toBeNull();
  });
  it("picks dark or white text by the colors under it", () => {
    expect(inkFor([[42, 120, 214]])).toBe("#ffffff"); // the palette's blue
    expect(inkFor([[237, 161, 0]])).toBe("#1b2430"); // yellow
    // a green bar with no progress yet is its pale tint: dark text, not white
    const green = [84, 162, 75];
    expect(inkFor([progressTint(green, [255, 255, 255])])).toBe("#1b2430");
    expect(inkFor([progressTint(green, [18, 23, 29])])).toBe("#ffffff");
  });
});
