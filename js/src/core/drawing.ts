// The front canvas: the time axis, lane names and bands' text, labels, stems and their
// boxes, gaps, value scales, the hover ring and the zoom or selection box.

import { dimmedAt, hiddenAt } from "./hiding";
import { type BarView, DIM_TEXT } from "./bars";
import { FLAG_SELECTED } from "./renderers/renderer";
import { clusterHidden, IMAGE_LINES, levelOffset, levelsFor, NO_IMAGE, placeStems, type StemItem, type StemPlaced, type StemShape, wrapText } from "./stems";
import type { ValueView } from "./values";
import { lowerBound, parseHex, upperBound } from "./scene";
import { fmtNumber, TimeAxis } from "./time";
import { type Box, ellipsize, fillTabular, tabularWidth, GAP_PX, isStems, LABEL_BUDGET, lowerBoundBy, MIN_BOX } from "./common";
import * as folding from "./folding";
import type { TimelineView } from "./view";

/** The other views' pointer: a dashed line across the lanes. */
export function drawLinkedCursor(view: TimelineView, ctx: CanvasRenderingContext2D, plot: { x: number; y: number; w: number; h: number }): void {
  if (view.linkedCursor === null) return;
  const x = Math.round(plot.x + view.camera.toPx(view.xAt(view.linkedCursor))) + 0.5;
  if (x < plot.x || x > plot.x + plot.w) return;
  ctx.save();
  ctx.strokeStyle = view.theme.muted;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(x, plot.y);
  ctx.lineTo(x, plot.y + plot.h);
  ctx.stroke();
  ctx.restore();
}

export function drawAxis(view: TimelineView, ctx: CanvasRenderingContext2D, plot: { x: number; y: number; w: number; h: number }, ticks: ReturnType<TimeAxis["ticks"]>): void {
  for (const band of view.axisBands(plot)) drawAxisBand(view, ctx, plot, ticks, band);
}

/** Where an axis band's parts go (Axis.position): above the lanes its line is at its
 * bottom, the tick labels over it and the context row at the top; below the lanes, the
 * same mirrored. */
export function axisRows(view: TimelineView, band: { y: number; h: number; below: boolean }): { line: number; tick0: number; tick1: number; label: number; context: number; mark: number } {
  const { y, h } = band;
  const fs = view.fs;
  const markH = Math.round(fs * 1.17);
  if (!band.below) return { line: y + h - 0.5, tick0: y + h - 5, tick1: y + h, label: y + h - Math.round(fs * 0.75), context: y + Math.round(fs * 1.25), mark: y + 4 };
  return { line: y + 0.5, tick0: y, tick1: y + 5, label: y + 5 + Math.round(fs * 1.05), context: y + h - Math.round(fs * 0.45), mark: y + h - 4 - markH };
}

function drawAxisBand(view: TimelineView, ctx: CanvasRenderingContext2D, plot: { x: number; y: number; w: number; h: number }, ticks: ReturnType<TimeAxis["ticks"]>, band: { y: number; h: number; below: boolean }): void {
  const rows = axisRows(view, band);
  ctx.save();
  ctx.fillStyle = view.theme.bg;
  ctx.fillRect(0, band.y, view.width, band.h);
  ctx.strokeStyle = view.theme.muted;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(plot.x, rows.line);
  ctx.lineTo(plot.x + plot.w, rows.line);
  ctx.stroke();
  ctx.beginPath();
  ctx.rect(plot.x, band.y, plot.w, band.h);
  ctx.clip();
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "center";
  ctx.beginPath();
  let lastEnd = -Infinity;
  // a tick at a larger unit's start (midnight, the 1st, January) stands out: in the text
  // color and medium weight; the others are muted
  const larger = new Set(ticks.context.map((c) => c.x));
  for (const t of ticks.minor) {
    const x = plot.x + view.camera.toPx(t.x);
    ctx.moveTo(Math.round(x) + 0.5, rows.tick0);
    ctx.lineTo(Math.round(x) + 0.5, rows.tick1);
    const major = larger.has(t.x);
    ctx.font = major ? `500 ${Math.max(6, view.fs - 1)}px ${view.theme.font}` : view.font(-1);
    const w = tabularWidth(ctx, t.label);
    // a label is shown whole: at the edges it moves inward, as long as it still covers its
    // tick; a tick off the plot gets no label
    if (x < plot.x || x > plot.x + plot.w) continue;
    const cx = Math.min(plot.x + plot.w - w / 2, Math.max(plot.x + w / 2, x));
    if (cx - w / 2 > lastEnd + 6) {
      ctx.fillStyle = major ? view.theme.text : view.theme.muted;
      fillTabular(ctx, t.label, cx, rows.label);
      lastEnd = cx + w / 2;
    }
  }
  ctx.strokeStyle = view.theme.muted;
  ctx.stroke();
  // context row: boundaries, and the unit of the left edge pinned there
  ctx.font = view.font(-1);
  ctx.fillStyle = view.theme.muted;
  ctx.textAlign = "left";
  const y = rows.context;
  let pinnedEnd = plot.x + 4 + tabularWidth(ctx, ticks.pinned);
  const firstBoundary = ticks.context.length ? plot.x + view.camera.toPx(ticks.context[0].x) : Infinity;
  if (ticks.pinned && firstBoundary > pinnedEnd + 8) fillTabular(ctx, ticks.pinned, plot.x + 4, y);
  else pinnedEnd = -Infinity;
  for (const c of ticks.context) {
    const x = plot.x + view.camera.toPx(c.x);
    ctx.fillRect(Math.round(x), rows.mark, 1, Math.round(view.fs * 1.17));
    // whole or not at all: "Nove" at the right edge reads as a word of its own
    if (x + 4 + tabularWidth(ctx, c.label) <= plot.x + plot.w) fillTabular(ctx, c.label, x + 4, y);
  }
  ctx.restore();
}

