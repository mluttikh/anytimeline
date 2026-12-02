// The overview strip (Timeline.overview): under the lanes, the density of all marks over the
// whole time range, with a window that is the view. Drag the window to pan, an edge of it to
// zoom, elsewhere to draw a new one; a click centers the view there, a double-click shows
// everything. Selected marks show as ticks on it, so a selection out of view is not lost.
// Zoomed in far, the window is drawn wider than the view is: its middle still moves it, grips
// beside it move its edges, and an edge zooms by steps (not by the strip's px, each then more
// than the view).

import { binHidden, hiddenAt } from "./hiding";
import type { TimelineView } from "./view";

/** The setting as sent: true, false or "auto" (anything else: "auto"). */
export function overviewSetting(value: unknown): boolean | "auto" {
  return value === true || value === false ? value : "auto";
}

/** Where the strip is: a band under the lanes (and a measure band under them), CSS px. */
export interface Strip {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The strip's height for a text size (px), and the room above it. */
export function stripHeight(fs: number): number {
  return Math.round(fs * 2.4);
}
export const STRIP_GAP = 6;

/** An edge of the window is this near (px; a finger: EDGE_TOUCH_PX): a drag there moves
 * that edge. Inside the window, an edge takes at most a quarter of it: its middle moves it. */
const EDGE_PX = 6;
const EDGE_TOUCH_PX = 12;
/** The window is never drawn narrower than this (px), so it can be found and dragged. */
export const MIN_WINDOW_PX = 16;
/** The window is this wide (px) at least for grips inside its edges; narrower, they go
 * outside them. */
const GRIPS_INSIDE_PX = 24;
/** On the Order scale: the long gaps drawn as notches, at most. */
const GAP_NOTCHES = 40;
/** Ticks of selected marks drawn at most. */
const MAX_TICKS = 4000;

/** The whole range the strip shows (the axis's units): what Home shows. */
export function fullRange(view: TimelineView): [number, number] {
  const [a, b] = view.camera.limits;
  const pad = (b - a) * 0.03 || 0.5;
  return [a - pad, b + pad];
}

/** Whether the view leaves part of the data out (the strip then helps). */
export function zoomedIn(view: TimelineView): boolean {
  const [a, b] = view.camera.limits;
  const tol = (b - a) * 2e-3;
  return view.camera.left > a + tol || view.camera.right < b - tol;
}

/** Whether the strip shows: always (true), never (false), or ("auto") when zoomed in or in
 * full screen. */
export function wanted(view: TimelineView): boolean {
  const on = view.overview;
  if (!view.spec || on === false) return false;
  if (on === true) return true;
  return view.isFullscreen() || zoomedIn(view);
}

/** The strip's place, or null when it does not show. */
export function stripRect(view: TimelineView): Strip | null {
  if (!view.overviewH) return null;
  const plot = view.plot();
  return { x: plot.x, y: plot.y + plot.h + view.measureBands.foot + view.axisBottomH + STRIP_GAP, w: plot.w, h: view.overviewH - STRIP_GAP };
}

const toStrip = (s: Strip, range: [number, number], x: number) => s.x + ((x - range[0]) / (range[1] - range[0])) * s.w;
const fromStrip = (s: Strip, range: [number, number], px: number) => range[0] + ((px - s.x) / s.w) * (range[1] - range[0]);

/** The window on the strip (px): the view, at least MIN_WINDOW_PX wide. */
function windowPx(view: TimelineView, s: Strip, range: [number, number]): [number, number] {
  let a = Math.max(s.x, toStrip(s, range, view.camera.left));
  let b = Math.min(s.x + s.w, toStrip(s, range, view.camera.right));
  if (b - a < MIN_WINDOW_PX) {
    const mid = Math.max(s.x, Math.min(s.x + s.w, (a + b) / 2));
    a = mid - MIN_WINDOW_PX / 2;
    b = mid + MIN_WINDOW_PX / 2;
  }
  return [a, b];
}

/** The marks per column of the strip (`columns` over `range`): events where they are, bars
 * over the columns they cover; not those hidden. A layer sent as levels counts its coarsest
 * bins. */
export function density(view: TimelineView, range: [number, number], columns: number): Float32Array {
  const out = new Float32Array(columns + 1);
  const span = range[1] - range[0] || 1;
  const col = (x: number) => Math.floor(((x - range[0]) / span) * columns);
  const add = (x: number, n: number) => {
    const c = col(x);
    if (c >= 0 && c < columns) out[c] += n;
  };
  const order = view.xscale === "order";
  for (const l of view.layers) {
    if (l.detail) {
      const bins = l.detail.coarsest(view.xscale);
      if (!bins) continue;
      for (let i = 0; i < bins.count; i++) if (!binHidden(bins.hide, bins.cats, i, bins.vlo, bins.vhi)) add((bins.lo[i] + bins.hi[i]) / 2, bins.n[i]);
      continue;
    }
    const x = order ? l.data.rank : l.data.time;
    const { hide, codes, numbers } = l.data;
    for (let i = 0; i < x.length; i++) if (!hiddenAt(hide, codes, i, numbers)) add(x[i], 1);
  }
  // bars: +1 from the column a bar starts in to the one it ends in (a running sum)
  const cover = new Float32Array(columns + 1);
  for (const b of view.bars) {
    const [lo, hi] = b.ends(order);
    const { hide, codes, numbers } = b.data;
    for (let i = 0; i < lo.length; i++) {
      if (hiddenAt(hide, codes, i, numbers)) continue;
      const c0 = Math.max(0, Math.min(columns, col(lo[i])));
      const c1 = Math.max(0, Math.min(columns, col(Number.isFinite(hi[i]) ? hi[i] : lo[i]) + 1));
      if (c1 <= 0 || c0 >= columns) continue;
      cover[c0] += 1;
      cover[c1] -= 1;
    }
  }
  let run = 0;
  for (let c = 0; c < columns; c++) {
    run += cover[c];
    out[c] += run;
  }
  return out.subarray(0, columns);
}

/** The positions (the axis's units) of the selected marks, at most MAX_TICKS. */
function selectedAt(view: TimelineView): number[] {
  const out: number[] = [];
  const order = view.xscale === "order";
  for (const l of view.layers) {
    const name = l.data.spec.name;
    if (l.detail) {
      const at = view.marked[name]; // (time, order, lane) per selected event
      if (at) for (let k = 0; k + 2 < at.length && out.length < MAX_TICKS; k += 3) out.push(order ? at[k + 1] : at[k]);
      continue;
    }
    const picked = view.marks[name];
    if (!picked?.length || l.index) continue;
    const x = order ? l.data.rank : l.data.time;
    for (const i of picked) if (i < x.length && out.length < MAX_TICKS) out.push(x[i]);
  }
  for (const b of view.bars) {
    const picked = view.marks[b.data.spec.name];
    if (!picked?.length || b.data.index) continue;
    const [lo] = b.ends(order);
    for (const i of picked) if (i < lo.length && out.length < MAX_TICKS) out.push(lo[i]);
  }
  return out;
}

/** The density is made again when what it counts changes: the marks, the scale, what is
 * hidden, the strip's width. */
let cache: { key: string; view: WeakRef<TimelineView>; values: Float32Array; most: number } | null = null;

function densityFor(view: TimelineView, range: [number, number], columns: number): { values: Float32Array; most: number } {
  const hides = view.layers.map((l) => `${l.data.hide.version}:${l.detail?.coarsest(view.xscale) ? 1 : 0}`).join(",") + "|" + view.bars.map((b) => `${b.data.hide.version}:${b.data.count}`).join(",");
  const key = `${view.specVersion}|${view.xscale}|${range[0]}|${range[1]}|${columns}|${hides}|${view.layers.map((l) => l.data.count).join(",")}`;
  if (cache && cache.key === key && cache.view.deref() === view) return cache;
  const values = density(view, range, columns);
  let most = 0;
  for (const v of values) most = Math.max(most, v);
  cache = { key, view: new WeakRef(view), values, most };
  return cache;
}

/** Draw the strip: the density (a filled curve, square root of the counts so a burst does
 * not flatten the rest), the selection's ticks, and the window. */
export function drawStrip(view: TimelineView, ctx: CanvasRenderingContext2D): void {
  const s = stripRect(view);
  if (!s) return;
  const t = view.theme;
  const range = fullRange(view);
  ctx.save();
  ctx.fillStyle = t.band;
  ctx.fillRect(s.x, s.y, s.w, s.h);
  ctx.strokeStyle = t.grid;
  ctx.lineWidth = 1;
  ctx.strokeRect(s.x + 0.5, s.y + 0.5, s.w - 1, s.h - 1);
  const columns = Math.max(1, Math.floor(s.w / 2));
  const seq = view.seq;
  /** A cut across the strip at each gap (the longest GAP_NOTCHES). */
  const notches = (gaps: { at: number; span: number }[]) => {
    for (const g of [...gaps].sort((p, q) => q.span - p.span).slice(0, GAP_NOTCHES)) {
      const x = Math.round(toStrip(s, range, g.at));
      if (x < s.x || x > s.x + s.w) continue;
      ctx.fillStyle = t.band;
      ctx.fillRect(x - 1.5, s.y + 1, 3, s.h - 2);
      ctx.fillStyle = t.muted;
      ctx.fillRect(x - 0.5, s.y + s.h * 0.3, 1, s.h * 0.7 - 1);
    }
  };
  if (view.xscale === "order" && seq?.count) {
    // the Order scale: each place holds one event, so the strip is an even band, cut where
    // the time between two places is long (the axis's gaps; the longest GAP_NOTCHES)
    const a = Math.max(s.x, toStrip(s, range, -0.5));
    const b = Math.min(s.x + s.w, toStrip(s, range, seq.count - 0.5));
    const h = Math.round(s.h * 0.4);
    ctx.fillStyle = t.muted;
    ctx.globalAlpha = 0.35;
    ctx.fillRect(a, s.y + s.h - 1 - h, b - a, h);
    ctx.globalAlpha = 1;
    notches(view.gaps);
  }
  const { values, most } = view.xscale === "order" && seq?.count ? { values: new Float32Array(0), most: 0 } : densityFor(view, range, columns);
  if (most > 0) {
    const top = s.y + 3;
    const base = s.y + s.h - 1;
    ctx.beginPath();
    ctx.moveTo(s.x, base);
    for (let c = 0; c < columns; c++) {
      const y = base - (Math.sqrt(values[c]) / Math.sqrt(most)) * (base - top);
      ctx.lineTo(s.x + (c / columns) * s.w, y);
      ctx.lineTo(s.x + ((c + 1) / columns) * s.w, y);
    }
    ctx.lineTo(s.x + s.w, base);
    ctx.closePath();
    ctx.fillStyle = t.muted;
    ctx.globalAlpha = 0.35;
    ctx.fill();
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = t.muted;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  // the Time scale with skip=: a cut where time was taken out, as on the Order scale
  if (view.xscale === "time" && view.breaks.length) notches(view.breaks);
  // the selection: a tick per selected mark, along the top
  const picked = selectedAt(view);
  if (picked.length) {
    ctx.fillStyle = t.select;
    for (const x of picked) {
      const px = toStrip(s, range, x);
      if (px >= s.x && px <= s.x + s.w) ctx.fillRect(Math.round(px) - 0.5, s.y + 1, 1.5, Math.max(4, s.h * 0.35));
    }
  }
  // the window: the rest faded, the view framed
  const [a, b] = windowPx(view, s, range);
  ctx.fillStyle = t.bg;
  ctx.globalAlpha = 0.55;
  if (a > s.x) ctx.fillRect(s.x, s.y, a - s.x, s.h);
  if (b < s.x + s.w) ctx.fillRect(b, s.y, s.x + s.w - b, s.h);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = t.text;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(a + 0.75, s.y + 0.75, Math.max(1, b - a - 1.5), s.h - 1.5, 2);
  ctx.stroke();
  // grips on its edges: inside them, or outside a narrow window (where its edges are taken)
  ctx.fillStyle = t.text;
  const inside = b - a >= GRIPS_INSIDE_PX;
  for (const x of inside ? [a + 3, b - 3] : [a - 3.5, b + 3.5]) ctx.fillRect(Math.round(x) - 1, s.y + s.h / 2 - 4, 2, 8);
  ctx.restore();
}

/** What a press at `p` takes on the strip: the window, one of its edges, or the strip (a new
 * window); null: not on the strip. */
export type StripPart = "window" | "left" | "right" | "strip";

export function partAt(view: TimelineView, p: { x: number; y: number }, touch = false): StripPart | null {
  const s = stripRect(view);
  const reach = touch ? EDGE_TOUCH_PX : EDGE_PX;
  if (!s || p.y < s.y - 2 || p.y > s.y + s.h + 2 || p.x < s.x - reach || p.x > s.x + s.w + reach) return null;
  const [a, b] = windowPx(view, s, fullRange(view));
  const inner = Math.min(reach, (b - a) / 4);
  if (p.x >= a - reach && p.x <= a + inner) return "left";
  if (p.x >= b - inner && p.x <= b + reach) return "right";
  if (p.x > a && p.x < b) return "window";
  return "strip";
}

/** A drag on the strip, from where it started (`x0`, the view then: `from`). */
export interface StripDrag {
  part: StripPart;
  x0: number;
  from: [number, number];
}

export function startDrag(view: TimelineView, part: StripPart, x: number): StripDrag {
  return { part, x0: x, from: [view.camera.left, view.camera.right] };
}

/** The view a drag on the strip shows now, the pointer at `x`. */
export function dragTo(view: TimelineView, d: StripDrag, x: number): void {
  const s = stripRect(view);
  if (!s) return;
  const range = fullRange(view);
  const per = (range[1] - range[0]) / s.w;
  const dx = (x - d.x0) * per;
  let [a, b] = d.from;
  if (d.part === "window") {
    a += dx;
    b += dx;
  } else if (d.part === "left" || d.part === "right") {
    // the other edge stays; this one follows the pointer, or zooms by steps where the view
    // is narrower than the window drawn
    const grow = d.part === "right" ? x - d.x0 : d.x0 - x;
    const span = Math.max(view.camera.minSpan(), edgeSpan(b - a, grow, per));
    if (d.part === "right") b = a + span;
    else a = b - span;
  } else {
    const p = fromStrip(s, range, d.x0);
    const q = fromStrip(s, range, x);
    [a, b] = [Math.min(p, q), Math.max(p, q)];
    if (b - a < per * 2) return;
  }
  view.camera.fit(a, b, 0);
}

/**
 * The span an edge drag of `grow` px gives a window `span` wide (`per`: the strip's units per
 * px). As wide as the window drawn (MIN_WINDOW_PX) or wider, the edge follows the pointer;
 * narrower, each MIN_WINDOW_PX px multiplies the span by e. The two meet where the window is
 * MIN_WINDOW_PX wide, at the same rate: one motion, no jump.
 */
export function edgeSpan(span: number, grow: number, per: number): number {
  const m = MIN_WINDOW_PX;
  const u = span >= m * per ? span / per : m + m * Math.log(span / (m * per));
  const v = u + grow;
  return v >= m ? v * per : m * per * Math.exp((v - m) / m);
}

/** A click on the strip (no drag): the view, its span kept, centered there. */
export function centerAt(view: TimelineView, x: number): void {
  const s = stripRect(view);
  if (!s) return;
  const at = fromStrip(s, fullRange(view), x);
  const half = view.camera.span / 2;
  view.pushHistory();
  view.glide(() => view.camera.fit(at - half, at + half, 0));
}

/** The cursor over the strip. */
export function cursorFor(part: StripPart | null): string {
  return part === "left" || part === "right" ? "ew-resize" : part === "window" ? "grab" : part === "strip" ? "crosshair" : "";
}
