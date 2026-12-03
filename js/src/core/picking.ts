// Picking: the event, bar or sample under the pointer, and its tooltip.

import { hiddenAt } from "./hiding";
import { type BarsData, KIND_MERGED, KIND_OPEN } from "./bars";
import { lowerBound, upperBound, SYMBOLS } from "./scene";
import { fmtNumber } from "./time";
import type { EventsLayerSpec, IntervalsLayerSpec, ValuesLayerSpec } from "./types";
import { div, globalIndex, type Hit, HOVER_PX, STATE_TIP_LANES } from "./common";
import * as drawing from "./drawing";
import type { TimelineView } from "./view";

/** The event nearest to a point (CSS px in the stage), within HOVER_PX. */
export function pick(view: TimelineView, px: number, py: number): Hit | null {
  if (!view.spec) return null;
  const plot = view.plot();
  if (px < plot.x || px > plot.x + plot.w || py < plot.y || py > plot.y + plot.h) return null;
  // a story's box stands for its event
  for (let k = view.stemHits.length - 1; k >= 0; k--) {
    const b = view.stemHits[k];
    if (px >= b.x0 && px <= b.x1 && py >= b.y0 && py <= b.y1) return { layer: b.layer, index: b.index };
  }
  const laneTop = plot.y - view.scrollY;
  const at = view.rowAt(py - laneTop);
  let best: { layer: number; index: number } | null = null;
  let bestD = HOVER_PX * HOVER_PX;
  view.layers.forEach((l, li) => {
    if (!l.data.spec.hover && !l.data.spec.select) return;
    const src = view.xsrc(l);
    const starts = l.data.laneStarts;
    const reach = (HOVER_PX + 12) / view.camera.scale;
    const x = view.camera.fromPx(px - plot.x);
    for (let r = Math.max(0, at - 1); r <= at + 1 && r < view.laneAt.length; r++) {
      const lane = view.laneAt[r];
      if (lane + 1 >= starts.length) continue;
      const i0 = lowerBound(src, x - reach, starts[lane], starts[lane + 1]);
      const i1 = upperBound(src, x + reach, i0, starts[lane + 1]);
      for (let i = i0; i < i1; i++) {
        if (hiddenAt(l.data.hide, l.data.codes, i, l.data.numbers)) continue;
        const ex = plot.x + (src[i] - view.camera.left) * view.camera.scale;
        const ey = laneTop + view.rowMid(r) + l.draw.dy.data[i];
        const radius = l.data.size[i] / 2;
        const d = Math.max(0, Math.hypot(ex - px, ey - py) - radius);
        if (d * d <= bestD) {
          bestD = d * d;
          best = { layer: li, index: i };
        }
      }
    }
  });
  if (best) return best;
  // the bins of layers sent as levels
  const bv = drawing.barView(view, plot);
  for (let li = view.layers.length - 1; li >= 0; li--) {
    const bins = view.layers[li].detail?.shown;
    if (!bins || !view.layers[li].data.spec.hover) continue;
    const i = bins.pick(px, py, at, view.laneAt, bv, HOVER_PX);
    if (i >= 0) return { layer: li, index: i, bin: true };
  }
  // samples of values layers near the pointer: a line is a small target, a bar (a state
  // filling its lane) a large one, so the line goes first
  const vv = drawing.valueView(view, plot);
  for (let k = view.values.length - 1; k >= 0; k--) {
    const layer = view.values[k];
    if (!layer.data.spec.hover) continue;
    const i = layer.pick(px, py, at, view.laneAt, vv, HOVER_PX);
    if (i >= 0) return { layer: k, index: i, val: true };
  }
  // bars, top layer first
  const v = drawing.barView(view, plot);
  for (let k = view.bars.length - 1; k >= 0; k--) {
    const b = view.bars[k];
    if (!b.data.spec.hover && !b.data.spec.select) continue;
    const i = b.pick(px, py, at, view.laneAt, v);
    if (i >= 0) return { layer: k, index: i, bar: true };
  }
  return null;
}

/** The spec of the layer a hit is in. */
export function specOf(view: TimelineView, h: Hit): EventsLayerSpec | IntervalsLayerSpec | ValuesLayerSpec | undefined {
  if (h.val) return view.values[h.layer]?.data.spec;
  return h.bar ? view.bars[h.layer]?.data.spec : view.layers[h.layer]?.data.spec;
}

/** The mark a hit stands for, as Python knows it: its layer and its index in the layer's
 * marks (−1: a bin of more than one event, or short bars merged); null: no layer. */
