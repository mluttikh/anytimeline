// Bars (intervals layers): decoding, culling, picking, labels in the bars, the arrows of
// dependencies and the critical path. The view owns the camera and the lanes (which row of the
// plot shows which lane, with folded lanes hidden); it passes them in a BarView.

import { BAR_MILESTONE, BAR_OPEN, BAR_SUMMARY, barBox, type BarLayerDraw, FLAG_SELECTED, freshVersion } from "./renderers/renderer";
import { type Pattern, PATTERNS } from "./renderers/patterns";
import { decodeStrings, fillSolid, lowerBound, parseHex, type Tint, toStep, upperBound, view } from "./scene";
import { dimmedAt, flagMarks, type Hide, hiddenAt, SHOWN } from "./hiding";
import type { BarDetail } from "./levels";
import type { DataSource, IntervalsLayerSpec } from "./types";

export interface BarsData {
  spec: IntervalsLayerSpec;
  count: number;
  /** Each bar's color category, or null; and what the layer hides (Timeline.hidden). */
  codes: Uint16Array | null;
  /** Each bar's number of a continuous color, or null (Timeline.shown). */
  numbers: Float32Array | null;
  hide: Hide;
  start: Float64Array;
  end: Float64Array;
  rankStart: Float64Array;
  rankEnd: Float64Array;
  lane: Uint32Array;
  laneStarts: Uint32Array;
  row: Float32Array;
  rows: Float32Array;
  kind: Uint8Array;
  color: Uint8Array;
  themeColor: boolean;
  /** Whether `color` holds the dark steps of the default palette (see `toStep`). */
  dark: boolean;
  progress: Float32Array | null;
  /** Each bar's planned start and end (two per bar, NaN: none), or null. */
  baseline: Float64Array | null;
  /** Each bar's deadline (NaN: none), or null. */
  deadline: Float64Array | null;
  /** Each bar's pattern (an index into PATTERNS), or null: the layer's one. */
  pattern: Uint8Array | null;
  text: string[] | null;
  /** States layers: each bar's state. */
  states: string[] | null;
  links: Uint32Array | null;
  /** A tree of bars sent whole: each bar's parent (0xFFFFFFFF: a root). */
  parents: Uint32Array | null;
  critical: Uint32Array | null;
  /** Per lane, the longest bar: how far left of the view a bar in view may start. */
  maxDur: Float64Array;
  maxDurRank: Float64Array;
  /** A level's or a window's bars (a layer sent as levels): the index of each among the
   * layer's (MERGED: short bars merged), how many each holds, and how opaque each is. */
  index: Uint32Array | null;
  n: Uint32Array | null;
  alpha: Uint8Array | null;
}

/** Bar kinds (Python's): a milestone, open (no end), short bars merged (a level's), a
 * summary of the bars under it (summary=: drawn as a bracket). */
export const KIND_MILESTONE = 1;
export const KIND_OPEN = 2;
export const KIND_MERGED = 3;
export const KIND_SUMMARY = 4;
/** The index of short bars merged. */
export const MERGED = 0xffffffff;

/** What the view tells the bars about the frame. */
export interface BarView {
  left: number;
  scale: number;
  plot: { x: number; y: number; w: number; h: number };
  laneTop: number;
  /** Row r's top (from laneTop) and height (px). */
  rowTop: (r: number) => number;
  rowH: (r: number) => number;
  maxBar: number;
  sequence: boolean;
  /** The row of each lane on the plot; -1 for a hidden (folded) lane. */
  slot: Int32Array;
}

