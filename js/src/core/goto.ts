// A typed range (a click on the axis' date, or the key g): "14:00 to 14:30", "last 2 h",
// "Oct 12", "2026-10", "T+5min to T+10min", "all". Read here, in the browser, so it works in
// saved pages without Python.

import { localToUtc, partsAt, type TimeAxis } from "./time";
import type { TimelineView } from "./view";

/** What a typed text asks for: a range of ticks, a time to center on, the whole timeline, or
 * why it was not understood. */
export type GotoAnswer = { range: [number, number] } | { at: number } | { all: true } | { error: string };

export interface GotoContext {
  axis: TimeAxis;
  /** A plot of numbers: the number at tick 0. */
  origin: number;
  /** The tick at the view's middle: its day and year complete a time or date without them. */
  reference: number;
  /** The data's first and last tick ("last 2 h" counts back from the end). */
  extent: [number, number];
}

/** What to type, by the data's kind (the box's placeholder and its error). */
export function gotoHint(kind: string, relative = false): string {
  if (kind === "duration") return "5min to 10min · last 30s · all";
  if (kind === "number") return "100 to 250 · last 50 · all";
  if (relative) return "T+5min to T+10min · 14:00 to 14:30 · last 2 h";
  return "14:00 to 14:30 · last 2 h · Oct 12 · all";
}

const UNITS: [RegExp, number][] = [
  [/^(ns|nanoseconds?)$/, 1],
  [/^(us|µs|microseconds?)$/, 1e3],
  [/^(ms|milliseconds?)$/, 1e6],
  [/^(s|secs?|seconds?)$/, 1e9],
  [/^(min|mins|minutes?)$/, 60e9],
  [/^(h|hrs?|hours?)$/, 3_600e9],
  [/^(d|days?)$/, 86_400e9],
  [/^(w|wks?|weeks?)$/, 604_800e9],
];

/** A duration in ns: "2 h", "90s", "1.5 hours", "1 h 30 min", "hour" (one); else null. */
export function durationNs(text: string): number | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  const parts = t.match(/(\d*\.?\d+)?\s*([a-zµ]+)/g);
  if (!parts || parts.join("").replace(/\s/g, "") !== t.replace(/\s/g, "")) return null;
  let ns = 0;
  for (const part of parts) {
    const m = part.match(/^(\d*\.?\d+)?\s*([a-zµ]+)$/);
    if (!m) return null;
    const unit = UNITS.find(([re]) => re.test(m[2]));
    if (!unit) return null;
    if (m[1] === undefined && parts.length > 1) return null; // "hour" alone only
    ns += (m[1] === undefined ? 1 : Number(m[1])) * unit[1];
  }
  return ns;
}

/** A plain number ("250", "-1.5e3"); else null. */
function numberOf(text: string): number | null {
  const t = text.trim();
  return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t) ? Number(t) : null;
}

/** A point typed: when it starts, when it ends (a day, a month: its end; a time: itself),
 * and whether it had a date. */
interface Point {
  start: number;
  end: number;
  dated: boolean;
  timed: boolean;
}

/** Read what was typed. */
export function parseGoto(text: string, ctx: GotoContext): GotoAnswer {
  const t = text.trim().replace(/\s+/g, " ");
  const hint = gotoHint(ctx.axis.kind, ctx.axis.anchor !== null);
  const nope = { error: `Not understood: try ${hint}` };
  if (!t) return nope;
  if (/^(all|everything|whole)$/i.test(t)) return { all: true };
  const [lo, hi] = ctx.extent;
  // last / first a span
  const edge = t.match(/^(last|first)\s+(.+)$/i);
  if (edge) {
    const span = spanTicks(edge[2], ctx);
    if (span === null || !(span > 0)) return nope;
    return edge[1].toLowerCase() === "last" ? { range: [hi - span, hi] } : { range: [lo, lo + span] };
  }
  // a range: "A to B", "A – B", "A - B" (spaces around the hyphen), "A .. B"
  const sides = t.split(/\s+(?:to|until|till|-)\s+|\s*(?:–|—|\.\.)\s*/i);
  if (sides.length === 2 && sides[0] && sides[1]) {
    const a = point(sides[0], ctx, null);
    if (!a) return nope;
    const b = point(sides[1], ctx, a);
    if (!b) return nope;
    let end = b.timed ? b.start : b.end;
    // "23:00 to 01:00": past midnight
    if (end <= a.start && b.timed && !b.dated && ctx.axis.kind === "datetime") end += dayTicks(ctx);
    if (!(end > a.start)) return { error: "The end is not after the start" };
    return { range: [a.start, end] };
  }
  if (sides.length > 2) return nope;
  const p = point(t, ctx, null);
  if (!p) return nope;
  // a day, a month, a year: all of it; a time: go there, as zoomed as the view is
  if (p.end > p.start) return { range: [p.start, p.end] };
  return { at: p.start };
}