export function markOf(view: TimelineView, h: Hit): { layer: string; index: number } | null {
  const spec = specOf(view, h);
  if (!spec) return null;
  if (h.bin) {
    const d = view.layers[h.layer]?.detail?.shown?.data;
    return { layer: spec.name, index: d && d.n[h.index] === 1 ? d.top[h.index] : -1 };
  }
  if (h.bar) return { layer: spec.name, index: view.bars[h.layer].globalIndex(h.index) };
  return { layer: spec.name, index: h.val ? h.index : globalIndex(view.layers[h.layer], h.index) };
}

export function setHovered(view: TimelineView, h: Hit | null): void {
  const o = view.hovered;
  const same = h && o && h.layer === o.layer && h.index === o.index && !!h.bar === !!o.bar && !!h.val === !!o.val && !!h.bin === !!o.bin;
  if (same) return;
  if (!h && !view.hovered) {
    if (view.tooltipKey) showTooltip(view); // a tooltip left over: hide it
    return;
  }
  view.hovered = h;
  view.focusLinked();
  view.requestRender();
  clearTimeout(view.tipTimer);
  view.tipTimer = undefined;
  // the first tooltip waits a moment (a pointer passing over marks raises none); moving
  // from one mark to the next, or back soon after, it changes at once
  if (h && !view.tooltip.classList.contains("atl-show") && performance.now() - view.tipGone > TIP_AGAIN_MS) {
    view.tipTimer = setTimeout(() => {
      view.tipTimer = undefined;
      showTooltip(view);
    }, TIP_WAIT_MS);
  } else showTooltip(view);
  view.reportPoint("hover", h);
}

/** How long the pointer rests on a mark before its tooltip shows (ms). */
export const TIP_WAIT_MS = 200;
/** A tooltip shows at once within this long of the last one going (ms). */
const TIP_AGAIN_MS = 400;

/** A row of a tooltip: its name and text, a class, and the color of a chip before the
 * text. A row without a name is a line of text across the tooltip (lines in it break). */
export type TipRow = [string, string, string?, string?];

function hideTooltip(view: TimelineView): void {
  if (view.tooltip.classList.contains("atl-show")) view.tipGone = performance.now();
  view.tooltip.classList.remove("atl-show");
  view.tooltipKey = "";
}

export function tipRow([k, v, cls, chip]: TipRow): HTMLElement {
  const row = div(cls ? `atl-tip-row ${cls}` : "atl-tip-row");
  if (!k) {
    row.classList.add("atl-tip-line");
    row.textContent = v;
    return row;
  }
  const kk = document.createElement("span");
  kk.className = "atl-tip-key";
  kk.textContent = k;
  const vv = document.createElement("span");
  vv.className = "atl-tip-value";
  if (chip) {
    const c = document.createElement("span");
    c.className = "atl-tip-chip";
    c.style.background = chip;
    vv.append(c);
  }
  vv.append(v);
  row.append(kk, vv);
  return row;
}

/** The rows of what a mark's color (and an event's symbol) stand for: the category or the
 * number, with a chip of its color; a symbol's category when only it has that symbol. */
function encoded(
  spec: EventsLayerSpec | IntervalsLayerSpec,
  d: { codes: Uint16Array | null; numbers: Float32Array | null; color: Uint8Array; symbol?: Uint8Array },
  i: number,
): TipRow[] {
  const out: TipRow[] = [];
  const legend = spec.color.legend;
  const chip = d.color.length >= 4 * (i + 1) ? `rgb(${d.color[4 * i]}, ${d.color[4 * i + 1]}, ${d.color[4 * i + 2]})` : undefined;
  if (legend?.kind === "categories" && d.codes && d.codes[i] !== 0xffff) {
    const item = legend.items[d.codes[i]];
    if (item) out.push([legend.title || "color", item.label, undefined, chip ?? item.color]);
  } else if (legend?.kind === "continuous" && d.numbers && Number.isFinite(d.numbers[i])) {
    out.push([legend.title || "color", fmtNumber(d.numbers[i], 4), "atl-tip-num", chip]);
  }
  const symbols = (spec as EventsLayerSpec).symbol?.legend;
  if (symbols && d.symbol) {
    const name = SYMBOLS[d.symbol[i]];
    const items = symbols.items.filter((it) => it.symbol === name);
    if (items.length === 1 && symbols.title !== legend?.title) out.push([symbols.title || "symbol", items[0].label]);
  }
  return out;
}

/** A mark's index as Python knows it (a window's events and a level's bars are some of the
 * layer's), or −1: a bin of more than one event, short bars merged. */