export function decodeBars(spec: IntervalsLayerSpec, source: DataSource, hide: Hide = SHOWN): BarsData {
  const n = spec.count;
  const start = Float64Array.from(view(spec.start, source) as ArrayLike<number>);
  const end = Float64Array.from(view(spec.end, source) as ArrayLike<number>);
  const rank = view(spec.rank, source);
  const rankStart = new Float64Array(n);
  const rankEnd = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    rankStart[i] = rank[2 * i];
    rankEnd[i] = rank[2 * i + 1];
  }
  const lane = view(spec.lane, source) as Uint32Array;
  const laneStarts = view(spec.lane_starts, source) as Uint32Array;
  let color: Uint8Array;
  let themeColor = false;
  if (spec.color.rgba) color = new Uint8Array(view(spec.color.rgba, source) as Uint8Array);
  else {
    color = new Uint8Array(n * 4);
    if (spec.color.solid === "theme" || !spec.color.solid) themeColor = true;
    else fillSolid(color, spec.color.solid, spec.color.alpha);
  }
  const lanes = Math.max(0, laneStarts.length - 1);
  const maxDur = new Float64Array(lanes);
  const maxDurRank = new Float64Array(lanes);
  for (let i = 0; i < n; i++) {
    const l = lane[i];
    maxDur[l] = Math.max(maxDur[l], end[i] - start[i]);
    maxDurRank[l] = Math.max(maxDurRank[l], rankEnd[i] - rankStart[i]);
  }
  return {
    spec,
    count: n,
    codes: spec.color.codes ? (view(spec.color.codes, source) as Uint16Array) : null,
    numbers: spec.color.numbers ? (view(spec.color.numbers, source) as Float32Array) : null,
    hide,
    start,
    end,
    rankStart,
    rankEnd,
    lane,
    laneStarts,
    row: view(spec.row, source) as Float32Array,
    rows: view(spec.rows, source) as Float32Array,
    kind: view(spec.kind, source) as Uint8Array,
    color,
    themeColor,
    dark: false,
    progress: spec.progress ? (view(spec.progress, source) as Float32Array) : null,
    baseline: spec.baseline ? (view(spec.baseline, source) as Float64Array) : null,
    deadline: spec.deadline ? (view(spec.deadline, source) as Float64Array) : null,
    pattern: spec.pattern?.values ? (view(spec.pattern.values, source) as Uint8Array) : null,
    text: spec.text ? decodeStrings(spec.text, source) : null,
    states: spec.states ? decodeStrings(spec.states.values, source) : null,
    links: spec.links ? (view(spec.links.pairs, source) as Uint32Array) : null,
    parents: spec.parents ? (view(spec.parents, source) as Uint32Array) : null,
    critical: spec.critical?.count ? (view(spec.critical.segments, source) as Uint32Array) : null,
    maxDur,
    maxDurRank,
    index: spec.index ? (view(spec.index, source) as Uint32Array) : null,
    n: spec.n ? (view(spec.n, source) as Uint32Array) : null,
    alpha: spec.alpha ? (view(spec.alpha, source) as Uint8Array) : null,
  };
}

/** Each bar's opacity times its own (merged bars: by how much of them their bars cover). */
function applyAlpha(d: BarsData): void {
  const a = d.alpha;
  if (!a) return;
  for (let i = 0; i < d.count; i++) d.color[4 * i + 3] = Math.round((d.color[4 * i + 3] * a[i]) / 255);
}

export class BarLayer {
  /** The stamp of data.hide its flags show (FLAG_HIDDEN, FLAG_DIM). */
  private hideSeen = -1;
  readonly draw: BarLayerDraw;
  /** A layer sent as levels: these bars are a level's or a window's. */
  detail: BarDetail | null = null;
  /** Real bars' local indices, by their index among the layer's (to place selected bars). */
  private real: { local: Uint32Array; index: Uint32Array } | null = null;

  constructor(
    readonly data: BarsData,
    tint: Tint,
  ) {
    const n = data.count;
    if (data.themeColor) fillSolid(data.color, tint.accent, data.spec.color.alpha);
    else toStep(data, data.color, data.spec.color.steps, tint.dark);
    applyAlpha(data);
    const geom = new Float32Array(n * 4);
    const flags = new Uint8Array(n * 4);
    const base = freshVersion();
    const pattern = data.pattern;
    const one = Math.max(0, PATTERNS.indexOf((data.spec.pattern?.value ?? "solid") as Pattern));
    for (let i = 0; i < n; i++) {
      flags[4 * i + 1] = pattern ? pattern[i] : one;
      geom[4 * i] = data.lane[i];
      geom[4 * i + 1] = data.row[i];
      geom[4 * i + 2] = data.rows[i];
      geom[4 * i + 3] = data.progress ? data.progress[i] : -1;
      const fades = data.kind[i] === 2 && data.spec.fade_open !== false;
      flags[4 * i] = (data.kind[i] === KIND_MILESTONE ? BAR_MILESTONE : data.kind[i] === KIND_SUMMARY ? BAR_SUMMARY : 0) | (fades ? BAR_OPEN : 0);
    }
    this.draw = {
      key: data.spec.start.id + data.spec.name,
      count: n,
      x: { data: new Float32Array(n * 2), version: base },
      geom: { data: geom, version: base },
      color: { data: data.color, version: base },
      flags: { data: flags, version: base },
      offset: 0,
      scale: 1,
      laneTop: 0,
      fill: data.spec.height,
      maxBar: 24,
      fade: false,
      visible: new Uint32Array(n),
      visibleCount: 0,
    };
  }

  /** The tallest a bar gets: bars that fill their lane (height 1, e.g. states as a lane's
   * background) are not capped. */
  maxBar(cap: number): number {
    return this.data.spec.height >= 0.99 ? 1e6 : cap;
  }

