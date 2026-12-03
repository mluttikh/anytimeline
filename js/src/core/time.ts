// The time axis: ticks and labels from nanoseconds to centuries, in the plot's time zone.
//
// Positions are float64 ticks relative to the spec's origin (see TimeSpec). Datetimes are
// generated in BigInt nanoseconds so labels stay exact far from 1970, then turned back into
// ticks. Calendar steps (days, months, years) follow the local calendar of the time zone,
// so a day with a daylight-saving change has 23 or 25 hours.

import type { AxisLocale, AxisSpec, AxisUnit, TimeSpec } from "./types";

export const UNIT_NS: Record<string, number> = { s: 1e9, ms: 1e6, us: 1e3, ns: 1, "": 1 };

export interface Tick {
  /** Position in ticks (the spec's unit, relative to its origin). */
  x: number;
  label: string;
}

export interface AxisTicks {
  /** The row of tick marks and labels. */
  minor: Tick[];
  /** Context labels (the day of hour ticks, the year of month ticks), at their boundaries. */
  context: Tick[];
  /** The context label of the unit that holds the left edge (shown pinned there). */
  pinned: string;
}

const SECOND = 1e9;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Sub-day steps in ns (fixed length in local time). */
const FIXED_STEPS = [
  1, 2, 5, 10, 20, 50, 100, 200, 500,
  1e3, 2e3, 5e3, 1e4, 2e4, 5e4, 1e5, 2e5, 5e5,
  1e6, 2e6, 5e6, 1e7, 2e7, 5e7, 1e8, 2e8, 5e8,
  SECOND, 2 * SECOND, 5 * SECOND, 10 * SECOND, 15 * SECOND, 30 * SECOND,
  MINUTE, 2 * MINUTE, 5 * MINUTE, 10 * MINUTE, 15 * MINUTE, 30 * MINUTE,
  HOUR, 2 * HOUR, 3 * HOUR, 6 * HOUR, 12 * HOUR,
];

type CalendarStep = { kind: "day"; n: number } | { kind: "month"; n: number } | { kind: "year"; n: number };
const CALENDAR_STEPS: CalendarStep[] = [
  { kind: "day", n: 1 }, { kind: "day", n: 2 }, { kind: "day", n: 7 },
  { kind: "month", n: 1 }, { kind: "month", n: 3 }, { kind: "month", n: 6 },
  { kind: "year", n: 1 }, { kind: "year", n: 2 }, { kind: "year", n: 5 }, { kind: "year", n: 10 },
  { kind: "year", n: 20 }, { kind: "year", n: 50 }, { kind: "year", n: 100 }, { kind: "year", n: 200 },
  { kind: "year", n: 500 }, { kind: "year", n: 1000 },
];
const APPROX_NS: Record<CalendarStep["kind"], number> = { day: DAY, month: 30.44 * DAY, year: 365.25 * DAY };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEKDAYS_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Minimum pixels between tick labels, by the kind of label. */
const MIN_SPACING = { short: 56, medium: 72, long: 96 };

// ---------------------------------------------------------------------- time zones

interface Parts {
  y: number;
  mo: number; // 1-12
  d: number;
  h: number;
  mi: number;
  s: number;
}

const formats = new Map<string, Intl.DateTimeFormat>();

function formatter(tz: string): Intl.DateTimeFormat {
  let f = formats.get(tz);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat("en-US", {
        timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric",
        hour: "numeric", minute: "numeric", second: "numeric", era: "short",
      });
    } catch {
      f = formatter("UTC");
    }
    formats.set(tz, f);
  }
  return f;
}

/** Local calendar parts of a UTC instant (milliseconds since the epoch). */
export function partsAt(ms: number, tz: string): Parts {
  if (tz === "UTC") {
    const d = new Date(ms);
    return { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds() };
  }
  const out: Parts = { y: 1970, mo: 1, d: 1, h: 0, mi: 0, s: 0 };
  let bc = false;
  for (const p of formatter(tz).formatToParts(new Date(ms))) {
    if (p.type === "year") out.y = Number(p.value);
    else if (p.type === "month") out.mo = Number(p.value);
    else if (p.type === "day") out.d = Number(p.value);
    else if (p.type === "hour") out.h = Number(p.value) % 24;
    else if (p.type === "minute") out.mi = Number(p.value);
    else if (p.type === "second") out.s = Number(p.value);
    else if (p.type === "era") bc = p.value.startsWith("B");
  }
  if (bc) out.y = 1 - out.y;
  return out;
}

/** The zone's offset from UTC at an instant, in milliseconds. */
export function offsetMs(ms: number, tz: string): number {
  if (tz === "UTC") return 0;
  const p = partsAt(ms, tz);
  const asUtc = utcOf(p.y, p.mo, p.d, p.h, p.mi, p.s);
  return asUtc - Math.floor(ms / 1000) * 1000;
}

/** The instant of a UTC wall time; months and days past their end carry over (13/1 is
 * January of the next year). */
export function utcOf(y: number, mo: number, d: number, h = 0, mi = 0, s = 0): number {
  const date = new Date(Date.UTC(2000, 0, 1, h, mi, s));
  date.setUTCFullYear(y, mo - 1, d); // years 0-99 too
  return date.getTime();
}