/** The distance between the lines of a wrapped lane name (px). */
export function nameLineHeight(fs: number): number {
  return Math.round(fs * 1.25);
}

/** A lane's name in lines no wider than ``room`` (Lanes.wrap): as many as the lane has room
 * for, the last ending in "…" when text is left over. */
export function laneLines(view: TimelineView, ctx: CanvasRenderingContext2D, name: string, room: number, row: number): string[] {
  const most = Math.max(1, Math.floor((view.rowH(row) - 2) / nameLineHeight(view.fs)));
  return linesOf(name, room, most, view.spec!.lanes.layout?.wrap === true, (s) => ctx.measureText(s).width);
}

/** A lane's name in at most ``most`` lines no wider than ``room`` (image.py's lane_lines):
 * its own lines (Lanes.label), each wrapped at spaces (Lanes.wrap) or cut; the last ends in
 * "…" when text is left over. */
export function linesOf(name: string, room: number, most: number, wrap: boolean, measure: (s: string) => number): string[] {
  const parts = name.split("\n");
  const out: string[] = [];
  let i = 0;
  for (; i < parts.length && out.length < most; i++) {
    if (wrap) out.push(...wrapText(parts[i], room, most - out.length, measure));
    else out.push(measure(parts[i]) <= room ? parts[i] : wrapText(parts[i], room, 1, measure)[0]);
  }
  if (i < parts.length && !out[out.length - 1].endsWith("…")) {
    let line = out[out.length - 1];
    while (line && measure(line + "…") > room) line = line.slice(0, -1);
    out[out.length - 1] = line.trimEnd() + "…";
  }
  return out;
}

/** Lines of text centered on ``y``, ``lineH`` apart. */
function fillLines(ctx: CanvasRenderingContext2D, lines: string[], x: number, y: number, lineH: number): void {
  const top = y - ((lines.length - 1) * lineH) / 2;
  lines.forEach((line, i) => ctx.fillText(line, x, top + i * lineH));
}

export function drawLanes(view: TimelineView, ctx: CanvasRenderingContext2D, plot: { x: number; y: number; w: number; h: number }, laneTop: number, l0: number, l1: number): void {
  if (view.spec!.lanes.show_names === false) return;
  // Lanes.label of several lines: the names' column draws those
  const names = view.spec!.lanes.labels ?? view.spec!.lanes.names;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, plot.y, plot.x, plot.h);
  ctx.clip();
  ctx.font = view.font(0);
  ctx.fillStyle = view.theme.text;
  ctx.textBaseline = "middle";
  ctx.textAlign = "right";
  const tree = view.spec!.lanes.tree;
  const tri = Math.max(3, Math.round(view.fs * 0.32));
  // Lanes.wrap: long names on as many lines as the lane has room for
  const wrap = view.spec!.lanes.layout?.wrap === true;
  const lineH = nameLineHeight(view.fs);
  for (const r of view.rowsIn(l0, l1)) {
    const l = view.laneAt[r];
    const y = laneTop + view.rowMid(r);
    if (!tree || l >= tree.depth.length) {
      ctx.font = view.font(0);
      ctx.textAlign = "right";
      // a pinned lane's name leaves room for its pin
      const room = plot.x - 12 - (r < view.pinnedRows ? PIN_ROOM : 0);
      if (wrap || names[l].includes("\n")) fillLines(ctx, laneLines(view, ctx, names[l], room, r), plot.x - 8, y, lineH);
      else ctx.fillText(ellipsize(ctx, names[l], room), plot.x - 8, y);
      continue;
    }
    // a tree: names indented by depth, a triangle to fold the lanes under them
    const x = folding.treeIndent(view, tree.depth[l]);
    if (tree.size[l] > 1) {
      const cx = x - Math.round(view.fs * 0.6);
      ctx.beginPath();
      if (view.open[l]) {
        ctx.moveTo(cx - tri, y - tri * 0.6);
        ctx.lineTo(cx + tri, y - tri * 0.6);
        ctx.lineTo(cx, y + tri * 0.8);
      } else {
        ctx.moveTo(cx - tri * 0.6, y - tri);
        ctx.lineTo(cx + tri * 0.8, y);
        ctx.lineTo(cx - tri * 0.6, y + tri);
      }
      ctx.closePath();
      ctx.fillStyle = view.theme.muted;
      ctx.fill();
      ctx.fillStyle = view.theme.text;
    }
    ctx.textAlign = "left";
    const header = folding.headerSet(view)?.has(l) ?? false;
    ctx.font = header ? `600 ${view.fs}px ${view.theme.font}` : view.font(0);
    const room = plot.x - 8 - x;
    if ((wrap || names[l].includes("\n")) && !header) {
      const lines = laneLines(view, ctx, names[l], room, r);
      if (lines.length > 1) {
        fillLines(ctx, lines, x, y, lineH);
        continue;
      }
    }
    let name = ellipsize(ctx, names[l], room);
    if (!view.open[l] && tree.size[l] > 1) {
      // folded: how many lanes it hides, when there is room
      const more = ` +${fmtNumber(tree.size[l] - 1)}`;
      if (ctx.measureText(name + more).width <= room && name === names[l]) {
        ctx.fillText(name, x, y);
        ctx.fillStyle = view.theme.muted;
        ctx.fillText(more, x + ctx.measureText(name).width, y);
        ctx.fillStyle = view.theme.text;
        continue;
      }
      name = ellipsize(ctx, names[l], room);
    }
    ctx.fillText(name, x, y);
  }
  ctx.restore();
  if (view.spec!.lanes.title) {
    ctx.save();
    ctx.font = view.font(-1);
    ctx.fillStyle = view.theme.muted;
    ctx.textAlign = "right";
    const band = view.axisBands(plot)[0];
    const y = band ? axisRows(view, band).label : view.axisH - Math.round(view.fs * 0.75);
    ctx.fillText(ellipsize(ctx, view.spec!.lanes.title, plot.x - 12), plot.x - 8, y);
    ctx.restore();
  }
  // a scroll hint when lanes do not fit
  const total = view.rowsH();
  if (total > plot.h + 1) {
    const frac = plot.h / total;
    const top = plot.y + (view.scrollY / total) * plot.h;
    ctx.fillStyle = view.theme.grid;
    ctx.fillRect(view.width - 5, plot.y, 3, plot.h);
    ctx.fillStyle = view.theme.muted;
    ctx.fillRect(view.width - 5, top, 3, Math.max(12, frac * plot.h));
  }
}

