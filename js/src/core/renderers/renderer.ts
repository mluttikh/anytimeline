// What every backend draws: instanced marks (events) and line segments (routes), in a plot
// rectangle. The view prepares per-event arrays; a backend caches them on the GPU by key and
// version, so only what changed is uploaded.

import type { RendererKind } from "../types";

/** An array with a version: the backend re-uploads it when the version changes. */
export interface Attr<T> {
  data: T;
  version: number;
}

/** Bits of the flags byte per event. */
export const FLAG_SELECTED = 1;
export const FLAG_HOVERED = 2;
/** Not drawn: a hidden category (Timeline.hidden). The same bit in a bar's flags. */
export const FLAG_HIDDEN = 16;
/** Drawn faded: another category than the legend's entry under the pointer. The same bit in
 * a bar's flags. */
export const FLAG_DIM = 32;

export interface MarkLayerDraw {
  /** Identity of the layer's data (GPU caches are keyed by it). */
  key: string;
  count: number;
  /** Position along time, relative to the view's base (float32-safe). */
  x: Attr<Float32Array>;
  /** Row per event (its top and height in FrameDraw.rows). */
  lane: Attr<Float32Array>;
  /** Vertical offset in CSS px (dodging). */
  dy: Attr<Float32Array>;
  /** Diameter in CSS px. */
  size: Attr<Float32Array>;
  /** RGBA bytes per event. */
  color: Attr<Uint8Array>;
  /** Per event 4 bytes: symbol index, flags, 0, 0. */
  sf: Attr<Uint8Array>;
  /** Screen x of an event: plot.x + (x − offset) × scale. */
  offset: number;
  scale: number;
  /** Screen y of row r's center: laneTop + its top + half its height (FrameDraw.rows). */
  laneTop: number;
  /** A selection exists: unselected events are drawn faded. */
  fade: boolean;
  /** The events in view (for backends that cull on the CPU), and how many of them. */
  visible: Uint32Array;
  visibleCount: number;
}

/** Bars (intervals): one instanced draw per layer, under the routes and events. */
export interface BarLayerDraw {
  key: string;
  count: number;
  /** Per bar: start and end, relative to the view's base (float32-safe). */
  x: Attr<Float32Array>;
  /** Per bar: row, sub-row, sub-rows of its lane, progress (0-1, or −1 for none; −2 − f:
   * none, and the bar is f of its row's height, as the bins of levels of detail). */
  geom: Attr<Float32Array>;
  color: Attr<Uint8Array>;
  /** Per bar 4 bytes: flags (FLAG_SELECTED, BAR_MILESTONE, BAR_OPEN), pattern (an index
   * into PATTERNS), 0, 0. */
  flags: Attr<Uint8Array>;
  offset: number;
  scale: number;
  laneTop: number;
  /** The bars' height as a fraction of the lane, and their largest height in px. */
  fill: number;
  maxBar: number;
  fade: boolean;
  visible: Uint32Array;
  visibleCount: number;
}

export const BAR_MILESTONE = 4;

let built = 0;
/** The first version of a layer's new buffers: past any handed out before. A layer built
 * again (a spec of other symbols, sizes, patterns or colors over the same data) keeps its
 * buffers' keys, and renderers upload what changed by version. */
export function freshVersion(): number {
  return (built += 1 << 20);
}

export const BAR_OPEN = 8;
/** A summary bar (summary=): a bracket over the bars under it (summaryOutline). */
export const BAR_SUMMARY = 64;

/** A summary bar's outline (Python's summary_points): a strip along the top of its box, 0.4
 * of its height, with a point down at each end (as wide as 0.6 of the height, at most half
 * the bar). */
export function summaryOutline(x0: number, x1: number, cy: number, h: number): [number, number][] {
  const top = cy - h / 2;
  const bottom = cy + h / 2;
  const strip = top + 0.4 * h;
  const w = Math.min(0.6 * h, (x1 - x0) / 2);
  return [
    [x0, top],
    [x1, top],
    [x1, bottom],
    [x1 - 0.6 * w, strip],
    [x0 + 0.6 * w, strip],
    [x0, bottom],
  ];
}

/** The signed distance (px) from a summary bar's outline, in the bar's own coordinates
 * (from its middle, y down; `half`: half its width and height): GLSL, and WGSL below. */