/** The UTC instant (ms) of a local wall time; at a gap or overlap, the later reading. */
export function localToUtc(y: number, mo: number, d: number, h: number, mi: number, s: number, tz: string): number {
  const wall = utcOf(y, mo, d, h, mi, s);
  let guess = wall - offsetMs(wall, tz);
  guess = wall - offsetMs(guess, tz);
  return guess;
}

// ---------------------------------------------------------------------- skipped time

/** Of a skipped stretch, the axis keeps this fraction (timebase.py's KEEP): a sliver, so
 * every time has a position of its own and positions map back to times exactly. */
export const KEEP = 1e-6;

/** Stretches of time taken out of the axis (skip=; timebase.py's Skip): a position is a
 * tick less the time skipped before it; a skipped stretch keeps KEEP of its length, its
 * break, where a time in it is placed in order. */
export class Skip {
  /** Each break's position, and the ticks its stretch spans. */
  readonly at: Float64Array;
  readonly removed: Float64Array;
  /** What the axis keeps of each stretch (KEEP of it). */
  private readonly kept: Float64Array;
  /** The ticks taken out before break k (k = 0 .. n). */
  private readonly before: Float64Array;
  /** The stretches, in plain ticks. */
  private readonly starts: Float64Array;
  private readonly ends: Float64Array;

  constructor(breaks: [number, number][]) {
    const n = breaks.length;
    this.at = new Float64Array(n);
    this.removed = new Float64Array(n);
    this.kept = new Float64Array(n);
    this.before = new Float64Array(n + 1);
    this.starts = new Float64Array(n);
    this.ends = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      this.at[k] = breaks[k][0];
      this.removed[k] = breaks[k][1];
      this.kept[k] = breaks[k][1] * KEEP;
      this.before[k + 1] = this.before[k] + this.removed[k] - this.kept[k];
      this.starts[k] = this.at[k] + this.before[k];
      this.ends[k] = this.starts[k] + this.removed[k];
    }
  }

  /** The last k with a[k] <= v (-1: none). */
  private static last(a: Float64Array, v: number): number {
    let lo = 0;
    let hi = a.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (a[mid] <= v) lo = mid + 1;
      else hi = mid;
    }
    return lo - 1;
  }

  /** The position of a plain tick. */
  place(t: number): number {
    const k = Skip.last(this.starts, t);
    if (k < 0) return t;
    return t < this.ends[k] ? this.at[k] + (t - this.starts[k]) * KEEP : t - this.before[k + 1];
  }

  /** The plain tick of a position. */
  time(x: number): number {
    const k = Skip.last(this.at, x);
    if (k < 0) return x;
    return x < this.at[k] + this.kept[k] ? this.starts[k] + (x - this.at[k]) / KEEP : x + this.before[k + 1];
  }

  /** Whether a plain tick is in a skipped stretch (its end is not: shown time resumes). */
  inside(t: number): boolean {
    const k = Skip.last(this.starts, t);
    return k >= 0 && t < this.ends[k];
  }

  /** Where shown time resumes after the stretch a plain tick is in (its own position when in
   * none): a day that starts in a skipped stretch is labeled there. */
  resume(t: number): number {
    const k = Skip.last(this.starts, t);
    return k >= 0 && t < this.ends[k] ? this.at[k] + this.kept[k] : this.place(t);
  }
}

/** Context ticks moved onto a break (skip=): of those at one place, the last (the day shown
 * after the break), in order. */
function atBreaks(ticks: Tick[]): Tick[] {
  const out: Tick[] = [];
  for (const t of ticks) {
    if (out.length && out[out.length - 1].x === t.x) out[out.length - 1] = t;
    else out.push(t);
  }
  return out;
}

// ---------------------------------------------------------------------- axis

export class TimeAxis {
  readonly kind: TimeSpec["kind"];
  readonly perNs: number;
  /** skip=: stretches taken out of the axis; ticks are then positions. Null: none. */
  readonly skip: Skip | null;
  /** fold="day": durations are times of day, written as a clock writes them. */
  readonly clock: boolean;
  /** How much more time than its span a view shows (skip=), for the ticks' loops. */
  private stretch = 1;
  private readonly originNs: bigint;
  private readonly origin: number;
  readonly tz: string;
  /** Axis.format: tick labels for a datetime axis. */
  private readonly format: AxisSpec["format"];
  /** Axis.relative_to (absolute ns): ticks are durations from it ("T+5 min"); null: none. */
  readonly anchor: bigint | null;
  private readonly weekStart: "monday" | "sunday";
  /** Axis.grid: which ticks get a line across the lanes. */
  readonly grid: "ticks" | "major" | "none";
  /** Axis.position: above the lanes, below them, or both. */
  readonly position: "top" | "bottom" | "both";
  /** Axis.locale, resolved in Python: names, and the patterns of the labels it writes. */
  readonly locale: AxisLocale | null;
  private readonly names: { months: string[]; monthsLong: string[]; monthsAlone: string[]; monthsAloneLong: string[]; weekdays: string[]; weekdaysLong: string[]; amPm: string[] };