  /** Start and end on the current scale. */
  /** Between Time and Order (the switch's morph): each bar's start and end where it is drawn
   * in this frame, in the new scale's ticks, and each lane's longest bar there. */
  morph: { start: Float64Array; end: Float64Array; maxDur: Float64Array } | null = null;

  ends(sequence: boolean): [Float64Array, Float64Array] {
    if (this.morph) return [this.morph.start, this.morph.end];
    return sequence ? [this.data.rankStart, this.data.rankEnd] : [this.data.start, this.data.end];
  }

  private longest(sequence: boolean): Float64Array {
    return this.morph ? this.morph.maxDur : sequence ? this.data.maxDurRank : this.data.maxDur;
  }

  /** The bar of `lane` that `x` (on the current scale) is in, or -1: the last that starts
   * at or before it and ends after it (states: a lane's bars follow one another). */
  at(x: number, lane: number, sequence: boolean): number {
    const [lo, hi] = this.ends(sequence);
    const starts = this.data.laneStarts;
    if (lane + 1 >= starts.length) return -1;
    const i = upperBound(lo, x, starts[lane], starts[lane + 1]) - 1;
    return i >= starts[lane] && hi[i] >= x ? i : -1;
  }

  rebase(base: number, sequence: boolean, version: number): void {
    const [lo, hi] = this.ends(sequence);
    const x = this.draw.x.data;
    for (let i = 0; i < this.data.count; i++) {
      x[2 * i] = lo[i] - base;
      x[2 * i + 1] = hi[i] - base;
    }
    this.draw.x.version = version;
  }

  /** Place each bar on its lane's row (lanes were folded or unfolded). */
  setSlots(slot: Int32Array): void {
    const geom = this.draw.geom.data;
    for (let i = 0; i < this.data.count; i++) geom[4 * i] = slot[this.data.lane[i]] ?? -1;
    this.draw.geom.version++;
  }

  bumpAll(): void {
    for (const a of [this.draw.x, this.draw.geom, this.draw.color, this.draw.flags]) a.version++;
  }

  /** Mark the bars selected (`marks`: indices among the layer's bars). */
  applyMarks(marks: Int32Array | undefined): void {
    const f = this.draw.flags.data;
    for (let i = 0; i < this.data.count; i++) f[4 * i] &= ~FLAG_SELECTED;
    const index = this.data.index;
    if (marks && index) {
      // some of the layer's bars: those of them selected (real bars are in the layer's order)
      const { local: real, index: at } = this.realBars(index);
      for (const m of marks) {
        const j = lowerBound(at, m);
        if (j < at.length && at[j] === m) f[4 * real[j]] |= FLAG_SELECTED;
      }
    } else if (marks) for (const i of marks) if (i >= 0 && i < this.data.count) f[4 * i] |= FLAG_SELECTED;
    this.draw.flags.version++;
  }

  /** Bar i's index among the layer's (as Python knows it); -1 for merged bars. */
  globalIndex(i: number): number {
    const index = this.data.index;
    if (!index) return i;
    return index[i] === MERGED ? -1 : index[i];
  }

  /** The bar Python knows as `g` among those shown (-1: none, or merged into another). */
  localIndex(g: number): number {
    const index = this.data.index;
    if (!index) return g >= 0 && g < this.data.count ? g : -1;
    const { local, index: at } = this.realBars(index);
    const j = lowerBound(at, g);
    return j < at.length && at[j] === g ? local[j] : -1;
  }

  /** The bars that are not merged: their indices here and Python's (in the layer's order). */
  private realBars(index: Uint32Array): { local: Uint32Array; index: Uint32Array } {
    if (!this.real) {
      const real: number[] = [];
      for (let i = 0; i < index.length; i++) if (index[i] !== MERGED) real.push(i);
      this.real = { local: Uint32Array.from(real), index: Uint32Array.from(real, (i) => index[i]) };
    }
    return this.real;
  }

  /** Colors for the theme: its accent (a layer in the theme's color), else the palette's
   * step for its background. */
  recolor(tint: Tint): void {
    if (!this.data.themeColor) {
      if (toStep(this.data, this.data.color, this.data.spec.color.steps, tint.dark)) this.draw.color.version++;
      return;
    }
    fillSolid(this.data.color, tint.accent, this.data.spec.color.alpha);
    applyAlpha(this.data);
    this.draw.color.version++;
  }

