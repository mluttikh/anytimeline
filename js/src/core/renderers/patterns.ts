// Bars' patterns (pattern=): lines and dots in the background's color over a bar's own,
// on one lattice of the canvas (CSS px from its top left), so neighbors' patterns line up.
// The GPU backends draw them per pixel (PATTERN_GLSL, PATTERN_WGSL); Canvas2D and the
// pictures (image.py's pattern_marks, a twin) draw the same lines and dots as shapes.

/** Bars' fills, as Python's PATTERNS: a bar's flags byte 1 is the index. */
export const PATTERNS = ["solid", "hatch", "dots", "crosshatch"] as const;
export type Pattern = (typeof PATTERNS)[number];
/** Lines this many CSS px apart (dots: on a grid this fine), this wide, the dots this big
 * (radius), at this opacity of the background's color. */
export const PATTERN_STEP = 6;
export const PATTERN_WIDTH = 1.2;
export const PATTERN_DOT = 1.3;
export const PATTERN_INK = 0.6;

const DIAGONAL = PATTERN_STEP * Math.SQRT2;

/** The lines (x0, y0, x1, y1 each) and dots (x, y each) of pattern `kind` (an index into
 * PATTERNS) in the box x0..x1, y0..y1: lines "/" (hatch), and "\" too (crosshatch), each
 * from one side of the box to another; dots whose whole circle is in the box. */
export function patternMarks(kind: number, x0: number, y0: number, x1: number, y1: number): { lines: number[]; dots: number[] } {
  const lines: number[] = [];
  const dots: number[] = [];
  if (!(x1 > x0 && y1 > y0)) return { lines, dots };
  if (kind === 1 || kind === 3) {
    // x + y = c
    for (let k = Math.ceil((x0 + y0) / DIAGONAL); k * DIAGONAL <= x1 + y1; k++) {
      const c = k * DIAGONAL;
      const a = Math.max(x0, c - y1);
      const b = Math.min(x1, c - y0);
      if (b - a > 0.01) lines.push(a, c - a, b, c - b);
    }
  }
  if (kind === 3) {
    // x - y = c
    for (let k = Math.ceil((x0 - y1) / DIAGONAL); k * DIAGONAL <= x1 - y0; k++) {
      const c = k * DIAGONAL;
      const a = Math.max(x0, c + y0);
      const b = Math.min(x1, c + y1);
      if (b - a > 0.01) lines.push(a, a - c, b, b - c);
    }
  }
  if (kind === 2) {
    const s = PATTERN_STEP;
    const r = PATTERN_DOT;
    for (let j = Math.ceil((y0 + r - s / 2) / s); j * s + s / 2 <= y1 - r; j++)
      for (let i = Math.ceil((x0 + r - s / 2) / s); i * s + s / 2 <= x1 - r; i++) dots.push(i * s + s / 2, j * s + s / 2);
  }
  return { lines, dots };
}

/** GLSL: how much of the pattern's ink is at canvas point `p` (CSS px), 0 to 1. */
export const PATTERN_GLSL = /* glsl */ `
float patternLine(float u, float aa) {
  float t = mod(u, ${PATTERN_STEP.toFixed(1)});
  float d = min(t, ${PATTERN_STEP.toFixed(1)} - t);
  return 1.0 - smoothstep(${(PATTERN_WIDTH / 2).toFixed(2)} - aa, ${(PATTERN_WIDTH / 2).toFixed(2)} + aa, d);
}
float patternInk(int kind, vec2 p, float aa) {
  if (kind == 2) {
    vec2 q = mod(p, ${PATTERN_STEP.toFixed(1)}) - ${(PATTERN_STEP / 2).toFixed(1)};
    return 1.0 - smoothstep(${PATTERN_DOT.toFixed(2)} - aa, ${PATTERN_DOT.toFixed(2)} + aa, length(q));
  }
  if (kind != 1 && kind != 3) return 0.0;
  float ink = patternLine((p.x + p.y) * 0.70710678, aa);
  if (kind == 3) ink = max(ink, patternLine((p.x - p.y) * 0.70710678, aa));
  return ink;
}`;

/** WGSL: as PATTERN_GLSL (floored modulo: WGSL's % keeps the sign). */
export const PATTERN_WGSL = /* wgsl */ `
fn patternMod(x: f32, s: f32) -> f32 { return x - s * floor(x / s); }
fn patternLine(u: f32, aa: f32) -> f32 {
  let t = patternMod(u, ${PATTERN_STEP.toFixed(1)});
  let d = min(t, ${PATTERN_STEP.toFixed(1)} - t);
  return 1.0 - smoothstep(${(PATTERN_WIDTH / 2).toFixed(2)} - aa, ${(PATTERN_WIDTH / 2).toFixed(2)} + aa, d);
}
fn patternInk(kind: u32, p: vec2f, aa: f32) -> f32 {
  if (kind == 2u) {
    let q = vec2f(patternMod(p.x, ${PATTERN_STEP.toFixed(1)}), patternMod(p.y, ${PATTERN_STEP.toFixed(1)})) - ${(PATTERN_STEP / 2).toFixed(1)};
    return 1.0 - smoothstep(${PATTERN_DOT.toFixed(2)} - aa, ${PATTERN_DOT.toFixed(2)} + aa, length(q));
  }
  if (kind != 1u && kind != 3u) { return 0.0; }
  var ink = patternLine((p.x + p.y) * 0.70710678, aa);
  if (kind == 3u) { ink = max(ink, patternLine((p.x - p.y) * 0.70710678, aa)); }
  return ink;
}`;