  constructor(spec: TimeSpec) {
    this.kind = spec.kind;
    this.perNs = UNIT_NS[spec.unit] ?? 1;
    this.skip = spec.skip?.breaks?.length ? new Skip(spec.skip.breaks) : null;
    this.clock = spec.kind === "duration" && spec.fold === "day";
    this.originNs = BigInt(spec.origin_ns || "0");
    this.origin = spec.origin || 0;
    this.tz = spec.timezone || "UTC";
    const a = spec.axis ?? {};
    this.format = a.format ?? null;
    const timed = this.kind === "datetime" || this.kind === "duration";
    this.anchor = timed && typeof a.anchor_ns === "string" && /^-?\d+$/.test(a.anchor_ns) ? BigInt(a.anchor_ns) : null;
    this.weekStart = a.week_start === "sunday" ? "sunday" : "monday";
    this.grid = a.grid === "major" || a.grid === "none" ? a.grid : "ticks";
    this.position = a.position === "bottom" || a.position === "both" ? a.position : "top";
    // Axis.locale: names and the patterns of the labels the axis writes (locales.py)
    const loc = a.locale ?? null;
    this.locale = loc;
    this.names = {
      months: loc?.months ?? MONTHS,
      monthsLong: loc?.months_long ?? MONTHS_LONG,
      monthsAlone: loc?.months_standalone ?? MONTHS,
      monthsAloneLong: loc?.months_standalone_long ?? MONTHS_LONG,
      weekdays: loc?.weekdays ?? WEEKDAYS,
      weekdaysLong: loc?.weekdays_long ?? WEEKDAYS_LONG,
      amPm: loc?.am_pm ?? ["AM", "PM"],
    };
  }

  /** The ticks that get a line across the lanes (Axis.grid): all, the larger unit's starts
   * (an axis without them: all), or none. */
  gridTicks(ticks: AxisTicks): Tick[] {
    if (this.grid === "none") return [];
    return this.grid === "major" && ticks.context.length ? ticks.context : ticks.minor;
  }

  /** The names a typed date may use: each month's (index 0: January), weekdays and AM/PM,
   * in English and in the axis' locale. */
  calendarNames(): { months: string[][]; weekdays: string[]; amPm: string[] } {
    const n = this.names;
    const months = MONTHS.map((_, i) => [MONTHS[i], MONTHS_LONG[i], n.months[i], n.monthsLong[i], n.monthsAlone[i], n.monthsAloneLong[i]]);
    return { months, weekdays: [...WEEKDAYS, ...WEEKDAYS_LONG, ...n.weekdays, ...n.weekdaysLong], amPm: n.amPm };
  }

  /** Absolute ns of a tick (datetime: since the epoch; duration: since zero); with skip=, of
   * a position. */
  /** The time from position a to position b, in ticks: elapsed time, with the stretches
   * skip= took out counted back in. */
  elapsed(a: number, b: number): number {
    return this.skip ? this.skip.time(b) - this.skip.time(a) : b - a;
  }

  nsOf(x: number): bigint {
    if (this.skip) x = this.skip.time(x);
    const whole = Math.floor(x);
    const frac = x - whole;
    return this.originNs + BigInt(whole) * BigInt(this.perNs) + BigInt(Math.round(frac * this.perNs));
  }

  /** A tick of an absolute ns value; with skip=, its position (in a skipped stretch: its
   * break's). */
  tickOf(ns: bigint): number {
    const t = Number(ns - this.originNs) / this.perNs;
    return this.skip ? this.skip.place(t) : t;
  }

  /** A tick of the axis at an absolute ns value: NaN in a skipped stretch (none drawn). */
  private axisTick(ns: bigint): number {
    const t = Number(ns - this.originNs) / this.perNs;
    if (!this.skip) return t;
    return this.skip.inside(t) ? NaN : this.skip.place(t);
  }

  ticks(left: number, right: number, widthPx: number): AxisTicks {
    if (!(right > left) || widthPx <= 0) return { minor: [], context: [], pinned: "" };
    if (!this.skip) return this.ticksIn(left, right, widthPx);
    // skip=: ticks of the time in view, those in skipped stretches left out
    this.stretch = Math.min(50, Math.max(1, Number(this.nsOf(right) - this.nsOf(left)) / ((right - left) * this.perNs)));
    const out = this.ticksIn(left, right, widthPx);
    this.stretch = 1;
    return { ...out, minor: out.minor.filter((t) => !Number.isNaN(t.x)), context: atBreaks(out.context) };
  }

  /** A context tick (a day, a month starts) at an absolute ns value: in a skipped stretch, at
   * its break, where the day's shown time starts. */
  private contextTick(ns: bigint): number {
    const t = Number(ns - this.originNs) / this.perNs;
    return this.skip ? this.skip.resume(t) : t;
  }

  private ticksIn(left: number, right: number, widthPx: number): AxisTicks {
    if (this.anchor !== null) return this.relativeTicks(left, right, widthPx, this.anchor);
    if (this.kind === "datetime") return this.calendarTicks(left, right, widthPx);
    if (this.kind === "duration") return this.durationTicks(left, right, widthPx);
    if (this.kind === "order") return this.numberTicks(left, right, widthPx, (v) => `#${fmtNumber(v + 1)}`, 0);
    return this.numberTicks(left, right, widthPx, (v) => fmtNumber(v), this.origin);
  }