export function drawLabels(view: TimelineView, ctx: CanvasRenderingContext2D, plot: { x: number; y: number; w: number; h: number }, laneTop: number): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(plot.x, plot.y, plot.w, plot.h);
  ctx.clip();
  ctx.font = view.font(-1);
  ctx.textBaseline = "middle";
  ctx.fillStyle = view.theme.text;
  ctx.strokeStyle = view.theme.bg;
  ctx.lineWidth = 3;
  ctx.lineJoin = "round";
  for (const l of view.layers) {
    if (isStems(l) && view.stemsFit.get(l) !== false) continue; // in boxes on stems
    const text = l.data.text;
    if (!text) continue;
    const vis = l.draw.visible;
    const order = Array.from(vis.subarray(0, l.draw.visibleCount));
    const imp = l.data.importance;
    if (imp) order.sort((a, b) => imp[b] - imp[a] || l.xs[a] - l.xs[b]);
    const taken: [number, number, number, number][] = [];
    for (const i of order) {
      const label = text[i];
      if (!label) continue;
      const x = plot.x + l.xs[i] + l.data.size[i] / 2 + 3;
      const y = laneTop + view.rowMid(view.slot[l.data.lane[i]]) + l.draw.dy.data[i];
      const w = ctx.measureText(label).width;
      const half = view.fs / 2;
      const box: [number, number, number, number] = [x, y - half, x + w, y + half];
      if (taken.some((t) => box[0] < t[2] + 2 && box[2] + 2 > t[0] && box[1] < t[3] && box[3] > t[1])) continue;
      taken.push(box);
      ctx.globalAlpha = dimmedAt(l.data.hide, l.data.codes, i) ? DIM_TEXT : 1;
      ctx.strokeText(label, x, y);
      ctx.fillText(label, x, y);
      ctx.globalAlpha = 1;
      if (taken.length > LABEL_BUDGET) break;
    }
  }
  ctx.restore();
}

/**
 * The long gaps to show (Order scale; skip='s breaks on the Time scale): the longest first, their break marks at least
 * GAP_PX apart; a label (the time the gap skips) only where it fits in the axis' top row,
 * right of the pinned "from …" label and apart from the other labels.
 */
export function visibleGaps(view: TimelineView, ctx: CanvasRenderingContext2D, plot: { x: number; y: number; w: number; h: number }, pinned: string): { x: number; label: string | null }[] {
  // the Order scale's gaps, or on the Time scale the breaks of skipped time (skip=)
  const gaps = view.xscale === "order" ? view.gaps : view.breaks;
  if (!gaps.length || !view.axis) return [];
  const i0 = lowerBoundBy(gaps, view.camera.left);
  const candidates: { x: number; span: number }[] = [];
  for (let k = i0; k < gaps.length && gaps[k].at <= view.camera.right; k++) {
    const x = plot.x + view.camera.toPx(gaps[k].at);
    if (x > plot.x + 4 && x < plot.x + plot.w - 4) candidates.push({ x, span: gaps[k].span });
  }
  candidates.sort((a, b) => b.span - a.span);
  ctx.save();
  ctx.font = view.font(-1);
  const labelsFrom = pinned ? plot.x + 4 + ctx.measureText(pinned).width + 12 : plot.x;
  const shown: { x: number; label: string | null }[] = [];
  const labeled: [number, number][] = [];
  for (const c of candidates) {
    if (shown.some((g) => Math.abs(g.x - c.x) < GAP_PX)) continue;
    // skip='s breaks are not labeled: their row holds the dates
    const text = view.xscale === "order" ? view.axis.formatSpan(c.span) : "";
    const half = ctx.measureText(text).width / 2 + 4;
    const fits = !!text && c.x - half >= labelsFrom && c.x + half <= plot.x + plot.w && !labeled.some(([a, b]) => c.x - half < b && c.x + half > a);
    if (fits) labeled.push([c.x - half, c.x + half]);
    shown.push({ x: c.x, label: fits ? text : null });
    if (shown.length >= 60) break;
  }
  ctx.restore();
  return shown;
}

/** Break marks on the axis line, and the gaps' labels in the axis' top row. */
export function drawGaps(view: TimelineView, ctx: CanvasRenderingContext2D, plot: { x: number; y: number; w: number; h: number }, gaps: { x: number; label: string | null }[]): void {
  const bands = view.axisBands(plot);
  for (const band of bands) {
    const rows = axisRows(view, band);
    ctx.save();
    ctx.beginPath();
    ctx.rect(plot.x, band.y - 4, plot.w, band.h + 8);
    ctx.clip();
    ctx.strokeStyle = view.theme.muted;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    const y = band.below ? band.y + 1 : band.y + band.h - 1;
    for (const { x } of gaps) {
      ctx.moveTo(x - 4, y + 3);
      ctx.lineTo(x - 1, y - 3);
      ctx.moveTo(x + 1, y + 3);
      ctx.lineTo(x + 4, y - 3);
    }
    ctx.stroke();
    // the gaps' labels in the context row of the first band
    if (band === bands[0]) {
      ctx.font = view.font(-1);
      ctx.textAlign = "center";
      ctx.fillStyle = view.theme.muted;
      for (const g of gaps) if (g.label) ctx.fillText(g.label, g.x, rows.context);
    }
    ctx.restore();
  }
}

