// Hidden categories (Timeline.hidden): which marks of a layer are not drawn, by each mark's
// color category (its legend item), in the browser, at once and in saved pages too. And the
// legend entry under the pointer: the marks of the other categories are dimmed. And the
// marks joined to the one under the pointer (linked.ts): the others are dimmed.

import { FLAG_DIM, FLAG_HIDDEN } from "./renderers/renderer";
import type { CategoryLegend, ContinuousLegend } from "./types";

/** A color column → the categories hidden, as the legend names them. */
export type Hidden = Record<string, string[]>;

/** A color column of numbers → the range of them drawn (Timeline.shown). */
export type Shown = Record<string, [number, number]>;

/** A legend entry in focus (under the pointer, or the keyboard's): its column and label. */
export interface Focus {
  title: string;
  label: string;
}

/**
 * What a layer hides: per category, 1 when hidden (null: none), and the bits of a bin's
 * categories that are hidden (bit c for category c; bit 31 for 31 and up, set when all of
 * them are). What it dims: per category, 1 when dimmed (null: none), and the bit of the
 * category in focus (a bin without it is dimmed). Shared by a layer's levels and windows,
 * and changed in place.
 */
export interface Hide {
  codes: Uint8Array | null;
  bits: number;
  /** A range of numbers shown (a continuous color): marks outside it, or without one, are
   * hidden; NaN: no range. */
  lo: number;
  hi: number;
  dim: Uint8Array | null;
  keep: number;
  /** Per mark drawn (of a layer sent whole, or of its window), 1 when joined to the mark
   * in focus (linked.ts); the others are dimmed. Null: no mark is in focus. */
  marks: Uint8Array | null;
  /** Counts the changes of what is hidden (layouts made without them are made again). */
  version: number;
  /** Counts every change: what is drawn flags its marks again when it differs. */
  stamp: number;
}

/** A layer's record, nothing hidden or dimmed yet. */
export function noHide(): Hide {
  return { codes: null, bits: 0, lo: NaN, hi: NaN, dim: null, keep: 0, marks: null, version: 0, stamp: 0 };
}

/** Nothing hidden (never changed). */
export const SHOWN: Readonly<Hide> = Object.freeze(noHide());

/** Set FLAG_HIDDEN and FLAG_DIM in byte `at` of each instance's 4 flag bytes where `hidden(i)`
 * and `dimmed(i)`, and clear them elsewhere (the GPU backends draw every instance; canvas2d
 * draws those culled). */
export function flagMarks(flags: Uint8Array, at: number, n: number, hidden: (i: number) => boolean, dimmed: (i: number) => boolean): void {
  for (let i = 0; i < n; i++) {
    const k = 4 * i + at;
    flags[k] = (flags[k] & ~(FLAG_HIDDEN | FLAG_DIM)) | (hidden(i) ? FLAG_HIDDEN : 0) | (dimmed(i) ? FLAG_DIM : 0);
  }
}

/** Whether a layer hides marks: of categories, or outside a range. */
export function hides(hide: Hide): boolean {
  return hide.codes !== null || hide.lo === hide.lo;
}

/** Whether mark `i` is hidden: its category (`codes`; 0xFFFF: none) is, or its number
 * (`numbers`, of a continuous color) is outside the range shown. */
export function hiddenAt(hide: Hide, codes: ArrayLike<number> | null, i: number, numbers: Float32Array | null = null): boolean {
  if (hide.codes !== null && codes !== null && hide.codes[codes[i]] === 1) return true;
  if (numbers === null || hide.lo !== hide.lo) return false;
  const v = numbers[i];
  return !(v >= hide.lo && v <= hide.hi); // (NaN: no number, hidden)
}

/** Whether mark `i` is dimmed: another category than the legend's entry in focus, or not
 * joined to the mark in focus. */
export function dimmedAt(hide: Hide, codes: ArrayLike<number> | null, i: number): boolean {
  if (hide.marks !== null && hide.marks[i] !== 1) return true;
  return hide.dim !== null && codes !== null && hide.dim[codes[i]] === 1;
}

/** Whether mark `i` is joined to the mark in focus (a route drawn stronger). */
export function joinedAt(hide: Hide, i: number): boolean {
  return hide.marks !== null && hide.marks[i] === 1;
}

/** Dim the marks of a layer sent whole but those of `marks` (null: none dimmed). */
export function setMarks(hide: Hide, marks: Uint8Array | null): void {
  if (hide.marks === marks) return;
  hide.marks = marks;
  hide.stamp++;
}

/** Whether a bin of a layer sent as levels is hidden: every category in it is (`cats`: the
 * categories each bin holds, as bits). */
export function binHidden(hide: Hide, cats: Uint32Array | null, i: number, vlo: Float32Array | null = null, vhi: Float32Array | null = null): boolean {
  // a range shown: none of its numbers in it
  if (vlo !== null && vhi !== null && hide.lo === hide.lo && !(vhi[i] >= hide.lo && vlo[i] <= hide.hi)) return true;
  if (!hide.bits || !cats) return false;
  const c = cats[i];
  return c !== 0 && (c & ~hide.bits) >>> 0 === 0;
}

/** Whether a bin is dimmed: it holds no event of the category in focus. */
export function binDimmed(hide: Hide, cats: Uint32Array | null, i: number): boolean {
  return hide.dim !== null && cats !== null && cats[i] !== 0 && (cats[i] & hide.keep) === 0;
}

const categories = (legend: CategoryLegend | ContinuousLegend | null | undefined): CategoryLegend | null =>
  legend && legend.kind === "categories" && legend.hideable ? legend : null;

/** Set what a layer with this legend hides: categories (`hidden`), or the numbers outside a
 * range (`shown`). */
export function setHide(hide: Hide, legend: CategoryLegend | ContinuousLegend | null | undefined, hidden: Hidden, shown: Shown = {}): void {
  hide.codes = null;
  hide.bits = 0;
  hide.lo = hide.hi = NaN;
  hide.version++;
  hide.stamp++;
  const range = legend?.kind === "continuous" && legend.hideable ? shown[legend.title] : undefined;
  if (range) [hide.lo, hide.hi] = range;
  const cats = categories(legend);
  if (!cats) return;
  const off = new Set(hidden[cats.title] ?? []);
  if (!off.size) return;
  const codes = new Uint8Array(cats.items.length);
  let any = false;
  let high = cats.items.length > 31;
  cats.items.forEach((it, c) => {
    if (!off.has(it.label)) {
      if (c >= 31) high = false;
      return;
    }
    codes[c] = 1;
    any = true;
    if (c < 31) hide.bits |= 1 << c;
  });
  if (high) hide.bits |= 1 << 31;
  hide.bits >>>= 0;
  if (any) hide.codes = codes;
}

/** Set what a layer with this legend dims: every category but the one in focus (none when
 * nothing is, or it is another column's). */
export function setDim(hide: Hide, legend: CategoryLegend | ContinuousLegend | null | undefined, focus: Focus | null): void {
  hide.dim = null;
  hide.keep = 0;
  hide.stamp++;
  const cats = categories(legend);
  if (!cats || !focus || focus.title !== cats.title) return;
  const c = cats.items.findIndex((it) => it.label === focus.label);
  if (c < 0) return;
  hide.dim = new Uint8Array(cats.items.length).fill(1);
  hide.dim[c] = 0;
  hide.keep = (1 << Math.min(c, 31)) >>> 0;
}