  // -- plain numbers and ranks

  private numberTicks(left: number, right: number, widthPx: number, label: (v: number) => string, offset: number): AxisTicks {
    const step = niceStep((right - left) * (MIN_SPACING.short / widthPx), this.kind === "order");
    const minor: Tick[] = [];
    // skip=: the values in view, those in skipped stretches left out
    const skip = this.kind === "number" ? this.skip : null;
    const lo = Math.ceil(((skip ? skip.time(left) : left) + offset) / step);
    const hi = Math.floor(((skip ? skip.time(right) : right) + offset) / step);
    for (let k = lo; k <= hi && minor.length < 500 * this.stretch; k++) {
      const v = k * step;
      const t = v - offset;
      if (skip?.inside(t)) continue;
      minor.push({ x: skip ? skip.place(t) : t, label: label(roundTo(v, step)) });
    }
    return { minor, context: [], pinned: "" };
  }

  /** A number plot's tick without skipped stretches taken out (the value less the origin). */
  private plain(x: number): number {
    return this.kind === "number" && this.skip ? this.skip.time(x) : x;
  }

  // -- durations

  private durationStep(left: number, right: number, widthPx: number): number {
    const pxPerNs = widthPx / ((right - left) * this.perNs);
    const steps = [...FIXED_STEPS, DAY, 2 * DAY, 5 * DAY, 10 * DAY, 30 * DAY, 100 * DAY, 365 * DAY, 3650 * DAY];
    return steps.find((s) => s * pxPerNs >= MIN_SPACING.medium) ?? niceStep((right - left) * this.perNs * (MIN_SPACING.medium / widthPx), false);
  }

  /** Ticks as durations from the anchor (Axis.relative_to): "T0", "T+5 min", "T−30 s"; the
   * anchor's time pinned at the left. */
  private relativeTicks(left: number, right: number, widthPx: number, anchor: bigint): AxisTicks {
    const step = this.durationStep(left, right, widthPx);
    const stepB = BigInt(Math.round(step));
    const lo = this.nsOf(left) - anchor;
    const hi = this.nsOf(right) - anchor;
    let t = floorDiv(lo, stepB) * stepB;
    if (t < lo) t += stepB;
    const minor: Tick[] = [];
    for (; t <= hi && minor.length < 500 * this.stretch; t += stepB) minor.push({ x: this.axisTick(t + anchor), label: relativeLabel(Number(t), step) });
    return { minor, context: [], pinned: `T0 = ${this.formatFull(this.tickOf(anchor))}` };
  }

  private durationTicks(left: number, right: number, widthPx: number): AxisTicks {
    const step = this.durationStep(left, right, widthPx);
    const stepB = BigInt(Math.round(step));
    const lo = this.nsOf(left);
    const hi = this.nsOf(right);
    let t = floorDiv(lo, stepB) * stepB;
    if (t < lo) t += stepB;
    const minor: Tick[] = [];
    for (; t <= hi && minor.length < 500 * this.stretch; t += stepB) minor.push({ x: this.axisTick(t), label: this.clock ? clockLabel(Number(t), step) : formatDuration(Number(t), step) });
    return { minor, context: [], pinned: "" };
  }

  // -- datetimes

  private calendarTicks(left: number, right: number, widthPx: number): AxisTicks {
    const nsPerPx = ((right - left) * this.perNs) / widthPx;
    const lo = this.nsOf(left);
    const hi = this.nsOf(right);
    const fixed = FIXED_STEPS.find((s) => s / nsPerPx >= spacingFor(s));
    if (fixed !== undefined) {
      const unit: AxisUnit | null = fixed < SECOND ? null : fixed < MINUTE ? "second" : fixed < HOUR ? "minute" : "hour";
      const own = this.formatOf(unit);
      const minor = this.fixedTicks(lo, hi, fixed).map((t) => ({ x: this.axisTick(t), label: own ? this.strftime(t, own) : this.fixedLabel(t, fixed) }));
      const contextStep: CalendarStep | number = fixed < SECOND ? SECOND : { kind: "day", n: 1 };
      const boundaries = typeof contextStep === "number" ? this.fixedTicks(lo, hi, contextStep) : this.calendarSteps(lo, hi, contextStep);
      const contextLabel = (t: bigint) => (fixed < SECOND ? this.secondContext(t) : this.dayContext(t));
      return {
        minor,
        context: boundaries.map((t) => ({ x: this.contextTick(t), label: contextLabel(t) })),
        pinned: contextLabel(lo),
      };
    }
    const cal = CALENDAR_STEPS.find((c) => (APPROX_NS[c.kind] * c.n) / nsPerPx >= MIN_SPACING.short) ?? CALENDAR_STEPS[CALENDAR_STEPS.length - 1];
    const own = this.formatOf(cal.kind === "day" ? (cal.n >= 7 ? "week" : "day") : cal.kind);
    const minor = this.calendarSteps(lo, hi, cal).map((t) => ({ x: this.axisTick(t), label: own ? this.strftime(t, own) : this.calendarLabel(t, cal) }));
    let context: Tick[] = [];
    let pinned = "";
    if (cal.kind === "day") {
      context = this.calendarSteps(lo, hi, { kind: "month", n: 1 }).map((t) => ({ x: this.contextTick(t), label: this.monthContext(t) }));
      pinned = this.monthContext(lo);
    } else if (cal.kind === "month") {
      context = this.calendarSteps(lo, hi, { kind: "year", n: 1 }).map((t) => ({ x: this.contextTick(t), label: String(this.parts(t).y) }));
      pinned = String(this.parts(lo).y);
    }
    return { minor, context, pinned };
  }