/** A zoom range (a band in the text color) or a selection (dashed, in the selection color). */
export function drawBox(view: TimelineView, ctx: CanvasRenderingContext2D, plot: { x: number; y: number; w: number; h: number }, b: Box): void {
  const x0 = Math.max(plot.x, Math.min(b.x0, b.x1));
  const x1 = Math.min(plot.x + plot.w, Math.max(b.x0, b.x1));
  ctx.save();
  if (b.kind === "select") {
    const y0 = Math.max(plot.y, Math.min(b.y0, b.y1));
    const y1 = Math.min(plot.y + plot.h, Math.max(b.y0, b.y1));
    ctx.strokeStyle = view.theme.select;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(Math.round(x0) + 0.5, Math.round(y0) + 0.5, x1 - x0, y1 - y0);
  } else {
    const color = b.kind === "range-select" ? view.theme.select : view.theme.text;
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.08;
    ctx.fillRect(x0, 0, x1 - x0, plot.y + plot.h);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = color;
    ctx.beginPath();
    for (const x of [x0, x1]) {
      ctx.moveTo(Math.round(x) + 0.5, 0);
      ctx.lineTo(Math.round(x) + 0.5, plot.y + plot.h);
    }
    ctx.stroke();
    if (view.axis && x1 - x0 >= MIN_BOX) {
      // how long the range is
      const [t0, t1] = [view.camera.fromPx(x0 - plot.x), view.camera.fromPx(x1 - plot.x)];
      const label = view.xscale === "order" ? `${fmtNumber(Math.round(t1 - t0))} events` : view.axis.formatSpan(view.axis.elapsed(t0, t1));
      ctx.font = view.font(-1);
      ctx.textAlign = "center";
      ctx.fillStyle = view.theme.bg;
      const w = ctx.measureText(label).width + 8;
      const cx = (x0 + x1) / 2;
      ctx.fillRect(cx - w / 2, plot.y + 4, w, view.fs + 5);
      ctx.fillStyle = color;
      ctx.fillText(label, cx, plot.y + 4 + view.fs);
    }
  }
  ctx.restore();
}

/**
 * The text of stems layers in boxes above and below their lanes' lines, joined to the events
 * by stems in their color; no stem passes behind a box. Laid out again when the zoom, lane
 * height or text changes, over three view widths so panning keeps the boxes where they are.
 * Events without room for a box are counted in badges ("+N") that zoom in when clicked.
 */