export function pythonIndex(view: TimelineView, h: Hit): number {
  if (h.bin) {
    const d = view.layers[h.layer]?.detail?.shown?.data;
    return d && d.n[h.index] === 1 ? d.top[h.index] : -1;
  }
  if (h.val) return view.values[h.layer].globalIndex(h.index);
  if (h.bar) return view.bars[h.layer].data.kind[h.index] === KIND_MERGED ? -1 : view.bars[h.layer].globalIndex(h.index);
  return globalIndex(view.layers[h.layer], h.index);
}

/** The rows the browser has for a mark, the first its text or lane: times as precise as the
 * view tells apart (a tooltip), or with `exact` every digit and one state, not every lane's
 * (the card). Null: the mark is gone. */
export function markRows(view: TimelineView, h: Hit, exact: boolean): TipRow[] | null {
  const spec = specOf(view, h);
  if (!spec || !view.axis || !view.spec) return null;
  const bins = h.bin ? view.layers[h.layer]?.detail?.shown : null;
  if (h.bin && !bins) return null;
  // times as precise as the view tells apart (on the Order scale: all of it)
  const px = !exact && view.xscale === "time" ? view.camera.span / Math.max(1, view.plot().w) : 0;
  const near = (x: number) => view.axis!.formatNear(x, px);
  const span = (dx: number) => (exact ? view.axis!.formatMeasureExact(dx) : view.axis!.formatMeasure(dx));
  const names = view.spec.lanes.show_names !== false;
  const laneName = (l: number) => view.spec!.lanes.names[l] ?? "";
  const laneKey = view.spec.lanes.title || "lane";
  /** The first line: the mark's text, else its lane (then not a row of its own). */
  let title = "";
  const titled = (text: string | undefined, lane: number) => {
    if (text) {
      title = text;
      if (names) rows.push([laneKey, laneName(lane)]);
    } else if (names) title = laneName(lane);
  };
  const rows: TipRow[] = [];
  /** The mark's lane, for its day (fold="day"). */
  let markLane = -1;
  if (view.layers.length + view.bars.length + view.values.length > 1) rows.push(["layer", spec.name]);
  if (h.bar && view.bars[h.layer].data.states && !exact) rows.push(...statesAt(view, h));
  if (bins) {
    const d = bins.data;
    const i = h.index;
    const order = d.scale === "order";
    const time = (x: number) => (order ? (view.seq?.count ? view.seq.time(Math.round(x)) : NaN) : x);
    markLane = d.lane[i];
    if (names) rows.push([laneKey, laneName(d.lane[i])]);
    if (d.n[i] === 1) {
      if ((spec as EventsLayerSpec).has_time && !Number.isNaN(time(d.lo[i]))) rows.push(["time", near(time(d.lo[i]))]);
      if (order) rows.push(["order", `#${fmtNumber(d.lo[i] + 1)}`]);
    } else {
      rows.push(["events", fmtNumber(d.n[i]), "atl-tip-num"]);
      if ((spec as EventsLayerSpec).has_time && !Number.isNaN(time(d.lo[i]))) {
        rows.push(["from", near(time(d.lo[i]))]);
        rows.push(["to", near(time(d.hi[i]))]);
      }
      if (order) rows.push(["order", `#${fmtNumber(d.lo[i] + 1)} – #${fmtNumber(d.hi[i] + 1)}`]);
    }
  } else if (h.val) {
    const v = view.values[h.layer];
    const d = v.data;
    markLane = v.laneOf(h.index);
    titled(undefined, markLane);
    if (!names) rows.push([laneKey, laneName(v.laneOf(h.index))]);
    const series = v.seriesOf(h.index);
    if (series) rows.push([d.spec.series_title || "series", series]);
    rows.push(["time", near(d.time[h.index])]);
    rows.push(["value", fmtNumber(d.value[h.index], exact ? 15 : 6), "atl-tip-num"]);
  } else if (h.bar && view.bars[h.layer].data.kind[h.index] === KIND_MERGED) {
    // short bars merged (a layer sent as levels)
    const d = view.bars[h.layer].data;
    const i = h.index;
    markLane = d.lane[i];
    if (!d.states) rows.push([laneKey, laneName(d.lane[i])]);
    rows.push(["bars", fmtNumber(d.n ? d.n[i] : 1), "atl-tip-num"]);
    rows.push(["from", near(d.start[i])], ["to", near(d.end[i])]);
    if (view.xscale === "order") rows.push(["order", `#${fmtNumber(d.rankStart[i] + 1)} – #${fmtNumber(d.rankEnd[i] + 1)}`]);
  } else if (h.bar) {
    const d = view.bars[h.layer].data;
    const i = h.index;
    markLane = d.lane[i];
    // (a states layer's rows above name the lanes; on the card, its state is on top)
    if (!d.states) titled(d.text?.[i], d.lane[i]);
    else if (exact) titled(d.states[i], d.lane[i]);
    if (d.kind[i] === 1) rows.push(["at", near(d.start[i])], ["", "milestone"]);
    else {
      rows.push(["start", near(d.start[i])]);
      rows.push(["end", d.kind[i] === 2 ? "open (not ended)" : near(d.end[i])]);
      if (d.kind[i] !== 2) rows.push(["duration", span(view.axis!.elapsed(d.start[i], d.end[i])), "atl-tip-num"]);
    }
    if (d.progress && d.progress[i] >= 0) rows.push(["progress", `${Math.round(d.progress[i] * 100)}%`, "atl-tip-num"]);
    rows.push(...planRows(view, d, i, near, span));
    if (d.states && d.text?.[i] && d.text[i] !== d.states[i]) rows.push(["text", d.text[i]]);
    if (!d.states) rows.push(...encoded(d.spec, d, i));
  } else {
    const d = view.layers[h.layer].data;
    const i = h.index;
    markLane = d.lane[i];
    titled(d.text?.[i], d.lane[i]);
    if (d.spec.has_time) rows.push(["time", near(d.time[i])]);
    if (view.xscale === "order" || !d.spec.has_time) rows.push(["order", `#${fmtNumber(d.rank[i] + 1)}`]);
    rows.push(...encoded(d.spec, d, i));
  }
  // fold="day": the times are of day; the day is the group the mark is in
  const day = view.axis.clock ? groupOf(view, markLane) : "";
  if (day) rows.unshift(["day", day]);
  if (title) rows.unshift(["", title, "atl-tip-title"]);
  return rows;
}