  private parts(ns: bigint): Parts {
    return partsAt(Number(floorDiv(ns, 1_000_000n)), this.tz);
  }

  /** Fixed steps aligned in local time, as absolute ns. */
  private fixedTicks(lo: bigint, hi: bigint, step: number): bigint[] {
    const stepB = BigInt(Math.round(step));
    const offset = BigInt(offsetMs(Number(floorDiv(lo, 1_000_000n)), this.tz)) * 1_000_000n;
    let local = floorDiv(lo + offset, stepB) * stepB;
    const out: bigint[] = [];
    for (let guard = 0; guard < 1000 * this.stretch; guard++, local += stepB) {
      let t = local - offset;
      if (step >= HOUR) {
        // keep hour ticks on the local clock across a daylight-saving change
        const off = BigInt(offsetMs(Number(floorDiv(t, 1_000_000n)), this.tz)) * 1_000_000n;
        t = local - off;
      }
      if (t > hi) break;
      if (t >= lo) out.push(t);
    }
    return out;
  }

  /** Calendar steps (local midnights, month and year starts) in [lo, hi], as absolute ns. */
  private calendarSteps(lo: bigint, hi: bigint, step: CalendarStep): bigint[] {
    const p = this.parts(lo);
    const out: bigint[] = [];
    let y = p.y;
    let mo = p.mo;
    let d = p.d;
    if (step.kind === "year") {
      y = Math.floor(y / step.n) * step.n;
      mo = 1;
      d = 1;
    } else if (step.kind === "month") {
      mo = Math.floor((mo - 1) / step.n) * step.n + 1;
      d = 1;
    } else if (step.n === 7) {
      // weeks start on Monday, or Sunday (Axis.week_start)
      const weekday = new Date(utcOf(y, mo, d)).getUTCDay();
      d -= this.weekStart === "sunday" ? weekday : (weekday + 6) % 7;
    } else if (step.n > 1) {
      const dayNumber = Math.floor(utcOf(y, mo, d) / 86_400_000);
      d -= ((dayNumber % step.n) + step.n) % step.n;
    }
    for (let guard = 0; guard < 2000 * this.stretch; guard++) {
      const wall = new Date(utcOf(y, mo, d));
      const ms = localToUtc(wall.getUTCFullYear(), wall.getUTCMonth() + 1, wall.getUTCDate(), 0, 0, 0, this.tz);
      const t = BigInt(ms) * 1_000_000n;
      if (t > hi) break;
      if (t >= lo) out.push(t);
      if (step.kind === "year") y += step.n;
      else if (step.kind === "month") mo += step.n;
      else d += step.n;
    }
    return out;
  }

  /** Axis.format for ticks of this unit; null: the default label. */
  private formatOf(unit: AxisUnit | null): string | null {
    const f = this.format;
    if (!f || unit === null) return null;
    if (typeof f === "string") return f;
    return typeof f[unit] === "string" && f[unit] ? f[unit]! : null;
  }

  /** A time written by a strftime-like format (axis.py's twin): %Y %y %m %b %B %d %a %A
   * %H %I %p %M %S %f %j %%, %-m %-d %-H %-I without the leading zero, and %Ob %OB: a
   * month's name standing alone. Names are Axis.locale's. */
  strftime(t: bigint, format: string): string {
    const p = this.parts(t);
    const days = Math.floor(utcOf(p.y, p.mo, p.d) / 86_400_000);
    const weekday = new Date(utcOf(p.y, p.mo, p.d)).getUTCDay();
    const sub = Number(((t % 1_000_000_000n) + 1_000_000_000n) % 1_000_000_000n);
    const h12 = p.h % 12 || 12;
    const n = this.names;
    const codes: Record<string, string> = {
      Y: yearLabel(p.y), y: pad(((p.y % 100) + 100) % 100), m: pad(p.mo), "-m": String(p.mo),
      b: n.months[p.mo - 1], B: n.monthsLong[p.mo - 1], Ob: n.monthsAlone[p.mo - 1], OB: n.monthsAloneLong[p.mo - 1],
      d: pad(p.d), "-d": String(p.d), a: n.weekdays[weekday], A: n.weekdaysLong[weekday], H: pad(p.h), "-H": String(p.h),
      I: pad(h12), "-I": String(h12), p: n.amPm[p.h < 12 ? 0 : 1], M: pad(p.mi), S: pad(p.s),
      f: String(Math.floor(sub / 1000)).padStart(6, "0"),
      j: String(days - Math.floor(utcOf(p.y, 1, 1) / 86_400_000) + 1).padStart(3, "0"), "%": "%",
    };
    return format.replace(/%(O[bB]|-?[A-Za-z%])/g, (all, code: string) => codes[code] ?? all);
  }