export function drawStems(view: TimelineView, ctx: CanvasRenderingContext2D, plot: { x: number; y: number; w: number; h: number }, laneTop: number, l0: number, l1: number): void {
  view.stemHits = [];
  view.badgeHits = [];
  const cam = view.camera;
  const bg = parseHex(view.theme.bg);
  const ink = parseHex(view.theme.text);
  view.layers.forEach((l, li) => {
    if (!isStems(l) || !l.data.text) return;
    const text = l.data.text;
    const spec = l.data.spec;
    const shape: StemShape = spec.stem_shape === "curved" ? "curved" : "straight";
    const lineH = Math.round(view.fs * 1.3);
    const padX = 9;
    const padY = 5;
    const gap = 7;
    let markR = 2;
    for (let i = 0; i < Math.min(l.data.count, 1000); i++) markR = Math.max(markR, l.data.size[i] / 2);
    // curved stems bend in the band between the line and the first level: give it room
    const start = markR + (shape === "curved" ? 26 : 12);
    const titleFont = `500 ${Math.max(6, view.fs - 1)}px ${view.theme.font}`;
    const timeFont = `500 ${Math.max(6, view.fs - 2.5)}px ${view.theme.font}`;
    const badgeFont = `600 ${Math.max(6, view.fs - 2)}px ${view.theme.font}`;
    // the widest a box gets: label_width, or 16 × the text size; 0: no limit
    const maxW = spec.label_width === 0 ? Infinity : spec.label_width ?? 16 * view.fs;
    // images (image=): a square at a box's left, IMAGE_LINES lines high; a layer with any
    // makes all its boxes that high
    const pictures = l.data.image;
    const thumb = IMAGE_LINES * lineH;
    const hasImage = (i: number) => pictures !== null && pictures[i] !== NO_IMAGE;
    const anyImage = pictures !== null && pictures.some((v) => v !== NO_IMAGE);
    const src = view.xsrc(l);
    // (and what the layer hides: a hidden event has no box)
    const key = [cam.scale, view.laneH, view.rowsVersion, view.fs, view.xscale, shape, maxW, view.laneAt.length, l0, l1, l.data.hide.version].join(":");
    let cache = view.stemCache.get(l);
    if (!cache || cache.key !== key || cam.left < cache.a || cam.right > cache.b) {
      const span = cam.span;
      const a = cam.left - span;
      const b = cam.right + span;
      const rows = new Map<number, { text: string; head: boolean }[]>();
      const perRow = new Map<number, StemItem[]>();
      const starts = l.data.laneStarts;
      const measure = (font: string) => (t: string) => {
        ctx.font = font;
        return ctx.measureText(t).width;
      };
      let most = 1;
      for (let r = Math.max(0, l0 - 1); r <= l1 + 1 && r < view.laneAt.length; r++) {
        const lane = view.laneAt[r];
        if (lane + 1 >= starts.length) continue;
        const i0 = lowerBound(src, a, starts[lane], starts[lane + 1]);
        const i1 = upperBound(src, b, i0, starts[lane + 1]);
        const items: StemItem[] = [];
        for (let i = i0; i < i1; i++) {
          if (!text[i] || hiddenAt(l.data.hide, l.data.codes, i, l.data.numbers)) continue;
          // a first line of two or more is the box's head (e.g. the time); the rest is the
          // title, wrapped to at most two lines within the box's width
          const parts = text[i].split("\n");
          const head = parts.length > 1 ? parts[0] : null;
          const body = (head === null ? parts : parts.slice(1)).join(" ");
          const inner = maxW - 2 * padX;
          const lines = [
            ...(head === null ? [] : wrapText(head, inner, 1, measure(timeFont)).map((t) => ({ text: t, head: true }))),
            ...wrapText(body, inner, 2, measure(titleFont)).map((t) => ({ text: t, head: false })),
          ];
          rows.set(i, lines);
          most = Math.max(most, lines.length);
          const w = Math.max(...lines.map((ln) => measure(ln.head ? timeFont : titleFont)(ln.text)));
          const img = hasImage(i) ? thumb + padX : 0;
          items.push({ index: i, x: (src[i] - cam.left) * cam.scale, w: Math.ceil(w) + 2 * padX + img, importance: l.data.importance?.[i] ?? 0 });
        }
        perRow.set(r, items);
      }
      // one height for all boxes of the layer, so levels are rows; as many levels as fit
      // in each lane's own height
      const boxH = Math.max(most * lineH, anyImage ? thumb : 0) + 2 * padY;
      const levelsOf = (r: number) => levelsFor(view.rowH(r), boxH, gap, start);
      let levels = 0;
      for (const r of perRow.keys()) levels = Math.max(levels, levelsOf(r));
      const placed = new Map<number, StemPlaced[]>();
      const clusters = new Map<number, { n: number; a: number; b: number; row: number; px0: number; px1: number }>();
      const onLine: number[] = [];
      if (levels > 0) {
        // boxes may reach past the view (laid out wider than it), not past the data
        const ext = view.xscale === "order" ? [-0.5, (view.seq?.count ?? 1) - 0.5] : view.spec!.time.extent;
        const left = (Math.max(a, ext[0]) - cam.left) * cam.scale;
        const right = Math.max(left, (Math.min(b, ext[1]) - cam.left) * cam.scale);
        let badgeIndex = -1;
        for (const [r, items] of perRow) {
          const space = { levels: levelsOf(r), gap, inset: 12, left, right, shape };
          const first = placeStems(items, space);
          const boxed = new Set(first.map((p) => p.index));
          const hidden = items.filter((it) => !boxed.has(it.index));
          if (!hidden.length) {
            placed.set(r, first);
            continue;
          }
          // a badge per group of events without a box, placed after the boxes
          const badges: StemItem[] = [];
          const boxedXs = items.filter((it) => boxed.has(it.index)).map((it) => it.x);
          for (const c of clusterHidden(hidden, 48, boxedXs)) {
            const index = badgeIndex--;
            const label = `+${c.indices.length}`;
            const w = Math.ceil(measure(badgeFont)(label)) + 16;
            badges.push({ index, x: (c.x0 + c.x1) / 2, w, importance: -Infinity, badge: true });
            const xs = c.indices.map((i) => src[i]);
            clusters.set(index, { n: c.indices.length, a: Math.min(...xs), b: Math.max(...xs), row: r, px0: c.x0, px1: c.x1 });
          }
          const all = placeStems([...items, ...badges], space);
          placed.set(r, all);
          // badges that found no place go on the line, around their events
          const put = new Set(all.map((p) => p.index));
          for (const bdg of badges) if (!put.has(bdg.index)) onLine.push(bdg.index);
        }
      }
      view.stemsFit.set(l, levels > 0);
      cache = { key, left: cam.left, a, b, boxH, start, placed, rows, clusters, onLine };
      view.stemCache.set(l, cache);
    }
    if (!view.stemsFit.get(l)) return; // too little room: the text goes beside the marks
    const { boxH } = cache;
    const shift = (cache.left - cam.left) * cam.scale;
    ctx.save();
    ctx.beginPath();
    ctx.rect(plot.x, plot.y, plot.w, plot.h);
    ctx.clip();
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    const sf = l.draw.sf.data;
    const color = l.data.color;
    const muted = parseHex(view.theme.muted);
    const rgb = (i: number): number[] => (i < 0 ? muted : [color[4 * i], color[4 * i + 1], color[4 * i + 2]]);
    const css = (c: number[], alpha = 1) => `rgba(${c.map((v) => Math.round(v)).join(",")},${alpha})`;
    const mix = (x: number[], y: number[], t: number) => x.map((v, k) => v + (y[k] - v) * t);
    const shown: { p: StemPlaced; cy: number; x0: number; top: number }[] = [];
    for (const [r, boxes] of cache.placed) {
      if (r < l0 || r > l1) continue;
      const cy = laneTop + view.rowMid(r);
      for (const p of boxes) {
        const x0 = plot.x + p.x0 + shift;
        if (x0 > plot.x + plot.w || x0 + p.w < plot.x) continue;
        shown.push({ p, cy, x0, top: cy + levelOffset(p.level, boxH, gap, cache.start) - boxH / 2 });
      }
    }
    // the stems first, in their event's color (a badge's dashed, to the middle of its
    // events); no stem passes behind a box (corridors)
    ctx.lineCap = "round";
    // a dimmed event's stem and box (another category than the legend's in focus) are faint
    const faint = (i: number) => (ctx.globalAlpha = i >= 0 && dimmedAt(l.data.hide, l.data.codes, i) ? DIM_TEXT : 1);
    for (const { p, cy, top } of shown) {
      faint(p.index);
      const up = p.level > 0;
      const badge = p.index < 0;
      const x = plot.x + p.x + shift;
      const cx = plot.x + p.cx + shift;
      const y0 = cy + (up ? -markR - 2 : markR + 2);
      const badgeH = lineH + 4;
      const y1 = badge ? top + boxH / 2 + (up ? badgeH / 2 : -badgeH / 2) : up ? top + boxH : top;
      ctx.strokeStyle = css(rgb(p.index), badge ? 0.7 : 0.85);
      ctx.lineWidth = badge ? 1 : 1.4;
      ctx.setLineDash(badge ? [2, 3] : []);
      ctx.beginPath();
      ctx.moveTo(x, y0);
      if (Math.abs(cx - x) > 0.5) {
        // an S-curve in the band next to the line, then straight up (or down) to the box
        const bend = cy + (up ? -cache.start + 4 : cache.start - 4);
        const mid = (y0 + bend) / 2;
        ctx.bezierCurveTo(x, mid, cx, mid, cx, bend);
      }
      ctx.lineTo(cx, y1);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.setLineDash([]);
    // a ring around each event that has a box, so the dot stands off the line
    ctx.strokeStyle = view.theme.bg;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const { p, cy } of shown) {
      if (p.index < 0) continue;
      const x = plot.x + p.x + shift;
      ctx.moveTo(x + markR + 1, cy);
      ctx.arc(x, cy, markR + 1, 0, Math.PI * 2);
    }
    ctx.stroke();
    // the boxes: tinted with their event's color, a soft shadow, the time in that color
    for (const { p, x0, top } of shown) {
      const i = p.index;
      faint(i);
      if (i < 0) {
        // a badge: "+N" events without a box here; a click zooms in on them
        const c = cache.clusters.get(i);
        if (!c) continue;
        const badgeH = lineH + 4;
        const by = Math.round(top + boxH / 2 - badgeH / 2) + 0.5;
        const bx = Math.round(x0) + 0.5;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(bx, by, p.w, badgeH, badgeH / 2);
        else ctx.rect(bx, by, p.w, badgeH);
        ctx.fillStyle = css(mix(bg, muted, 0.12));
        ctx.fill();
        ctx.strokeStyle = css(mix(bg, muted, 0.5));
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.font = badgeFont;
        ctx.fillStyle = view.theme.muted;
        ctx.textAlign = "center";
        ctx.fillText(`+${c.n}`, x0 + p.w / 2, by + badgeH / 2);
        ctx.textAlign = "left";
        view.badgeHits.push({ x0, y0: by, x1: x0 + p.w, y1: by + badgeH, a: c.a, b: c.b, n: c.n });
        continue;
      }
      const c = rgb(i);
      const selected = (sf[4 * i + 1] & FLAG_SELECTED) !== 0;
      const hovered = view.hovered && !view.hovered.bar && !view.hovered.val && view.hovered.layer === li && view.hovered.index === i;
      const bx = Math.round(x0) + 0.5;
      const by = Math.round(top) + 0.5;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(bx, by, p.w, boxH, 6);
      else ctx.rect(bx, by, p.w, boxH);
      ctx.save();
      ctx.shadowColor = "rgba(15, 23, 42, 0.14)";
      ctx.shadowBlur = hovered ? 10 : 6;
      ctx.shadowOffsetY = 1.5;
      ctx.fillStyle = css(mix(bg, c, 0.09));
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = selected ? view.theme.select : hovered ? css(mix(c, ink, 0.3)) : css(mix(bg, c, 0.45));
      ctx.lineWidth = selected ? 2 : 1;
      ctx.stroke();
      // the image, cropped to a square (until it loads, or when it fails: a tinted square)
      let textX = x0 + padX;
      if (hasImage(i)) {
        const ix = Math.round(x0 + padX);
        const iy = Math.round(top + padY);
        const img = view.picture(l.data.imageSources[pictures![i]]);
        ctx.save();
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(ix, iy, thumb, thumb, 4);
        else ctx.rect(ix, iy, thumb, thumb);
        ctx.clip();
        if (img && img.naturalWidth && img.naturalHeight) {
          const s = Math.min(img.naturalWidth, img.naturalHeight);
          ctx.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, ix, iy, thumb, thumb);
        } else {
          ctx.fillStyle = css(mix(bg, c, 0.2));
          ctx.fill();
        }
        ctx.restore();
        textX += thumb + padX;
      }
      (cache.rows.get(i) ?? []).forEach((line, k) => {
        ctx.font = line.head ? timeFont : titleFont;
        ctx.fillStyle = line.head ? css(mix(c, ink, 0.35)) : view.theme.text;
        ctx.fillText(line.text, textX, top + padY + lineH * (k + 0.5));
      });
      view.stemHits.push({ layer: li, index: i, x0, y0: top, x1: x0 + p.w, y1: top + boxH });
    }
    ctx.globalAlpha = 1;
    // badges on the line: a capsule around their events, "+N" at its right end
    for (const index of cache.onLine) {
      const c = cache.clusters.get(index);
      if (!c || c.row < l0 || c.row > l1) continue;
      const cy = laneTop + view.rowMid(c.row);
      ctx.font = badgeFont;
      const label = `+${c.n}`;
      const tw = ctx.measureText(label).width;
      const h = Math.max(2 * markR + 8, view.fs + 4);
      const x0 = plot.x + c.px0 + shift - markR - 5;
      const x1 = plot.x + c.px1 + shift + markR + 7 + tw + 6;
      if (x1 < plot.x || x0 > plot.x + plot.w) continue;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(Math.round(x0) + 0.5, Math.round(cy - h / 2) + 0.5, x1 - x0, h, h / 2);
      else ctx.rect(x0, cy - h / 2, x1 - x0, h);
      ctx.strokeStyle = css(mix(bg, muted, 0.6));
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = view.theme.muted;
      ctx.textAlign = "right";
      ctx.fillText(label, x1 - 6, cy + 0.5);
      ctx.textAlign = "left";
      view.badgeHits.push({ x0, y0: cy - h / 2, x1, y1: cy + h / 2, a: c.a, b: c.b, n: c.n });
    }
    ctx.restore();
  });
}

