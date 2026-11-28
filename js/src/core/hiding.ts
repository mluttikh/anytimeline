// Hidden categories (Timeline.hidden): which marks of a layer are not drawn, by each mark's
// color category (its legend item), in the browser, at once and in saved pages too.

import { FLAG_HIDDEN } from "./renderers/renderer";
import type { CategoryLegend, ContinuousLegend } from "./types";

/** A color column → the categories hidden, as the legend names them. */
export type Hidden = Record<string, string[]>;

/**
 * What a layer hides: per category, 1 when hidden (null: none), and the bits of a bin's
 * categories that are hidden (bit c for category c; bit 31 for 31 and up, set when all of
 * them are). Shared by a layer's levels and windows, and changed in place.
 */
export interface Hide {
  codes: Uint8Array | null;
  bits: number;
  /** Counts the changes: what is drawn flags its marks again when it differs. */
  version: number;
}

/** Nothing hidden (never changed). */
export const SHOWN: Readonly<Hide> = Object.freeze({ codes: null, bits: 0, version: 0 });

/** Set FLAG_HIDDEN in byte `at` of each instance's 4 flag bytes where `hidden(i)`, clear it
 * elsewhere (the GPU backends draw every instance; canvas2d draws those culled). */
export function flagHidden(flags: Uint8Array, at: number, n: number, hidden: (i: number) => boolean): void {
  for (let i = 0; i < n; i++) {
    const k = 4 * i + at;
    flags[k] = hidden(i) ? flags[k] | FLAG_HIDDEN : flags[k] & ~FLAG_HIDDEN;
  }
}

/** Whether mark `i` is hidden: its category (`codes`; 0xFFFF: none) is. */
export function hiddenAt(hide: Hide, codes: ArrayLike<number> | null, i: number): boolean {
  return hide.codes !== null && codes !== null && hide.codes[codes[i]] === 1;
}

/** Whether a bin of a layer sent as levels is hidden: every category in it is (`cats`: the
 * categories each bin holds, as bits). */
export function binHidden(hide: Hide, cats: Uint32Array | null, i: number): boolean {
  if (!hide.bits || !cats) return false;
  const c = cats[i];
  return c !== 0 && (c & ~hide.bits) >>> 0 === 0;
}

/** Set what a layer with this legend hides. */
export function setHide(hide: Hide, legend: CategoryLegend | ContinuousLegend | null | undefined, hidden: Hidden): void {
  hide.codes = null;
  hide.bits = 0;
  hide.version++;
  if (!legend || legend.kind !== "categories" || !legend.hideable) return;
  const off = new Set(hidden[legend.title] ?? []);
  if (!off.size) return;
  const codes = new Uint8Array(legend.items.length);
  let any = false;
  let high = legend.items.length > 31;
  legend.items.forEach((it, c) => {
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