  private fixedLabel(t: bigint, step: number): string {
    if (step < SECOND) return fractionLabel(t, step);
    const p = this.parts(t);
    if (step < MINUTE) return `${pad(p.h)}:${pad(p.mi)}:${pad(p.s)}`;
    return `${pad(p.h)}:${pad(p.mi)}`;
  }

  private calendarLabel(t: bigint, step: CalendarStep): string {
    const p = this.parts(t);
    if (step.kind === "year") return yearLabel(p.y);
    if (step.kind === "month") return p.mo === 1 && step.n < 12 ? yearLabel(p.y) : this.names.monthsAlone[p.mo - 1];
    if (step.n < 7) return String(p.d);
    return this.locale ? this.strftime(t, this.locale.month_day) : `${MONTHS[p.mo - 1]} ${p.d}`;
  }

  private secondContext(t: bigint): string {
    if (this.locale) return this.strftime(t, this.locale.second);
    const p = this.parts(t);
    return `${MONTHS[p.mo - 1]} ${p.d}, ${yearLabel(p.y)} ${pad(p.h)}:${pad(p.mi)}:${pad(p.s)}`;
  }

  private dayContext(t: bigint): string {
    if (this.locale) return this.strftime(t, this.locale.day);
    const p = this.parts(t);
    const weekday = WEEKDAYS[new Date(utcOf(p.y, p.mo, p.d)).getUTCDay()];
    return `${weekday} ${MONTHS[p.mo - 1]} ${p.d}, ${yearLabel(p.y)}`;
  }

  private monthContext(t: bigint): string {
    if (this.locale) return this.strftime(t, this.locale.month);
    const p = this.parts(t);
    return `${MONTHS_LONG[p.mo - 1]} ${yearLabel(p.y)}`;
  }

  /** A time with all the precision of the data's unit (a pinned card, measures). */
  formatFull(x: number): string {
    return this.formatNear(x, 0);
  }

  /** A time as precise as a view where one px is `px` ticks tells apart (tooltips): the
   * seconds' decimals in steps of three, never more than the data's unit has; with `px` 0,
   * all of them. Numbers, durations and places in the order are written in full. */
  formatNear(x: number, px: number): string {
    if (this.kind === "order") return `#${fmtNumber(Math.round(x) + 1)}`;
    if (this.kind === "number") return fmtNumber(this.origin + this.plain(x), 10);
    const ns = this.nsOf(x);
    const all = { s: 0, ms: 3, us: 6, ns: 9, "": 9 }[unitOf(this.perNs)] ?? 9;
    if (this.kind === "duration") return this.clock ? clockLabel(Number(ns), Math.max(1, 10 ** (9 - all))) : formatDuration(Number(ns), Math.max(1, 10 ** (9 - all)), true);
    const needed = px > 0 ? Math.max(0, Math.ceil(-Math.log10((px * this.perNs) / 1e9) / 3 - 1e-9) * 3) : all;
    const digits = Math.min(all, needed);
    const p = this.parts(ns);
    const sub = ((ns % 1_000_000_000n) + 1_000_000_000n) % 1_000_000_000n;
    // a time exactly at midnight is a date (data by day)
    if (p.h === 0 && p.mi === 0 && p.s === 0 && sub === 0n) return `${yearLabel(p.y)}-${pad(p.mo)}-${pad(p.d)}`;
    const frac = digits ? "." + groupDigits(String(Number(((ns % 1_000_000_000n) + 1_000_000_000n) % 1_000_000_000n)).padStart(9, "0").slice(0, digits)) : "";
    const zone = this.tz === "UTC" ? "UTC" : this.tz;
    return `${yearLabel(p.y)}-${pad(p.mo)}-${pad(p.d)} ${pad(p.h)}:${pad(p.mi)}:${pad(p.s)}${frac} ${zone}`;
  }

  /** The time at the time cursor, short enough for the axis: as precise as a px of the
   * view (`left`..`right` over `widthPx`) tells apart, and the date only when the view
   * spans more than one day ("08:34:55.712", "2026-10-12 08:34", "2026-10", "1066").
   * Numbers, durations and places in the order as the tooltip writes them. */
  formatCursor(x: number, left: number, right: number, widthPx: number): string {
    const px = (right - left) / Math.max(1, widthPx);
    if (this.anchor !== null) return relativeLabel(Number(this.nsOf(x) - this.anchor), px * this.perNs);
    if (this.clock) return clockLabel(Number(this.nsOf(x)), px * this.perNs);
    if (this.kind !== "datetime") return this.formatNear(x, px);
    const pxNs = px * this.perNs;
    const all = { s: 0, ms: 3, us: 6, ns: 9, "": 9 }[unitOf(this.perNs)] ?? 9;
    const digits = Math.min(all, Math.max(0, Math.ceil(-Math.log10(pxNs / 1e9) / 3 - 1e-9) * 3));
    const ns = this.nsOf(x);
    const p = this.parts(ns);
    const day = `${yearLabel(p.y)}-${pad(p.mo)}-${pad(p.d)}`;
    if (pxNs >= 365 * 86_400e9) return yearLabel(p.y);
    if (pxNs >= 28 * 86_400e9) return `${yearLabel(p.y)}-${pad(p.mo)}`;
    if (pxNs >= 86_400e9) return day;
    let time = `${pad(p.h)}:${pad(p.mi)}`;
    if (pxNs < 60e9) {
      time += `:${pad(p.s)}`;
      const sub = ((ns % 1_000_000_000n) + 1_000_000_000n) % 1_000_000_000n;
      if (pxNs < 1e9 && digits) time += "." + groupDigits(String(Number(sub)).padStart(9, "0").slice(0, digits));
    }
    const a = this.parts(this.nsOf(left));
    const b = this.parts(this.nsOf(right));
    const oneDay = a.y === b.y && a.mo === b.mo && a.d === b.d;
    return oneDay ? time : `${day} ${time}`;
  }