  /** The bars of the lanes on these rows (`laneAt`: the lane of each row) that reach into
   * [a, b] (on the current scale). */
  cull(laneAt: Int32Array, rows: readonly number[], a: number, b: number, sequence: boolean): void {
    const hide = this.data.hide;
    if (this.hideSeen !== hide.stamp) {
      this.hideSeen = hide.stamp;
      const codes = this.data.codes;
      flagMarks(this.draw.flags.data, 0, this.data.count, (i) => hiddenAt(hide, codes, i, this.data.numbers), (i) => dimmedAt(hide, codes, i));
      this.draw.flags.version++;
    }
    const [lo, hi] = this.ends(sequence);
    const maxDur = this.longest(sequence);
    const starts = this.data.laneStarts;
    const vis = this.draw.visible;
    let n = 0;
    for (const r of rows) {
      const lane = laneAt[r];
      if (lane === undefined || lane + 1 >= starts.length) continue;
      const i0 = lowerBound(lo, a - maxDur[lane], starts[lane], starts[lane + 1]);
      const i1 = upperBound(lo, b, i0, starts[lane + 1]);
      const { codes, hide } = this.data;
      for (let i = i0; i < i1; i++) if (hi[i] >= a && !hiddenAt(hide, codes, i, this.data.numbers)) vis[n++] = i;
    }
    this.draw.visibleCount = n;
  }

  /** Where bar i is drawn (CSS px): its left and right ends, center y and height. */
  box(i: number, v: BarView): { x0: number; x1: number; cy: number; h: number; milestone: boolean } {
    const [lo, hi] = this.ends(v.sequence);
    const x0 = v.plot.x + (lo[i] - v.left) * v.scale;
    const x1 = v.plot.x + (hi[i] - v.left) * v.scale;
    const r = v.slot[this.data.lane[i]];
    const { cy, h } = barBox(v.laneTop + v.rowTop(r), v.rowH(r), this.data.row[i], this.data.rows[i], this.data.spec.height, this.maxBar(v.maxBar));
    return { x0, x1: Math.max(x1, x0 + 1), cy, h, milestone: this.data.kind[i] === KIND_MILESTONE };
  }

  /** The bar under a point (the lanes of rows near `row`), or -1. */
  pick(px: number, py: number, row: number, laneAt: Int32Array, v: BarView): number {
    const [lo, hi] = this.ends(v.sequence);
    const maxDur = this.longest(v.sequence);
    const starts = this.data.laneStarts;
    const x = v.left + (px - v.plot.x) / v.scale;
    const slack = 4 / v.scale;
    let best = -1;
    let bestD = Infinity;
    for (let r = Math.max(0, row - 1); r <= row + 1 && r < laneAt.length; r++) {
      const l = laneAt[r];
      if (l + 1 >= starts.length) continue;
      const i0 = lowerBound(lo, x - maxDur[l] - slack, starts[l], starts[l + 1]);
      const i1 = upperBound(lo, x + slack, i0, starts[l + 1]);
      for (let i = i0; i < i1; i++) {
        if (hi[i] + slack < x || hiddenAt(this.data.hide, this.data.codes, i, this.data.numbers)) continue;
        const b = this.box(i, v);
        const half = b.milestone ? b.h * 0.62 : b.h / 2;
        if (Math.abs(py - b.cy) > half + 2) continue;
        const d = b.milestone ? Math.abs(px - b.x0) : px < b.x0 ? b.x0 - px : px > b.x1 ? px - b.x1 : 0;
        if (d <= (b.milestone ? half + 2 : 3) && d < bestD) {
          bestD = d;
          best = i;
        }
      }
    }
    return best;
  }

