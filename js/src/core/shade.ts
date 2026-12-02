// shade=: stretches of time tinted behind the marks (weekends, hours of every day, ranges).
// Python sends the rules (spec.time.shade); the repeating stretches in view are worked out
// here, in the plot's time zone, as shade.py does for pictures.

import { localToUtc, partsAt, utcOf, type TimeAxis } from "./time";
import type { ShadeSpec } from "./types";

/** Repeating stretches are drawn while each is at least this wide (shade.py). */
export const MIN_STRIPE_PX = 4;
const DAY_MS = 86_400_000;

/** The tint: the theme's muted color at this opacity, once over all stretches. */
export const SHADE_ALPHA = 0.1;

function msOf(axis: TimeAxis, x: number): number {
  return Number(axis.nsOf(x)) / 1e6;
}

function tickOf(axis: TimeAxis, ms: number): number {
  return axis.tickOf(BigInt(Math.round(ms)) * 1_000_000n);
}

/** The instant (ms) of a local day's minute (past 1440: the days after). */
function at(y: number, mo: number, d: number, minutes: number, tz: string): number {
  const days = Math.floor(minutes / 1440);
  const rest = minutes - days * 1440;
  return localToUtc(y, mo, d + days, Math.floor(rest / 60), rest % 60, 0, tz);
}

/** Ranges sorted and joined where they touch or overlap. */
export function merged(ranges: [number, number][]): [number, number][] {
  const sorted = ranges.map(([a, b]): [number, number] => [Math.min(a, b), Math.max(a, b)]).sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const out: [number, number][] = [];
  for (const [a, b] of sorted) {
    const last = out[out.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

/** The weekends and hours between left and right (ticks) wide enough to draw. */
export function repeating(shade: ShadeSpec, axis: TimeAxis, left: number, right: number, pxPerTick: number): [number, number][] {
  if (axis.kind !== "datetime" || !(right > left)) return [];
  const pxPerMs = (pxPerTick * 1e6) / axis.perNs;
  const wide = MIN_STRIPE_PX / pxPerMs; // the narrowest stretch drawn, in ms
  const weekends = !!shade.weekends && 2 * DAY_MS >= wide;
  const daily = (shade.hours ?? []).filter(([a, b]) => ((((b - a) % 1440) + 1440) % 1440) * 60_000 >= wide);
  if (!weekends && !daily.length) return [];
  const lo = msOf(axis, left);
  const hi = msOf(axis, right);
  const tz = axis.tz;
  const p = partsAt(lo - DAY_MS, tz);
  const out: [number, number][] = [];
  for (let k = 0; ; k++) {
    const start = at(p.y, p.mo, p.d + k, 0, tz);
    if (start > hi) break;
    if (weekends) {
      const weekday = (((Math.floor(utcOf(p.y, p.mo, p.d + k) / DAY_MS) + 4) % 7) + 7) % 7; // 0: Sunday
      if (weekday === 0 || weekday === 6) out.push([start, at(p.y, p.mo, p.d + k + 1, 0, tz)]);
    }
    for (const [a, b] of daily) out.push([at(p.y, p.mo, p.d + k, a, tz), at(p.y, p.mo, p.d + k, b > a ? b : b + 1440, tz)]);
  }
  return out.filter(([a, b]) => b > lo && a < hi).map(([a, b]): [number, number] => [tickOf(axis, a), tickOf(axis, b)]);
}

/** The ranges that reach into left..right (ranges sorted and merged). */
function rangesIn(ranges: [number, number][], left: number, right: number): [number, number][] {
  let lo = 0;
  let hi = ranges.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (ranges[mid][1] < left) lo = mid + 1;
    else hi = mid;
  }
  const out: [number, number][] = [];
  for (let i = lo; i < ranges.length && ranges[i][0] < right; i++) out.push(ranges[i]);
  return out;
}

interface Kept {
  shade: ShadeSpec;
  axis: TimeAxis;
  lo: number;
  hi: number;
  pxPerTick: number;
  out: [number, number][];
}

let kept: Kept | null = null;

/** What is shaded between left and right (ticks): the repeating stretches wide enough to
 * draw and the ranges, merged. The repeating ones are kept for a view's width either side,
 * so panning works them out again only now and then. */
export function stretches(shade: ShadeSpec | null | undefined, axis: TimeAxis, left: number, right: number, pxPerTick: number): [number, number][] {
  if (!shade) return [];
  const k = kept;
  let rep: [number, number][];
  if (k && k.shade === shade && k.axis === axis && k.pxPerTick === pxPerTick && left >= k.lo && right <= k.hi) {
    rep = k.out;
  } else {
    const w = right - left;
    rep = repeating(shade, axis, left - w, right + w, pxPerTick);
    kept = { shade, axis, lo: left - w, hi: right + w, pxPerTick, out: rep };
  }
  return merged([...rep.filter(([a, b]) => b > left && a < right), ...rangesIn(shade.ranges ?? [], left, right)]);
}