  /** A range of ticks in words, as precise as its span needs: "08:00 and 09:00 on Oct 12,
   * 2026", "Oct 3 and Oct 29, 2026", "1.2 s and 3.4 s" (the empty view's message). */
  formatRange(a: number, b: number): string {
    if (this.kind === "order") return `#${fmtNumber(Math.max(0, Math.ceil(a)) + 1)} and #${fmtNumber(Math.max(0, Math.floor(b)) + 1)}`;
    if (this.kind === "number") return `${fmtNumber(this.origin + this.plain(a), 4)} and ${fmtNumber(this.origin + this.plain(b), 4)}`;
    const span = (b - a) * this.perNs;
    if (this.clock) {
      // as precise as a datetime range's clock: seconds under 10 min, decimals under 10 s
      const span = (b - a) * this.perNs;
      const step = span < 10e6 ? 1e3 : span < 10e9 ? 1e6 : span < 600e9 ? 1e9 : 60e9;
      return `${clockLabel(Number(this.nsOf(a)), step)} and ${clockLabel(Number(this.nsOf(b)), step)}`;
    }
    if (this.kind === "duration") return `${formatDuration(Number(this.nsOf(a)), 0, false, 4)} and ${formatDuration(Number(this.nsOf(b)), 0, false, 4)}`;
    const na = this.nsOf(a);
    const nb = this.nsOf(b);
    const pa = this.parts(na);
    const pb = this.parts(nb);
    const day = (p: Parts, year = true) => `${MONTHS[p.mo - 1]} ${p.d}${year ? `, ${yearLabel(p.y)}` : ""}`;
    if (span >= 2 * 86_400e9) return pa.y === pb.y ? `${day(pa, false)} and ${day(pb)}` : `${day(pa)} and ${day(pb)}`;
    const clock = (ns: bigint, p: Parts) => {
      let t = `${pad(p.h)}:${pad(p.mi)}`;
      if (span < 600e9) t += `:${pad(p.s)}`;
      if (span < 10e9) t += "." + String(Number(((ns % 1_000_000_000n) + 1_000_000_000n) % 1_000_000_000n)).padStart(9, "0").slice(0, span < 10e6 ? 6 : 3);
      return t;
    };
    if (pa.y === pb.y && pa.mo === pb.mo && pa.d === pb.d) return `${clock(na, pa)} and ${clock(nb, pb)} on ${day(pa)}`;
    return `${day(pa)} ${clock(na, pa)} and ${day(pb)} ${clock(nb, pb)}`;
  }

  /** A span of ticks as a duration ("2.5 s", "3 min"); for numbers and ranks as a number. */
  formatSpan(dx: number): string {
    if (this.kind === "order") return `${fmtNumber(dx)} events`;
    if (this.kind === "number") return fmtNumber(dx, 3);
    return formatDuration(dx * this.perNs, 0, false, 2);
  }

  /** A measured span of ticks, to three significant digits (a measure's label). */
  formatMeasure(dx: number): string {
    if (this.kind === "order") return `${fmtNumber(dx)} events`;
    if (this.kind === "number") return fmtNumber(dx, 3);
    return formatDuration(dx * this.perNs, 0, false, 3);
  }

  /** A measured span of ticks with all the precision of the data's unit (its tooltip). */
  formatMeasureExact(dx: number): string {
    if (this.kind === "order") return `${fmtNumber(dx)} events`;
    if (this.kind === "number") return fmtNumber(dx, 10);
    return formatDuration(dx * this.perNs, 0, true);
  }

  /** A change in value over a span of ticks as a rate: per the largest unit of time the span
   * reaches ("+8.2 per h"), or per one on a plot of numbers (null: no span, or no times). */
  formatRate(change: number, dx: number): string | null {
    const rate = this.rate(change, dx);
    if (!rate) return null;
    const [v, per] = rate;
    return `${(v > 0 ? "+" : v < 0 ? "\u2212" : "") + fmtNumber(Math.abs(v), 4)} per ${per}`;
  }

  /** A change over a span of ticks per the largest unit of time the span reaches, and that
   * unit's name; per one on a plot of numbers (null: no span, or no times). */
  rate(change: number, dx: number): [number, string] | null {
    if (!dx || this.kind === "order") return null;
    if (this.kind === "number") return [change / dx, "1"];
    const ns = dx * this.perNs;
    const [unit, name] = DURATION_UNITS.find(([u]) => Math.abs(ns) >= u) ?? [1, "ns"];
    return [change / (ns / unit), name];
  }
}