export const SUMMARY_GLSL = /* glsl */ `
float sdSummary(vec2 p, vec2 b) {
  vec2 s = vec2(abs(p.x), p.y + 0.6 * b.y) - vec2(b.x, 0.4 * b.y);
  float strip = length(max(s, 0.0)) + min(max(s.x, s.y), 0.0);
  float w = min(1.2 * b.y, b.x);
  vec2 q = vec2(abs(p.x), p.y);
  vec2 n = normalize(vec2(-2.0 * b.y, w));
  float tip = max(max(q.x - b.x, -q.y - b.y), dot(n, q - vec2(b.x - w, -b.y)));
  return min(strip, tip);
}`;
export const SUMMARY_WGSL = /* wgsl */ `
fn sdSummary(p: vec2f, b: vec2f) -> f32 {
  let s = vec2f(abs(p.x), p.y + 0.6 * b.y) - vec2f(b.x, 0.4 * b.y);
  let strip = length(max(s, vec2f(0.0))) + min(max(s.x, s.y), 0.0);
  let w = min(1.2 * b.y, b.x);
  let q = vec2f(abs(p.x), p.y);
  let n = normalize(vec2f(-2.0 * b.y, w));
  let tip = max(max(q.x - b.x, -q.y - b.y), dot(n, q - vec2f(b.x - w, -b.y)));
  return min(strip, tip);
}`;

/** Where a bar is drawn: center y and height (px), from its row's top (on screen) and
 * height and its sub-row (and its progress slot: −2 − f makes it f of the height). */
export function barBox(top: number, height: number, row: number, rows: number, fill: number, maxBar: number, progress = -1): { cy: number; h: number } {
  const pitch = (height * fill) / Math.max(1, rows);
  let h = Math.min(pitch * (rows > 1.5 ? 0.85 : 1), maxBar);
  if (progress < -1.5) h *= -progress - 2;
  return { cy: top + height / 2 + (row - (rows - 1) * 0.5) * pitch, h };
}

/** Row r's top (from the lanes' top) and height in a row table (FrameDraw.rows). */
export function rowOf(rows: Float32Array, r: number): [number, number] {
  return [rows[2 * r] ?? 0, rows[2 * r + 1] ?? 0];
}

/** The longest side of a WebGL2 row texture: rows go in lines of this many. */
export const ROW_TEXTURE_WIDTH = 1024;

export interface SegmentDraw {
  count: number;
  /** x1, y1, x2, y2 per segment, in CSS px. */
  coords: Float32Array;
  /** RGBA bytes per segment. */
  colors: Uint8Array;
  width: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FrameDraw {
  plot: Rect;
  /** Per row (the lanes in sight, folding done): its top from the lanes' top, and its
   * height, in CSS px. The renderers place a row's marks and bars from it. */
  rows: Attr<Float32Array>;
  bars: BarLayerDraw[];
  segments: SegmentDraw[];
  layers: MarkLayerDraw[];
  /** Background, selection and hover colors, RGB 0-1. */
  background: [number, number, number];
  selection: [number, number, number];
  hover: [number, number, number];
  /** The bars' corner radius in CSS px (Timeline.theme), at most half their height. */
  radius?: number;
}

/** The bars' corner radius when a frame gives none. */
export const BAR_RADIUS = 2.5;

export interface Renderer {
  readonly kind: RendererKind;
  readonly description: string;
  readonly canvas: HTMLCanvasElement;
  resize(cssWidth: number, cssHeight: number, dpr: number): void;
  render(frame: FrameDraw): void;
  /** Resolves when the GPU has finished the frames submitted so far. */
  finish(): Promise<void>;
  /**
   * The pixels of the next frame drawn (a snapshot), for backends whose canvas cannot be
   * copied into another canvas everywhere (WebGPU); others leave it out and are copied.
   */
  captureNext?(): Promise<ImageData>;
  /** Forget cached data whose key is not in `keys`. */
  retain(keys: Set<string>): void;
  destroy(): void;
  /** Called when the backend fails at run time (device lost, context lost). */
  onFailure: ((reason: string) => void) | null;
}

export interface RendererOptions {
  /** Accept a software implementation (a forced backend); "auto" refuses it. */
  allowSoftware: boolean;
}

/** Half the side of the quad drawn for a mark of diameter `size`: room for the rings. */
export function markExtent(size: number): number {
  return size / 2 + 4;
}