/** The badge under a point (CSS px in the stage), or null. */
export function badgeAt(view: TimelineView, p: { x: number; y: number }): { a: number; b: number; n: number } | null {
  for (const h of view.badgeHits) if (p.x >= h.x0 && p.x <= h.x1 && p.y >= h.y0 && p.y <= h.y1) return h;
  return null;
}

/** Zoom in on the events a badge stands for, far enough that they get boxes (about 110 px
 * of time per event, at most most of the plot). */
export function zoomToBadge(view: TimelineView, h: { a: number; b: number; n: number }): void {
  const plot = view.plot();
  const want = Math.min(plot.w * 0.7, Math.max(240, h.n * 110));
  const center = (h.a + h.b) / 2;
  const now = view.camera.span;
  const spanPx = (h.b - h.a) * view.camera.scale;
  const span = spanPx > 1 ? ((h.b - h.a) * plot.w) / want : now / 4;
  view.pushHistory();
  view.glide(() => view.camera.fit(center - span / 2, center + span / 2, 0));
}

/** What the values layers need of the frame. */
export function valueView(view: TimelineView, plot = view.plot()): ValueView {
  return {
    left: view.camera.left,
    scale: view.camera.scale,
    plot,
    laneTop: plot.y - view.scrollY,
    rowTop: (r) => view.rowTop(r),
    rowH: (r) => view.rowH(r),
    slot: view.slot,
    sequence: view.xscale === "order",
    seq: view.seq,
  };
}