/** A span in ticks: a duration on a plot of times, a number on a plot of numbers. */
function spanTicks(text: string, ctx: GotoContext): number | null {
  if (ctx.axis.kind === "number") return numberOf(text);
  const ns = durationNs(text);
  return ns === null ? null : ns / ctx.axis.perNs;
}

function dayTicks(ctx: GotoContext): number {
  return 86_400e9 / ctx.axis.perNs;
}

/** One side: a time, a date, a duration or a number, as the data's kind is. `after`: the
 * other side, typed first, whose date a time without one takes. */
function point(text: string, ctx: GotoContext, after: Point | null): Point | null {
  const axis = ctx.axis;
  const t = text.trim();
  // T+5min, T-30s: from Axis(relative_to=)
  const rel = t.match(/^t\s*([+-−])\s*(.+)$/i) ?? (/^t$/i.test(t) ? [t, "+", "0s"] : null);
  if (rel && axis.anchor !== null) {
    const ns = rel[2].trim() === "0" ? 0 : durationNs(rel[2]);
    if (ns === null) return null;
    const at = axis.tickOf(axis.anchor + BigInt(Math.round(rel[1] === "+" ? ns : -ns)));
    return { start: at, end: at, dated: true, timed: true };
  }
  if (axis.kind === "number") {
    const v = numberOf(t);
    return v === null ? null : { start: v - ctx.origin, end: v - ctx.origin, dated: true, timed: true };
  }
  if (axis.kind === "duration") {
    const ns = t === "0" ? 0 : durationNs(t.replace(/^\+/, ""));
    if (ns === null) return null;
    const at = axis.tickOf(BigInt(Math.round(ns)));
    return { start: at, end: at, dated: true, timed: true };
  }
  if (axis.kind !== "datetime") return null;
  return datePoint(t, ctx, after);
}

/** A date and time in the axis' zone: "2026-10-12 14:00", "Oct 12", "12 October 2026",
 * "Mon Oct 12, 2026", "14:00", "2:30 pm", "2026-10", "2026". */
function datePoint(text: string, ctx: GotoContext, after: Point | null): Point | null {
  const axis = ctx.axis;
  const names = axis.calendarNames();
  let t = ` ${text.toLowerCase().replace(/,/g, " ")} `;
  // ISO: the T between date and time is a space
  t = t.replace(/(\d{4}-\d{1,2}-\d{1,2})t(\d)/, "$1 $2");
  // the time of day
  let time: [number, number, number, number] | null = null;
  const am = names.amPm.map((s) => s.toLowerCase().replace(/\./g, ""));
  const ampm = `(am|pm|a\\.m\\.|p\\.m\\.${am.map((s) => `|${escape(s)}`).join("")})`;
  const clock = new RegExp(`\\s(\\d{1,2}):(\\d{2})(?::(\\d{2})(?:\\.(\\d{1,3}))?)?\\s*${ampm}?(?=\\s)`);
  const bare = new RegExp(`\\s(\\d{1,2})\\s*${ampm}(?=\\s)`);
  let m = t.match(clock);
  if (m) {
    time = [Number(m[1]), Number(m[2]), Number(m[3] ?? 0), Number((m[4] ?? "0").padEnd(3, "0"))];
    time[0] = hour12(time[0], m[5], am);
    t = t.replace(m[0], " ");
  } else if ((m = t.match(bare))) {
    time = [hour12(Number(m[1]), m[2], am), 0, 0, 0];
    t = t.replace(m[0], " ");
  }
  if (time && (time[0] > 23 || time[1] > 59 || time[2] > 59)) return null;
  // the date
  const ref = partsAt(Number(axis.nsOf(ctx.reference) / 1_000_000n), axis.tz);
  let y: number | null = null;
  let mo: number | null = null;
  let d: number | null = null;
  const weekdays = new Set(names.weekdays.map((w) => w.toLowerCase().replace(/\.$/, "")));
  for (const word of t.trim().split(" ").filter(Boolean)) {
    const w = word.replace(/\.$/, "");
    let iso: RegExpMatchArray | null;
    if ((iso = w.match(/^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/))) {
      y = Number(iso[1]);
      mo = Number(iso[2]);
      d = iso[3] !== undefined ? Number(iso[3]) : null;
    } else if (/^\d{4}$/.test(w) && y === null) y = Number(w);
    else if (/^\d{1,2}$/.test(w) && d === null) d = Number(w);
    else if (/^\d{1,2}(st|nd|rd|th)$/.test(w) && d === null) d = parseInt(w, 10);
    else if (weekdays.has(w)) continue;
    else {
      const k = monthOf(w, names.months);
      if (k === null || mo !== null) return null;
      mo = k;
    }
  }
  if (d !== null && mo === null) return null; // "12", "12 2026": which month?
  if (mo !== null && (mo < 1 || mo > 12)) return null;
  if (d !== null && (d < 1 || d > 31)) return null;
  const dated = y !== null || mo !== null;
  if (!dated && !time) return null;
  // a time without a date: the other side's day, else the view's
  let base = ref;
  if (!dated && after) base = partsAt(Number(axis.nsOf(after.start) / 1_000_000n), axis.tz);
  const yy = y ?? base.y;
  const mm = mo ?? (dated ? 1 : base.mo);
  const dd = d ?? (dated ? 1 : base.d);
  const tick = (ms: number) => axis.tickOf(BigInt(Math.round(ms)) * 1_000_000n);
  if (time) {
    const ms = localToUtc(yy, mm, dd, time[0], time[1], time[2], axis.tz) + time[3];
    return { start: tick(ms), end: tick(ms), dated, timed: true };
  }
  // a whole year, month or day
  const start = localToUtc(yy, mm, dd, 0, 0, 0, axis.tz);
  const end = d !== null ? localToUtc(yy, mm, dd + 1, 0, 0, 0, axis.tz) : mo !== null ? localToUtc(yy, mm + 1, 1, 0, 0, 0, axis.tz) : localToUtc(yy + 1, 1, 1, 0, 0, 0, axis.tz);
  return { start: tick(start), end: tick(end), dated, timed: false };
}