  /** Each bar's text in view where `text_at` (label=) puts it, milestones' beside them;
   * and each bar's duration right of it (`span` formats it) when the layer asks for that.
   * `size`: the text's size (px). */
  drawLabels(ctx: CanvasRenderingContext2D, v: BarView, ink: string, bg: string, muted: string, span: (from: number, to: number) => string, size: number): void {
    const text = this.data.text;
    const { plot } = v;
    const bgRgb = parseHex(bg);
    // the text of a dimmed bar (another category than the legend's in focus) is faint too
    const { hide, codes } = this.data;
    const alpha = (i: number) => (ctx.globalAlpha = dimmedAt(hide, codes, i) ? DIM_TEXT : 1);
    const width = (t: string) => ctx.measureText(t).width;
    const cut = (t: string, room: number) => fit(ctx, t, room);
    const at = this.data.spec.text_at ?? "inside";
    // where each text goes, first: a duration then comes after a text right of its bar
    const placed = new Map<number, PlacedText>();
    if (text) {
      const around = at === "inside" ? null : this.textBars(v);
      for (let j = 0; j < this.draw.visibleCount; j++) {
        const i = this.draw.visible[j];
        const label = text[i];
        if (!label) continue;
        const b = this.box(i, v);
        let got: PlacedText | null;
        if (b.milestone) {
          if (b.x0 < plot.x || b.x0 > plot.x + plot.w) continue;
          const beside = besideMilestone(label, b.x0, b.h * 0.62 + 4, plot.x, plot.x + plot.w, width, cut, at === "left");
          got = beside && { ...beside, y: b.cy, inside: false };
        } else {
          const tb = around?.get(i) ?? { ...b, above: 0, prev: -Infinity, next: Infinity };
          // a summary's bracket is too thin for text: beside it
          const where = this.data.kind[i] === KIND_SUMMARY && (at === "inside" || at === "auto") ? "right" : at;
          got = placeBarText(label, where, tb, plot.x, plot.x + plot.w, size, width, cut);
        }
        if (got) placed.set(i, got);
      }
    }
    if (this.data.spec.durations) {
      const { start, end, kind } = this.data;
      ctx.fillStyle = muted;
      for (let j = 0; j < this.draw.visibleCount; j++) {
        const i = this.draw.visible[j];
        if (kind[i] === KIND_OPEN || kind[i] === KIND_MERGED) continue;
        alpha(i);
        const b = this.box(i, v);
        if (text?.[i] && b.milestone) continue; // the milestone's text goes there
        const label = span(start[i], end[i]);
        const w = width(label);
        const t = placed.get(i);
        if (t && !t.inside && t.y === b.cy && t.x > b.x1) {
          // after the text right of the bar, when that leaves room
          const x = t.x + width(t.text) + 6;
          if (x + w <= plot.x + plot.w) ctx.fillText(label, x, b.cy);
          continue;
        }
        const reach = b.milestone ? b.h * 0.62 : 0;
        // right of the bar; left of it when that is past the plot's right edge
        let x = (b.milestone ? b.x0 : b.x1) + reach + 5;
        if (x + w > plot.x + plot.w) x = b.x0 - reach - 5 - w;
        if (x < plot.x || x + w > plot.x + plot.w) {
          // no room beside it: inside its right end, when the bar is long and has no text
          const right = Math.min(b.x1, plot.x + plot.w) - 5;
          if (b.milestone || kind[i] === KIND_SUMMARY || text?.[i] || b.h < 9 || right - w < Math.max(b.x0, plot.x) + 5) continue;
          ctx.fillStyle = this.inkOn(i, ink, bgRgb, b, right - w, right);
          ctx.fillText(label, right - w, b.cy);
          ctx.fillStyle = muted;
          continue;
        }
        ctx.fillText(label, x, b.cy);
      }
      ctx.globalAlpha = 1;
    }
    for (const [i, t] of placed) {
      alpha(i);
      if (t.inside) {
        ctx.fillStyle = this.inkOn(i, ink, bgRgb, this.box(i, v), t.x, t.x + width(t.text));
        ctx.fillText(t.text, t.x, t.y);
        continue;
      }
      // beside or above the bar: the plot's text color, with a halo
      ctx.fillStyle = ink;
      ctx.strokeStyle = bg;
      ctx.lineWidth = 3;
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.globalAlpha = 1;
  }

  /** The bars in view as placeBarText reads them: each one's box, the free height above
   * it (to its row's top, or to the bar of the sub-row above), and where the bars before
   * and after it in its sub-row end and start. */
  private textBars(v: BarView): Map<number, TextBar> {
    const out = new Map<number, TextBar>();
    const rows = new Map<number, number[]>();
    const { lane, row, rows: subRows } = this.data;
    for (let j = 0; j < this.draw.visibleCount; j++) {
      const i = this.draw.visible[j];
      const r = v.slot[lane[i]];
      const b = this.box(i, v);
      const pitch = (v.rowH(r) * this.data.spec.height) / Math.max(1, subRows[i]);
      const above = row[i] < 0.5 ? b.cy - b.h / 2 - (v.laneTop + v.rowTop(r)) : pitch - b.h;
      out.set(i, { x0: b.x0, x1: b.x1, cy: b.cy, h: b.h, above, prev: -Infinity, next: Infinity });
      const key = r * 4096 + row[i];
      const list = rows.get(key);
      if (list) list.push(i);
      else rows.set(key, [i]);
    }
    for (const list of rows.values()) {
      list.sort((a, b) => out.get(a)!.x0 - out.get(b)!.x0);
      neighbors(list.map((i) => out.get(i)!));
    }
    return out;
  }

  /** Text color on bar i (`b`: its box) for text from x `from` to `to`: dark or white by
   * the colors under it (the bar's, and past its progress the lighter tint over `bg`); a
   * faint bar (a tint) takes the plot's text color, as the background shows through it. */
  private inkOn(i: number, ink: string, bg: readonly number[], b: { x0: number; x1: number }, from: number, to: number): string {
    const c = this.data.color;
    if (c[4 * i + 3] < 150) return ink;
    const rgb = [c[4 * i], c[4 * i + 1], c[4 * i + 2]];
    const p = this.data.progress?.[i] ?? -1;
    const cut = p >= 0 ? b.x0 + p * (b.x1 - b.x0) : Infinity;
    const under: number[][] = [];
    if (from < cut) under.push(rgb);
    if (to > cut) under.push(progressTint(rgb, bg));
    return inkFor(under);
  }

  /**
   * The critical path: a line through the middle of each part of a bar on it, on rows r0..r1.
   */
  drawCritical(ctx: CanvasRenderingContext2D, v: BarView, r0: number, r1: number, color: string): void {
    const seg = this.data.critical;
    if (!seg) return;
    const [lo, hi] = this.ends(v.sequence);
    const at = (code: number) => ((code & 1) === 0 ? lo : hi)[code >>> 1];
    const right = v.left + v.plot.w / v.scale;
    const { hide, codes } = this.data;
    const dims = hide.dim !== null || hide.marks !== null;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    // over a dimmed bar faint, first (none dimmed: one pass)
    for (const faint of dims ? [true, false] : [false]) {
      ctx.globalAlpha = faint ? DIM_TEXT : 1;
      ctx.beginPath();
      for (let k = 0; k < seg.length; k += 3) {
        const i = seg[k];
        if (hiddenAt(hide, codes, i, this.data.numbers)) continue;
        if (dims && dimmedAt(hide, codes, i) !== faint) continue;
        const row = v.slot[this.data.lane[i]];
        if (row < r0 || row > r1) continue;
        const a = at(seg[k + 1]);
        const b = at(seg[k + 2]);
        if (b < v.left || a > right) continue;
        const box = this.box(i, v);
        const x0 = v.plot.x + (a - v.left) * v.scale;
        const x1 = Math.max(x0 + 1, v.plot.x + (b - v.left) * v.scale);
        ctx.moveTo(Math.max(x0, v.plot.x - 2) + 1, box.cy);
        ctx.lineTo(Math.min(x1, v.plot.x + v.plot.w + 2) - 1, box.cy);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  /** The plan of bars on rows r0..r1 in view (Time scale): each baseline as a thin bar
   * under its bar, and each deadline as a tick across the bar's height, `late` (red) when
   * the bar ends after it. */
  drawPlan(ctx: CanvasRenderingContext2D, v: BarView, r0: number, r1: number, muted: string, late: string): void {
    const { baseline, deadline, hide, codes } = this.data;
    if ((!baseline && !deadline) || v.sequence) return;
    const right = v.left + v.plot.w / v.scale;
    const px = (t: number) => v.plot.x + (t - v.left) * v.scale;
    const dims = hide.dim !== null || hide.marks !== null;
    ctx.save();
    for (let i = 0; i < this.data.count; i++) {
      if (this.data.kind[i] === KIND_MERGED || hiddenAt(hide, codes, i, this.data.numbers)) continue;
      const row = v.slot[this.data.lane[i]];
      if (row < r0 || row > r1) continue;
      const a = baseline ? baseline[2 * i] : NaN;
      const b = baseline ? baseline[2 * i + 1] : NaN;
      const due = deadline ? deadline[i] : NaN;
      const lo = Math.min(Number.isNaN(a) ? Infinity : a, Number.isNaN(due) ? Infinity : due);
      const hi = Math.max(Number.isNaN(b) ? -Infinity : b, Number.isNaN(due) ? -Infinity : due);
      if (hi < v.left || lo > right) continue;
      ctx.globalAlpha = dims && dimmedAt(hide, codes, i) ? DIM_TEXT : 1;
      const box = this.box(i, v);
      const { top, height } = planBar(box.cy, box.h);
      if (!Number.isNaN(a) && !Number.isNaN(b)) {
        // the baseline: a thin bar just under the bar (a milestone's: a small diamond)
        ctx.fillStyle = muted;
        const x0 = Math.max(px(a), v.plot.x - 4);
        const x1 = Math.min(Math.max(px(b), px(a) + 1), v.plot.x + v.plot.w + 4);
        if (b > a) ctx.fillRect(x0, top, x1 - x0, height);
        else {
          const r = height + 1;
          ctx.beginPath();
          ctx.moveTo(x0, top - 1);
          ctx.lineTo(x0 + r, top + height / 2);
          ctx.lineTo(x0, top + height + 1);
          ctx.lineTo(x0 - r, top + height / 2);
          ctx.fill();
        }
      }
      if (!Number.isNaN(due)) {
        // the deadline: a tick across the bar and its baseline, red when the bar ends after
        const x = Math.round(px(due)) + 0.5;
        ctx.strokeStyle = this.data.end[i] > due ? late : muted;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, box.cy - box.h / 2 - 3);
        ctx.lineTo(x, top + height + 1);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /** Arrows of dependencies whose ends are on rows r0..r1 and near the view. */
  drawLinks(ctx: CanvasRenderingContext2D, v: BarView, l0: number, l1: number, color: string): void {
    const pairs = this.data.links;
    if (!pairs) return;
    const [lo, hi] = this.ends(v.sequence);
    const right = v.left + v.plot.w / v.scale;
    const slot = v.slot;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 1.2;
    const { hide, codes } = this.data;
    // the links to or from a dimmed bar faint, after the others (none dimmed: one pass)
    for (const faint of hide.dim || hide.marks ? [false, true] : [false]) {
    ctx.globalAlpha = faint ? DIM_TEXT : 1;
    const heads: [number, number][] = [];
    ctx.beginPath();
    for (let k = 0; k < pairs.length / 2; k++) {
      const a = pairs[2 * k];
      const b = pairs[2 * k + 1];
      if (hiddenAt(hide, codes, a, this.data.numbers) || hiddenAt(hide, codes, b, this.data.numbers)) continue;
      if ((dimmedAt(hide, codes, a) || dimmedAt(hide, codes, b)) !== faint) continue;
      const ra = slot[this.data.lane[a]];
      const rb = slot[this.data.lane[b]];
      if (ra < 0 || rb < 0) continue; // a folded lane
      if ((ra < l0 && rb < l0) || (ra > l1 && rb > l1)) continue;
      if ((hi[a] < v.left && lo[b] < v.left) || (hi[a] > right && lo[b] > right)) continue;
      const pa = this.box(a, v);
      const pb = this.box(b, v);
      const ax = pa.milestone ? pa.x0 + pa.h * 0.62 : pa.x1;
      const bx = pb.milestone ? pb.x0 - pb.h * 0.62 : pb.x0;
      const ay = pa.cy;
      const by = pb.cy;
      ctx.moveTo(ax, ay);
      if (bx - ax >= 14) {
        ctx.lineTo(ax + 6, ay);
        ctx.lineTo(ax + 6, by);
        ctx.lineTo(bx - 1, by);
      } else {
        // the next bar starts before this one ends: around, between the two rows
        const my = by > ay ? Math.max(ay + pa.h / 2 + 3, by - pb.h / 2 - 3) : Math.min(ay - pa.h / 2 - 3, by + pb.h / 2 + 3);
        ctx.lineTo(ax + 6, ay);
        ctx.lineTo(ax + 6, my);
        ctx.lineTo(bx - 8, my);
        ctx.lineTo(bx - 8, by);
        ctx.lineTo(bx - 1, by);
      }
      heads.push([bx, by]);
    }
    ctx.stroke();
    ctx.beginPath();
    for (const [x, y] of heads) {
      ctx.moveTo(x, y);
      ctx.lineTo(x - 6, y - 3.5);
      ctx.lineTo(x - 6, y + 3.5);
      ctx.closePath();
    }
    ctx.fill();
    }
    ctx.restore();
  }
}

/** The opacity of the text and lines of a dimmed mark (another category than the legend's
 * entry in focus). */
export const DIM_TEXT = 0.3;

/** Text on bars: dark, or white. */
export const INK_DARK = "#1b2430";
export const INK_LIGHT = "#ffffff";
/** The fewest letters text cut with … keeps; shorter, it is left out (the tooltip has it). */
export const MIN_CUT = 4;

/** WCAG relative luminance of an sRGB color (0–255). */
function luminance([r, g, b]: readonly number[]): number {
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a: number, b: number): number {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** The text color that reads best on every color under the text (`under`: RGB, 0–255):
 * dark or white, whichever has the higher lowest contrast; dark on a tie. */
export function inkFor(under: readonly (readonly number[])[]): string {
  const dark = luminance([0x1b, 0x24, 0x30]);
  let onDark = Infinity;
  let onLight = Infinity;
  for (const c of under) {
    const l = luminance(c);
    onDark = Math.min(onDark, contrast(dark, l));
    onLight = Math.min(onLight, contrast(1, l));
  }
  return onLight > onDark ? INK_LIGHT : INK_DARK;
}

/** Where a bar's baseline goes (axis.py's plan_bar): a thin bar just under the bar, a
 * quarter of its height (2 to 4 px). */
export function planBar(cy: number, h: number): { top: number; height: number } {
  return { top: cy + h / 2 + 1, height: Math.min(4, Math.max(2, Math.round(h / 4))) };
}

/** The lighter color of a bar past its progress: the bar's mixed with the background. */
export function progressTint(rgb: readonly number[], bg: readonly number[]): number[] {
  return rgb.slice(0, 3).map((v, k) => Math.round(v * 0.45 + bg[k] * 0.55));
}

/** `text`, cut with … to fit `width` px; "" when it does not fit and fewer than `MIN_CUT`
 * letters and … would. */
export function fit(ctx: CanvasRenderingContext2D, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (ctx.measureText(text.slice(0, mid) + "…").width <= width) lo = mid;
    else hi = mid - 1;
  }
  return lo >= MIN_CUT ? text.slice(0, lo) + "…" : "";
}


/** Where a milestone's text goes: right of the diamond (`gap` px from its middle `x`), or
 * left of it when it would cross the plot's right edge (`leftFirst`: left of it, else
 * right); cut (`cut`) on the side with more room when it fits on neither. Null: not even a
 * cut fits. */
export function besideMilestone(text: string, x: number, gap: number, left: number, right: number, width: (t: string) => number, cut: (t: string, room: number) => string, leftFirst = false): { text: string; x: number } | null {
  const w = width(text);
  if (leftFirst && x - gap - w >= left) return { text, x: x - gap - w };
  if (x + gap + w <= right) return { text, x: x + gap };
  if (x - gap - w >= left) return { text, x: x - gap - w };
  const roomRight = right - (x + gap);
  const roomLeft = x - gap - left;
  const shown = cut(text, Math.max(roomRight, roomLeft));
  if (!shown) return null;
  return roomRight >= roomLeft ? { text: shown, x: x + gap } : { text: shown, x: x - gap - width(shown) };
}

/** Where a bar's text goes (label=). */
export type BarLabel = "inside" | "left" | "right" | "above" | "auto";

/** A bar as its text's place reads it: its ends and middle (px), its height, the free
 * height above it, and where the bars before and after it in its sub-row end and start
 * (−∞, ∞: none). */
export interface TextBar {
  x0: number;
  x1: number;
  cy: number;
  h: number;
  above: number;
  prev: number;
  next: number;
}

/** A text placed: where it starts (x), its middle (y), and whether it is in the bar. */
export interface PlacedText {
  text: string;
  x: number;
  y: number;
  inside: boolean;
}

/** How far text beside a bar keeps from it (px). */
export const TEXT_GAP = 5;

/** Bars of one sub-row, by start: each one's `prev` (where the last bar ending before it
 * ends) and `next` (where the first bar starting after it starts). */
export function neighbors(bars: TextBar[]): void {
  for (let k = 0; k < bars.length; k++) {
    const b = bars[k];
    for (let m = k + 1; m < bars.length; m++)
      if (bars[m].x0 >= b.x1 - 0.5) {
        b.next = bars[m].x0;
        break;
      }
    for (let m = 0; m < k; m++) if (bars[m].x1 <= b.x0 + 0.5) b.prev = Math.max(b.prev, bars[m].x1);
  }
}

/** Where a bar's text goes (image.py's place_bar_text), `at` as label= says: in the bar,
 * cut with … ("inside"); beside it, up to the plot's edge (`left`, `right`) or the bar
 * next to it ("left", "right"); over it where its row has room ("above"); or "auto": in it
 * when it fits whole, else right of it when it fits whole there. A place that has no room
 * gives way to "inside"; null: not even that. `size`: the text's size (px). */
export function placeBarText(text: string, at: BarLabel, b: TextBar, left: number, right: number, size: number, width: (t: string) => number, cut: (t: string, room: number) => string): PlacedText | null {
  const inside = (whole = false): PlacedText | null => {
    const x = Math.max(b.x0, left) + 4;
    const room = Math.min(b.x1, right) - 4 - x;
    if (room < 16 || b.h < 9) return null;
    const t = whole ? (width(text) <= room ? text : "") : cut(text, room);
    return t ? { text: t, x, y: b.cy, inside: true } : null;
  };
  const after = (whole: boolean): PlacedText | null => {
    const x = b.x1 + TEXT_GAP;
    if (x < left) return null;
    const room = Math.min(right, b.next - TEXT_GAP) - x;
    const t = whole ? (width(text) <= room ? text : "") : cut(text, room);
    return t ? { text: t, x, y: b.cy, inside: false } : null;
  };
  const before = (): PlacedText | null => {
    const end = b.x0 - TEXT_GAP;
    if (end > right) return null;
    const t = cut(text, end - Math.max(left, b.prev + TEXT_GAP));
    return t ? { text: t, x: end - width(t), y: b.cy, inside: false } : null;
  };
  if (at === "right") return after(false) ?? inside();
  if (at === "left") return before() ?? inside();
  if (at === "above") {
    if (b.above < size + 2) return inside();
    const x = Math.max(b.x0, left) + 1;
    const t = cut(text, Math.min(right, b.next - TEXT_GAP) - x);
    return t ? { text: t, x, y: b.cy - b.h / 2 - (size + 2) / 2, inside: false } : inside();
  }
  if (at === "auto") return inside(true) ?? after(true) ?? inside();
  return inside();
}