/** A bar's plan (baseline_start/end, deadline): when it was planned, how far it slipped,
 * its deadline and how late it ends. */
function planRows(view: TimelineView, d: BarsData, i: number, near: (x: number) => string, span: (dx: number) => string): TipRow[] {
  const rows: TipRow[] = [];
  const axis = view.axis!;
  const a = d.baseline ? d.baseline[2 * i] : NaN;
  const b = d.baseline ? d.baseline[2 * i + 1] : NaN;
  if (!Number.isNaN(a)) rows.push(["planned start", near(a)]);
  if (!Number.isNaN(b)) rows.push(["planned end", near(b)]);
  if (!Number.isNaN(b) && d.kind[i] !== KIND_OPEN) {
    const slip = axis.elapsed(b, d.end[i]);
    if (slip !== 0) rows.push([slip > 0 ? "ends later" : "ends earlier", span(Math.abs(slip)), "atl-tip-num"]);
  }
  const due = d.deadline ? d.deadline[i] : NaN;
  if (!Number.isNaN(due)) {
    rows.push(["deadline", near(due)]);
    if (d.end[i] > due) rows.push(["late by", span(axis.elapsed(due, d.end[i])), "atl-tip-num"]);
  }
  return rows;
}

/** The name of the group a lane is in (its header's), or "". */
export function groupOf(view: TimelineView, lane: number): string {
  const headers = view.spec?.lanes.tree?.header;
  if (!headers || lane < 0) return "";
  let at = -1;
  for (const h of headers) {
    if (h > lane) break;
    at = h;
  }
  return at >= 0 ? (view.spec!.lanes.names[at] ?? "") : "";
}

/** The rows with what Python sent (`extra`) added: a row Python sends that the rows have
 * already (a color's column) is not said twice, its text (exact) going beside the chip; a
 * template's text after a gap. */
export function withExtra(rows: TipRow[], extra: string[][]): TipRow[] {
  const said = new Set(rows.filter((r) => r[3] || (r[0] && r[2] !== "atl-tip-title")).map((r) => r[0]));
  const shown = rows.map((r): TipRow => {
    const exact = r[3] ? extra.find((e) => e[0] === r[0]) : undefined;
    return exact ? [r[0], exact[1], exact[2], r[3]] : r;
  });
  const more = extra.filter((r) => !r[0] || !said.has(r[0])) as TipRow[];
  if (more.length && !more[0][0]) more.unshift(["", "", "atl-tip-gap"]); // a template's text
  return [...shown, ...more];
}