/** Each values lane's high and low, small at the left of its band. */
export function drawValueScales(view: TimelineView, ctx: CanvasRenderingContext2D, plot: { x: number; y: number; w: number; h: number }, l0: number, l1: number): void {
  if (!view.values.length) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(plot.x, plot.y, plot.w, plot.h);
  ctx.clip();
  ctx.font = view.font(-3);
  ctx.fillStyle = view.theme.muted;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  const vv = valueView(view, plot);
  for (const v of view.values) v.drawScales(ctx, vv, l0, l1, (x) => fmtNumber(x, 3), view.fs * 3);
  ctx.restore();
}

/** What the bars need of the frame. */
export function barView(view: TimelineView, plot = view.plot()): BarView {
  return {
    left: view.camera.left,
    scale: view.camera.scale,
    plot,
    laneTop: plot.y - view.scrollY,
    rowTop: (r) => view.rowTop(r),
    rowH: (r) => view.rowH(r),
    maxBar: view.theme.barHeight || Math.max(16, Math.round(view.fs * 2.2)),
    sequence: view.xscale === "order",
    slot: view.slot,
  };
}

/** The arrows of dependencies, and text in the bars (when not too many are in view). */
export function drawBarText(view: TimelineView, ctx: CanvasRenderingContext2D, v: BarView, l0: number, l1: number, labels: boolean): void {
  if (!view.bars.length) return;
  const { plot } = v;
  ctx.save();
  ctx.beginPath();
  ctx.rect(plot.x, plot.y, plot.w, plot.h);
  ctx.clip();
  for (const b of view.bars) b.drawPlan(ctx, v, l0, l1, view.theme.muted, view.theme.over);
  for (const b of view.bars) b.drawLinks(ctx, v, l0, l1, view.theme.muted);
  for (const b of view.bars) b.drawCritical(ctx, v, l0, l1, view.theme.text);
  ctx.font = view.font(-1);
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  const span = (a: number, b: number) => (view.axis ? view.axis.formatSpan(view.axis.elapsed(a, b)) : fmtNumber(b - a));
  if (labels) for (const b of view.bars) b.drawLabels(ctx, v, view.theme.text, view.theme.bg, view.theme.muted, span, Math.max(6, view.fs - 1));
  ctx.restore();
}