function spacingFor(stepNs: number): number {
  if (stepNs < 1e6) return MIN_SPACING.long; // ".250 300" and finer
  if (stepNs < SECOND) return MIN_SPACING.medium;
  return MIN_SPACING.medium;
}

function unitOf(perNs: number): string {
  return perNs >= 1e9 ? "s" : perNs >= 1e6 ? "ms" : perNs >= 1e3 ? "us" : "ns";
}

/** The fraction of a second of an instant, with as many digits as the step needs: ".25",
 * ".250 300". */
function fractionLabel(t: bigint, step: number): string {
  const digits = Math.min(9, Math.max(1, Math.ceil(-Math.log10(step / SECOND) - 1e-9)));
  const grouped = Math.min(9, Math.ceil(digits / 3) * 3);
  const sub = Number(((t % 1_000_000_000n) + 1_000_000_000n) % 1_000_000_000n);
  return "." + groupDigits(String(sub).padStart(9, "0").slice(0, grouped));
}

/** A duration from the anchor (Axis.relative_to), as precise as `stepNs`: "T0", "T+5 min",
 * "T−1.5 h". */
/** A time of day (fold="day") as a clock writes it (axis.py's clock_label): "06:00",
 * "06:30:15", "06:30:15.250"; past midnight (a bar into the next day) "25:30". As precise as
 * `stepNs` tells apart. */
export function clockLabel(ns: number, stepNs: number): string {
  const n = Math.round(ns);
  const sign = n < 0 ? "−" : "";
  let rest = Math.abs(n);
  const h = Math.floor(rest / 3_600e9);
  rest -= h * 3_600e9;
  const mi = Math.floor(rest / 60e9);
  rest -= mi * 60e9;
  const s = Math.floor(rest / 1e9);
  const sub = rest - s * 1e9;
  let text = `${sign}${pad(h)}:${pad(mi)}`;
  if (stepNs < 60e9) text += `:${pad(s)}`;
  if (stepNs < 1e9) {
    const digits = Math.min(9, Math.max(3, Math.ceil(-Math.log10(Math.max(stepNs, 1) / 1e9) / 3 - 1e-9) * 3));
    text += "." + String(Math.round(sub)).padStart(9, "0").slice(0, digits);
  }
  return text;
}

export function relativeLabel(ns: number, stepNs: number): string {
  if (ns === 0) return "T0";
  return `T${ns < 0 ? "−" : "+"}${formatDuration(Math.abs(ns), stepNs)}`;
}

function groupDigits(s: string): string {
  return s.replace(/(\d{3})(?=\d)/g, "$1 ");
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function yearLabel(y: number): string {
  return y <= 0 ? `${1 - y} BC` : String(y);
}

function floorDiv(a: bigint, b: bigint): bigint {
  const q = a / b;
  return q * b > a ? q - 1n : q;
}

/** A 1-2-5 step at least `raw` (integers only when `integer`). */
export function niceStep(raw: number, integer: boolean): number {
  if (!(raw > 0) || !Number.isFinite(raw)) return 1;
  const exp = Math.floor(Math.log10(raw));
  const base = 10 ** exp;
  const m = raw / base;
  const step = (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * base;
  return integer ? Math.max(1, Math.round(step)) : step;
}

function roundTo(v: number, step: number): number {
  const decimals = Math.max(0, -Math.floor(Math.log10(step)));
  return Number(v.toFixed(Math.min(15, decimals)));
}

export function fmtNumber(v: number, precision = 6): string {
  if (!Number.isFinite(v)) return "–";
  if (Number.isInteger(v) && Math.abs(v) < 1e15) return v.toLocaleString("en-US").replace(/,/g, " ");
  const a = Math.abs(v);
  if (a !== 0 && (a < 1e-4 || a >= 1e15)) return v.toExponential(Math.max(0, precision - 1)).replace(/\.?0+e/, "e");
  return String(Number(v.toPrecision(precision)));
}

const DURATION_UNITS: [number, string][] = [
  [DAY, "d"], [HOUR, "h"], [MINUTE, "min"], [SECOND, "s"], [1e6, "ms"], [1e3, "µs"], [1, "ns"],
];

/**
 * A duration in ns as text. With `stepNs` > 0, enough decimals to tell steps apart; with
 * `exact`, the full value; else `sig` significant digits.
 */
export function formatDuration(ns: number, stepNs: number, exact = false, sig = 3): string {
  const sign = ns < 0 ? "−" : "";
  const a = Math.abs(ns);
  if (a === 0) return "0";
  const [per, name] = DURATION_UNITS.find(([u]) => a >= u) ?? DURATION_UNITS[DURATION_UNITS.length - 1];
  const value = a / per;
  let text: string;
  if (exact) text = String(Number(value.toPrecision(15)));
  else if (stepNs > 0) {
    const decimals = Math.max(0, Math.min(9, Math.ceil(-Math.log10(stepNs / per) - 1e-9)));
    text = value.toFixed(decimals);
  } else text = String(Number(value.toPrecision(sig)));
  return `${sign}${text} ${name}`;
}