/** A 12-hour clock's hour as 0–23. */
function hour12(h: number, mark: string | undefined, am: string[]): number {
  if (!mark) return h;
  const m = mark.replace(/\./g, "");
  const pm = m === "pm" || (am[1] !== undefined && m === am[1]);
  if (h < 1 || h > 12) return 99; // refused by the caller
  return (h % 12) + (pm ? 12 : 0);
}

/** A month by name: a prefix of three letters or more of any of its names. */
function monthOf(word: string, months: string[][]): number | null {
  if (word.length < 3) return null;
  for (let i = 0; i < 12; i++) {
    for (const name of months[i]) {
      const n = name.toLowerCase().replace(/\.$/, "");
      if (n === word || (n.startsWith(word) && word.length >= 3)) return i + 1;
    }
  }
  return null;
}

function escape(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// ---------------------------------------------------------------------- the box

/** Open the box to type a range in, over the axis' date row (the key g, or a click on it).
 * Enter shows what was typed; text it cannot read stays, with what it can read under it;
 * Escape or a click elsewhere closes it. */
export function openGoto(view: TimelineView): void {
  if (!view.spec || !view.axis) return;
  view.stage.querySelector(".atl-goto")?.remove();
  const plot = view.plot();
  const band = view.axisBands(plot)[0];
  const box = document.createElement("div");
  box.className = "atl-goto";
  const input = document.createElement("input");
  input.type = "text";
  input.className = "atl-note-input atl-goto-input";
  const hint = gotoHint(view.spec.time.kind, view.axis.anchor !== null);
  input.placeholder = hint;
  input.setAttribute("aria-label", `Go to a range: ${hint}`);
  const error = document.createElement("div");
  error.className = "atl-goto-error";
  error.setAttribute("role", "status");
  error.hidden = true;
  box.append(input, error);

  let finished = false;
  const close = () => {
    if (finished) return;
    finished = true;
    box.remove();
    view.root.focus({ preventScroll: true });
  };
  for (const type of ["pointerdown", "wheel", "dblclick", "click"]) box.addEventListener(type, (e) => e.stopPropagation());
  input.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "Enter") {
      e.preventDefault();
      const answer = parseGoto(input.value, gotoContext(view));
      if ("error" in answer) {
        input.setAttribute("aria-invalid", "true");
        error.textContent = answer.error;
        error.hidden = false;
        return;
      }
      close();
      applyGoto(view, answer);
    }
  });
  input.addEventListener("input", () => {
    input.removeAttribute("aria-invalid");
    error.hidden = true;
  });
  input.addEventListener("blur", () => setTimeout(() => !box.contains(document.activeElement) && close(), 0));
  view.stage.append(box);
  const y = band ? (band.below ? band.y + band.h / 2 : band.y + 2) : plot.y;
  view.placeInStage(box, plot.x + 2, y, y);
  box.style.overflowY = "visible";
  input.focus();
}

/** What the typed text is read against: the axis, the view's middle and the data. */
export function gotoContext(view: TimelineView): GotoContext {
  const t = view.spec!.time;
  // on the Order scale, the view's middle as a time (the event there)
  let mid = view.camera.left + view.camera.span / 2;
  if (view.xscale === "order" && view.seq?.count) mid = view.seq.time(Math.max(0, Math.min(view.seq.count - 1, Math.round(mid))));
  return { axis: view.axis!, origin: t.origin ?? 0, reference: mid, extent: [t.extent[0], t.extent[1]] };
}

/** Show what was typed: a range (on the Order scale, the events in it), a time at the
 * middle of the view as it is zoomed, or the whole timeline. Back undoes it. */
export function applyGoto(view: TimelineView, answer: GotoAnswer): void {
  if ("error" in answer) return;
  if ("all" in answer) return view.resetView();
  if ("range" in answer) return view.zoomTo(answer.range);
  let at = answer.at;
  if (view.xscale === "order" && view.seq) at = view.seq.lower(at) - 0.5;
  const half = view.camera.span / 2;
  view.pushHistory();
  view.glide(() => view.camera.fit(at - half, at + half, 0));
}