export function drawHover(view: TimelineView, ctx: CanvasRenderingContext2D, plot: { x: number; y: number; w: number; h: number }, laneTop: number): void {
  const h = view.hovered;
  if (!h) return;
  if (h.val) {
    const v = view.values[h.layer];
    if (!v) return;
    const p = v.position(h.index, valueView(view, plot));
    ctx.save();
    ctx.beginPath();
    ctx.rect(plot.x, plot.y, plot.w, plot.h);
    ctx.clip();
    ctx.strokeStyle = view.theme.muted;
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    const rowH = view.rowH(p.row);
    ctx.moveTo(Math.round(p.x) + 0.5, p.y - rowH / 2);
    ctx.lineTo(Math.round(p.x) + 0.5, p.y + rowH / 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = p.color;
    ctx.strokeStyle = view.theme.bg;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }
  if (h.bar) {
    const b = view.bars[h.layer];
    if (!b) return;
    const box = b.box(h.index, barView(view, plot));
    ctx.save();
    ctx.beginPath();
    ctx.rect(plot.x, plot.y, plot.w, plot.h);
    ctx.clip();
    ctx.strokeStyle = view.theme.text;
    ctx.lineWidth = 1.5;
    if (box.milestone) {
      const r = box.h * 0.62 + 3;
      ctx.beginPath();
      ctx.moveTo(box.x0, box.cy - r);
      ctx.lineTo(box.x0 + r, box.cy);
      ctx.lineTo(box.x0, box.cy + r);
      ctx.lineTo(box.x0 - r, box.cy);
      ctx.closePath();
      ctx.stroke();
    } else {
      const a = Math.max(box.x0, plot.x - 4);
      const e = Math.min(box.x1, plot.x + plot.w + 4);
      ctx.strokeRect(a - 2, box.cy - box.h / 2 - 2, Math.max(1, e - a) + 4, box.h + 4);
    }
    ctx.restore();
    return;
  }
  const l = view.layers[h.layer];
  if (!l) return;
  const x = plot.x + (view.xsrc(l)[h.index] - view.camera.left) * view.camera.scale;
  const y = laneTop + view.rowMid(view.slot[l.data.lane[h.index]]) + l.draw.dy.data[h.index];
  ctx.save();
  ctx.beginPath();
  ctx.rect(plot.x, plot.y, plot.w, plot.h);
  ctx.clip();
  ctx.strokeStyle = view.theme.text;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(x, y, l.data.size[h.index] / 2 + 3, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/** The selected events of layers sent as levels, over their bins (rings in the selection
 * color); once their events are drawn, those show the selection. */
export function drawMarked(view: TimelineView, ctx: CanvasRenderingContext2D, plot: { x: number; y: number; w: number; h: number }, laneTop: number, l0: number, l1: number): void {
  const order = view.xscale === "order";
  let started = false;
  for (const l of view.layers) {
    const at = view.marked[l.data.spec.name];
    if (!at?.length || !l.detail?.shown) continue;
    if (!started) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(plot.x, plot.y, plot.w, plot.h);
      ctx.clip();
      ctx.strokeStyle = view.theme.select;
      ctx.lineWidth = 2;
      ctx.beginPath();
      started = true;
    }
    for (let i = 0; i + 2 < at.length; i += 3) {
      const row = view.slot[at[i + 2]];
      if (row < l0 || row > l1 || row < 0) continue;
      const r = Math.max(2.5, Math.min(5, view.rowH(row) * 0.22));
      const x = plot.x + ((order ? at[i + 1] : at[i]) - view.camera.left) * view.camera.scale;
      if (x < plot.x - r || x > plot.x + plot.w + r) continue;
      const y = laneTop + view.rowMid(row);
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, Math.PI * 2);
    }
  }
  if (!started) return;
  ctx.stroke();
  ctx.restore();
}

/** The mark found or stepped to (`view.focus`): a ring in the accent color (a bar: a frame
 * around it) and, beside it, its text and time. */
export function drawFocus(view: TimelineView, ctx: CanvasRenderingContext2D, plot: { x: number; y: number; w: number; h: number }, laneTop: number): void {
  const f = view.focus;
  if (!f || !view.axis) return;
  const row = view.slot[f.lane];
  if (row === undefined || row < 0) return;
  const order = view.xscale === "order";
  const c = view.camera;
  const x = plot.x + ((order ? f.r : f.x) - c.left) * c.scale;
  const x2 = plot.x + ((order ? f.r2 : f.x2) - c.left) * c.scale;
  const y = laneTop + view.rowMid(row);
  if (y < plot.y || y > plot.y + plot.h || x2 < plot.x - 12 || x > plot.x + plot.w + 12) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(plot.x, plot.y, plot.w, plot.h);
  ctx.clip();
  ctx.strokeStyle = view.theme.accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  const r = Math.max(6, Math.min(10, view.rowH(row) * 0.35));
  if (x2 - x > 2 * r) ctx.roundRect(x - 3, y - r, x2 - x + 6, 2 * r, 3);
  else ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  // its text and time, in a box beside it (left of it near the right edge)
  const time = order ? `#${Math.round(f.r) + 1}` : view.axis.formatFull(f.x);
  const label = f.text ? `${f.text} · ${time}` : time;
  ctx.font = view.font(-1);
  const w = ctx.measureText(label).width + 10;
  const h = view.fs + 6;
  let lx = x + r + 6;
  if (lx + w > plot.x + plot.w) lx = x - r - 6 - w;
  const ly = Math.max(plot.y + 2, Math.min(plot.y + plot.h - h - 2, y - r - h - 2));
  ctx.fillStyle = view.theme.bg;
  ctx.globalAlpha = 0.92;
  ctx.fillRect(lx, ly, w, h);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = view.theme.accent;
  ctx.lineWidth = 1;
  ctx.strokeRect(lx + 0.5, ly + 0.5, w - 1, h - 1);
  ctx.fillStyle = view.theme.text;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(label, lx + 5, ly + h / 2);
  ctx.restore();
}

/** How much less room a pinned lane's name has: its pin's (image.py's twin). */
export const PIN_ROOM = 6;

/** Where a pinned lane's pin is (CSS px in the stage): left in its name's column. */
export function pinAt(view: TimelineView, row: number): { x: number; y: number } {
  return { x: 4, y: view.plot().y + view.rowMid(row) - view.scrollY };
}

/** The lane whose pin is under a point (a click unpins it), or -1. */
export function pinUnder(view: TimelineView, p: { x: number; y: number }): number {
  const k = Math.min(view.pinnedRows, view.laneAt.length);
  for (let r = 0; r < k; r++) {
    const at = pinAt(view, r);
    if (Math.abs(p.x - at.x) <= 6 && Math.abs(p.y - at.y) <= 7) return view.laneAt[r];
  }
  return -1;
}

/** Pinned lanes (Timeline.pinned): a pin by each name, and a line under them (with a shadow
 * once lanes scroll under them). */
export function drawPinned(view: TimelineView, ctx: CanvasRenderingContext2D, plot: { x: number; y: number; w: number; h: number }): void {
  const k = Math.min(view.pinnedRows, view.laneAt.length);
  if (!k) return;
  ctx.save();
  ctx.fillStyle = ctx.strokeStyle = view.theme.muted;
  ctx.lineWidth = 1.5;
  for (let r = 0; r < k; r++) {
    const { x, y } = pinAt(view, r);
    // a push pin: a round head, its needle under it
    ctx.beginPath();
    ctx.arc(x, y - 2.5, 2.5, 0, 2 * Math.PI);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + 4.5);
    ctx.stroke();
  }
  const y = Math.round(plot.y + view.pinnedH()) + 0.5;
  if (view.scrollY > 0) {
    const shade = ctx.createLinearGradient(0, y, 0, y + 6);
    shade.addColorStop(0, "rgba(0, 0, 0, 0.14)");
    shade.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, y, plot.x + plot.w, 6);
  }
  ctx.strokeStyle = view.theme.muted;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, y);
  ctx.lineTo(plot.x + plot.w, y);
  ctx.stroke();
  ctx.restore();
}
