// Motion: how a jump of the view (zoom to a range, Home, Back, find) glides from where the
// view was to where it goes, so the reader keeps their place (R6 of the experience report).

/** How long a glide takes, in ms (with an ease-out). */
export const GLIDE_MS = 200;

/** How long the marks take to move between Time and Order (the switch shows what it does);
 * and the most marks that move (more: the switch cuts, as moving them would stutter). */
export const MORPH_MS = 450;
export const MORPH_MARKS = 200_000;

/** A view: its time range (left and span, in ticks) and how far the lanes are scrolled. */
export interface GlideState {
  left: number;
  span: number;
  scrollY: number;
}

/**
 * The views between `from` and `to`, for e in 0..1. The span changes evenly on a log scale
 * (each step zooms by the same factor). When one point of time is at the same place on
 * screen in both views (a zoom into a range in sight, or out of it), it stays there all the
 * way: the glide reads as a zoom, not a slide. Otherwise the middle moves evenly.
 */
export function glidePath(from: GlideState, to: GlideState): (e: number) => GlideState {
  const logA = Math.log(from.span);
  const logB = Math.log(to.span);
  const span = (e: number) => Math.exp(logA + (logB - logA) * e);
  const scrollY = (e: number) => from.scrollY + (to.scrollY - from.scrollY) * e;
  if (Math.abs(from.span - to.span) > 1e-9 * Math.max(from.span, to.span)) {
    // the time x where (x - from.left) / from.span = (x - to.left) / to.span
    const x = (to.left * from.span - from.left * to.span) / (from.span - to.span);
    const u = (x - from.left) / from.span;
    if (u >= 0 && u <= 1) return (e) => ({ left: x - u * span(e), span: span(e), scrollY: scrollY(e) });
  }
  const c0 = from.left + from.span / 2;
  const c1 = to.left + to.span / 2;
  return (e) => {
    const s = span(e);
    return { left: c0 + (c1 - c0) * e - s / 2, span: s, scrollY: scrollY(e) };
  };
}