export function showTooltip(view: TimelineView): void {
  const h = view.hovered;
  const spec = h ? specOf(view, h) : undefined;
  if (!h || !spec || !view.pointer || !view.spec || !spec.hover || view.card?.key === cardKey(h)) return hideTooltip(view);
  const rows = markRows(view, h, false);
  if (!rows) return hideTooltip(view);
  const bins = h.bin ? view.layers[h.layer]?.detail?.shown : null;
  const key = bins ? `n${h.layer}:${h.index}:${bins.data.spec.lo.id}` : cardKey(h);
  // the same mark again (a states tooltip follows the pointer): what Python sent stays
  const again = key === view.tooltipKey;
  view.tooltipKey = key;
  if (!again) view.tooltipExtra = [];
  const render = (extra: string[][]) => {
    if (view.tooltipKey !== key) return;
    view.tooltipExtra = extra;
    const shown = withExtra(rows, extra);
    view.tooltip.replaceChildren(...shown.map(tipRow));
    placeTooltip(view);
    view.tipShown?.(shown); // the keyboard's mark: said as shown
  };
  render(view.tooltipExtra);
  view.tooltip.classList.add("atl-show");
  if (again) return;
  /** Tooltip columns Python has for this hit, if any. */
  let extra: (() => Promise<string[][]>) | null = null;
  if (bins && bins.data.n[h.index] > 1) {
    const d = bins.data;
    const i = h.index;
    const range: [number, number] = [d.lo[i], d.hi[i]];
    if (view.layers[h.layer].detail!.levels.categories && view.callbacks.onBinTooltip) extra = () => view.callbacks.onBinTooltip!(spec.name, d.scale, d.lane[i], range);
  } else if (spec.tooltip.length && view.callbacks.onTooltip) {
    const index = pythonIndex(view, h);
    if (index >= 0) extra = () => view.callbacks.onTooltip!(spec.name, index);
  }
  if (extra) extra().then(render, () => {});
}

/** A key for a mark: the same while it is the same mark of the same data. */
export function cardKey(h: Hit): string {
  return `${h.val ? "v" : h.bar ? "b" : h.bin ? "n" : "e"}${h.layer}:${h.index}`;
}

/** A states layer's tooltip: the time at the pointer, and every lane's state then (the
 * hovered lane's marked), so lanes compare at one moment; at most STATE_TIP_LANES lanes,
 * those around the hovered one. Under them, the hovered state's own rows. */
export function statesAt(view: TimelineView, h: Hit): TipRow[] {
  const b = view.bars[h.layer];
  const d = b.data;
  const sequence = view.xscale === "order";
  const x = view.pointer ? view.camera.fromPx(view.pointer.x - view.plot().x) : d.start[h.index];
  const rows: TipRow[] = [];
  if (!sequence && view.axis) rows.push(["time", view.axis.formatNear(x, view.camera.span / Math.max(1, view.plot().w))]);
  const lanes = [...view.laneAt].filter((l) => l + 1 < d.laneStarts.length && d.laneStarts[l + 1] > d.laneStarts[l]);
  const here = lanes.indexOf(d.lane[h.index]);
  const from = Math.max(0, Math.min(here - (STATE_TIP_LANES >> 1), lanes.length - STATE_TIP_LANES));
  const shown = lanes.slice(from, from + STATE_TIP_LANES);
  if (from > 0) rows.push(["", `… ${fmtNumber(from)} lanes above`]);
  for (const l of shown) {
    const i = b.at(x, l, sequence);
    const state = i >= 0 ? d.states![i] : "–";
    rows.push([view.spec!.lanes.names[l] ?? "", state, l === d.lane[h.index] ? "atl-tip-here" : undefined]);
  }
  const below = lanes.length - from - shown.length;
  if (below > 0) rows.push(["", `… ${fmtNumber(below)} lanes below`]);
  rows.push(["", "", "atl-tip-gap"]);
  return rows;
}

/** A tooltip of rows of name and value (a measure's), under key `key`. */
export function showRows(view: TimelineView, key: string, rows: string[][]): void {
  if (view.tooltipKey === key) return placeTooltip(view);
  view.tooltipKey = key;
  clearTimeout(view.tipTimer);
  view.tipTimer = undefined;
  view.tooltip.replaceChildren(...rows.map(([k, v]) => tipRow([k, v])));
  view.tooltip.classList.add("atl-show");
  placeTooltip(view);
}

export function placeTooltip(view: TimelineView): void {
  if (!view.pointer) return;
  const tw = view.tooltip.offsetWidth;
  const th = view.tooltip.offsetHeight;
  let x = view.pointer.x + 14;
  let y = view.pointer.y + 14;
  if (x + tw > view.width - 4) x = view.pointer.x - tw - 14;
  if (y + th > view.height - 4) y = view.pointer.y - th - 14;
  view.tooltip.style.transform = `translate(${Math.max(4, x)}px, ${Math.max(4, y)}px)`;
}
