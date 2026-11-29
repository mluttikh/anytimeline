// The shapes of events, once as signed distance functions for the shaders (GLSL and WGSL,
// the same math) and once as Canvas 2D paths. Index order is SYMBOLS (scene.ts, Python's
// styling.SYMBOLS): 0 circle, 1 square, 2 diamond, 3 triangle, 4 triangle-down, 5 cross,
// 6 x, 7 tick, 8-12 the open versions of 0-4, and the icons 13 flag, 14 warning (a triangle
// with "!"), 15 deploy (an arrow up), 16 person. Shapes have about the area of the circle of
// the same diameter, so sizes compare across shapes; none reaches past 1.3 times the
// radius. Screen y points down.

/** The first icon's index (icons are filled, and never open). */
export const ICON_FROM = 13;

/** The outlines of the icons flag, warning and deploy, in units of the radius: polygons,
 * a hole wound the other way (nonzero fill). The shaders draw the same shapes. */
export const ICON_POLYGONS: number[][][] = [
  [[-0.68, -1.15], [0.95, -1.15], [0.95, -0.15], [-0.42, -0.15], [-0.42, 1.15], [-0.68, 1.15]],
  [[0, -1.3], [1.2, 0.8], [-1.2, 0.8], [-0.13, -0.7], [-0.13, 0.2], [0.13, 0.2], [0.13, -0.7], [-0.13, 0.35], [-0.13, 0.61], [0.13, 0.61], [0.13, 0.35]],
  [[0, -1.25], [1, -0.05], [0.36, -0.05], [0.36, 1.15], [-0.36, 1.15], [-0.36, -0.05], [-1, -0.05]],
];
/** Where each polygon of an icon starts in ICON_POLYGONS' list (warning: a triangle, then
 * the "!"'s bar and dot). */
export const ICON_PARTS: number[][] = [[0], [0, 3, 7], [0]];
/** The person: a head (center x, y and radius) over a body (a box x0, y0, x1, y1 with
 * rounded corners of this radius), in units of the radius. */
export const PERSON = { head: [0, -0.62, 0.45], body: [-0.9, 0.02, 0.9, 1.2, 0.55] };

// the person in the shaders: the head's center and radius, the body's center, half size and
// corner radius
const [HX, HY, HR] = PERSON.head;
const [BX0, BY0, BX1, BY1, BR] = PERSON.body;
const num = (v: number) => v.toFixed(3);
const HEAD = `${num(HX)}, ${num(HY)}`;
const BODY_C = `${num((BX0 + BX1) / 2)}, ${num((BY0 + BY1) / 2)}`;
const BODY_H = `${num((BX1 - BX0) / 2)}, ${num((BY1 - BY0) / 2)}`;

export const SYMBOL_GLSL = /* glsl */ `
float sdBox(vec2 p, vec2 b) {
  vec2 d = abs(p) - b;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}
float sdTri(vec2 p, float r) {
  const float k = 1.7320508;
  p.x = abs(p.x) - r;
  p.y = p.y + r / k;
  if (p.x + k * p.y > 0.0) p = vec2(p.x - k * p.y, -k * p.x - p.y) / 2.0;
  p.x -= clamp(p.x, -2.0 * r, 0.0);
  return -length(p) * sign(p.y);
}
float sdTriangle(vec2 p, vec2 p0, vec2 p1, vec2 p2) {
  vec2 e0 = p1 - p0, e1 = p2 - p1, e2 = p0 - p2;
  vec2 v0 = p - p0, v1 = p - p1, v2 = p - p2;
  vec2 q0 = v0 - e0 * clamp(dot(v0, e0) / dot(e0, e0), 0.0, 1.0);
  vec2 q1 = v1 - e1 * clamp(dot(v1, e1) / dot(e1, e1), 0.0, 1.0);
  vec2 q2 = v2 - e2 * clamp(dot(v2, e2) / dot(e2, e2), 0.0, 1.0);
  float s = sign(e0.x * e2.y - e0.y * e2.x);
  vec2 d = min(min(vec2(dot(q0, q0), s * (v0.x * e0.y - v0.y * e0.x)),
                   vec2(dot(q1, q1), s * (v1.x * e1.y - v1.y * e1.x))),
                   vec2(dot(q2, q2), s * (v2.x * e2.y - v2.y * e2.x)));
  return -sqrt(d.x) * sign(d.y);
}
float sdRoundBox(vec2 p, vec2 b, float rr) {
  vec2 q = abs(p) - b + rr;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - rr;
}
float iconSdf(vec2 p, float r, int k) {
  if (k == 13) return min(sdBox(p - vec2(-0.55, 0.0) * r, vec2(0.13, 1.15) * r), sdBox(p - vec2(0.265, -0.65) * r, vec2(0.685, 0.5) * r));
  if (k == 14) {
    float t = sdTriangle(p, vec2(0.0, -1.3) * r, vec2(1.2, 0.8) * r, vec2(-1.2, 0.8) * r);
    float mark = min(sdBox(p - vec2(0.0, -0.25) * r, vec2(0.13, 0.45) * r), sdBox(p - vec2(0.0, 0.48) * r, vec2(0.13, 0.13) * r));
    return max(t, -mark);
  }
  if (k == 15) return min(sdTriangle(p, vec2(0.0, -1.25) * r, vec2(1.0, -0.05) * r, vec2(-1.0, -0.05) * r), sdBox(p - vec2(0.0, 0.55) * r, vec2(0.36, 0.6) * r));
  return min(length(p - vec2(${HEAD}) * r) - ${num(HR)} * r, sdRoundBox(p - vec2(${BODY_C}) * r, vec2(${BODY_H}) * r, ${num(BR)} * r));
}
float symbolSdf(vec2 p, float r, float s) {
  int k = int(s + 0.5);
  if (k >= ${ICON_FROM}) return iconSdf(p, r, k);
  bool open = k >= 8;
  int b = open ? k - 8 : k;
  float d;
  if (b == 0) d = length(p) - r;
  else if (b == 1) d = sdBox(p, vec2(r * 0.886));
  else if (b == 2) d = (abs(p.x) + abs(p.y) - r * 1.25) * 0.7071;
  else if (b == 3) d = sdTri(vec2(p.x, -p.y), r * 1.1);
  else if (b == 4) d = sdTri(vec2(p.x, p.y), r * 1.1);
  else if (b == 5) d = min(sdBox(p, vec2(r, r * 0.3)), sdBox(p, vec2(r * 0.3, r)));
  else if (b == 6) {
    vec2 q = vec2(p.x + p.y, p.y - p.x) * 0.7071;
    d = min(sdBox(q, vec2(r * 1.1, r * 0.28)), sdBox(q, vec2(r * 0.28, r * 1.1)));
  } else d = sdBox(p, vec2(max(0.8, r * 0.2), r * 1.2));
  if (open) d = abs(d + 0.9) - 0.9;
  return d;
}
`;

export const SYMBOL_WGSL = /* wgsl */ `
fn sdBox(p: vec2f, b: vec2f) -> f32 {
  let d = abs(p) - b;
  return length(max(d, vec2f(0.0))) + min(max(d.x, d.y), 0.0);
}
fn sdTri(p0: vec2f, r: f32) -> f32 {
  let k = 1.7320508;
  var p = vec2f(abs(p0.x) - r, p0.y + r / k);
  if (p.x + k * p.y > 0.0) { p = vec2f(p.x - k * p.y, -k * p.x - p.y) / 2.0; }
  p.x = p.x - clamp(p.x, -2.0 * r, 0.0);
  return -length(p) * sign(p.y);
}
fn sdTriangle(p: vec2f, p0: vec2f, p1: vec2f, p2: vec2f) -> f32 {
  let e0 = p1 - p0;
  let e1 = p2 - p1;
  let e2 = p0 - p2;
  let v0 = p - p0;
  let v1 = p - p1;
  let v2 = p - p2;
  let q0 = v0 - e0 * clamp(dot(v0, e0) / dot(e0, e0), 0.0, 1.0);
  let q1 = v1 - e1 * clamp(dot(v1, e1) / dot(e1, e1), 0.0, 1.0);
  let q2 = v2 - e2 * clamp(dot(v2, e2) / dot(e2, e2), 0.0, 1.0);
  let s = sign(e0.x * e2.y - e0.y * e2.x);
  let d = min(min(vec2f(dot(q0, q0), s * (v0.x * e0.y - v0.y * e0.x)),
                  vec2f(dot(q1, q1), s * (v1.x * e1.y - v1.y * e1.x))),
                  vec2f(dot(q2, q2), s * (v2.x * e2.y - v2.y * e2.x)));
  return -sqrt(d.x) * sign(d.y);
}
fn sdRoundBox(p: vec2f, b: vec2f, rr: f32) -> f32 {
  let q = abs(p) - b + rr;
  return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - rr;
}
fn iconSdf(p: vec2f, r: f32, k: i32) -> f32 {
  if (k == 13) { return min(sdBox(p - vec2f(-0.55, 0.0) * r, vec2f(0.13, 1.15) * r), sdBox(p - vec2f(0.265, -0.65) * r, vec2f(0.685, 0.5) * r)); }
  if (k == 14) {
    let t = sdTriangle(p, vec2f(0.0, -1.3) * r, vec2f(1.2, 0.8) * r, vec2f(-1.2, 0.8) * r);
    let mark = min(sdBox(p - vec2f(0.0, -0.25) * r, vec2f(0.13, 0.45) * r), sdBox(p - vec2f(0.0, 0.48) * r, vec2f(0.13, 0.13) * r));
    return max(t, -mark);
  }
  if (k == 15) { return min(sdTriangle(p, vec2f(0.0, -1.25) * r, vec2f(1.0, -0.05) * r, vec2f(-1.0, -0.05) * r), sdBox(p - vec2f(0.0, 0.55) * r, vec2f(0.36, 0.6) * r)); }
  return min(length(p - vec2f(${HEAD}) * r) - ${num(HR)} * r, sdRoundBox(p - vec2f(${BODY_C}) * r, vec2f(${BODY_H}) * r, ${num(BR)} * r));
}
fn symbolSdf(p: vec2f, r: f32, s: f32) -> f32 {
  let k = i32(s + 0.5);
  if (k >= ${ICON_FROM}) { return iconSdf(p, r, k); }
  let open = k >= 8;
  var b = k;
  if (open) { b = k - 8; }
  var d: f32;
  if (b == 0) { d = length(p) - r; }
  else if (b == 1) { d = sdBox(p, vec2f(r * 0.886)); }
  else if (b == 2) { d = (abs(p.x) + abs(p.y) - r * 1.25) * 0.7071; }
  else if (b == 3) { d = sdTri(vec2f(p.x, -p.y), r * 1.1); }
  else if (b == 4) { d = sdTri(vec2f(p.x, p.y), r * 1.1); }
  else if (b == 5) { d = min(sdBox(p, vec2f(r, r * 0.3)), sdBox(p, vec2f(r * 0.3, r))); }
  else if (b == 6) {
    let q = vec2f(p.x + p.y, p.y - p.x) * 0.7071;
    d = min(sdBox(q, vec2f(r * 1.1, r * 0.28)), sdBox(q, vec2f(r * 0.28, r * 1.1)));
  } else { d = sdBox(p, vec2f(max(0.8, r * 0.2), r * 1.2)); }
  if (open) { d = abs(d + 0.9) - 0.9; }
  return d;
}
`;

/** Add symbol `s` of radius `r` centered at (x, y) to a path (Canvas 2D, legends). */
export function tracePath(path: Path2D | CanvasRenderingContext2D, s: number, x: number, y: number, r: number): void {
  const b = isOpen(s) ? s - 8 : s;
  const poly = (pts: [number, number][]) => {
    path.moveTo(x + pts[0][0], y + pts[0][1]);
    for (let i = 1; i < pts.length; i++) path.lineTo(x + pts[i][0], y + pts[i][1]);
    path.closePath();
  };
  if (b >= ICON_FROM && b < ICON_FROM + 3) {
    // icons: polygons in units of r
    const pts = ICON_POLYGONS[b - ICON_FROM];
    const parts = [...ICON_PARTS[b - ICON_FROM], pts.length];
    for (let k = 0; k + 1 < parts.length; k++) poly(pts.slice(parts[k], parts[k + 1]).map(([u, v]) => [u * r, v * r]));
  } else if (b === ICON_FROM + 3) {
    const [hx, hy, hr] = PERSON.head;
    path.moveTo(x + (hx + hr) * r, y + hy * r);
    path.arc(x + hx * r, y + hy * r, hr * r, 0, Math.PI * 2);
    path.closePath();
    const [x0, y0, x1, y1, k] = [x + PERSON.body[0] * r, y + PERSON.body[1] * r, x + PERSON.body[2] * r, y + PERSON.body[3] * r, PERSON.body[4] * r];
    path.moveTo(x0 + k, y0);
    path.lineTo(x1 - k, y0);
    path.arc(x1 - k, y0 + k, k, -Math.PI / 2, 0);
    path.lineTo(x1, y1 - k);
    path.arc(x1 - k, y1 - k, k, 0, Math.PI / 2);
    path.lineTo(x0 + k, y1);
    path.arc(x0 + k, y1 - k, k, Math.PI / 2, Math.PI);
    path.lineTo(x0, y0 + k);
    path.arc(x0 + k, y0 + k, k, Math.PI, (3 * Math.PI) / 2);
    path.closePath();
  } else if (b === 0) {
    path.moveTo(x + r, y);
    path.arc(x, y, r, 0, Math.PI * 2);
  } else if (b === 1) {
    const h = r * 0.886;
    poly([[-h, -h], [h, -h], [h, h], [-h, h]]);
  } else if (b === 2) {
    const h = r * 1.25;
    poly([[0, -h], [h, 0], [0, h], [-h, 0]]);
  } else if (b === 3 || b === 4) {
    const R = r * 1.1;
    const up = b === 3 ? -1 : 1;
    const ry = (R * 2) / Math.sqrt(3); // circumradius of the triangle iq's sdTri draws
    poly([[0, up * ry], [R, -up * ry / 2], [-R, -up * ry / 2]]);
  } else if (b === 5) {
    poly(plus(r, r * 0.3));
  } else if (b === 6) {
    poly(plus(r * 1.1, r * 0.28).map(([u, v]) => [(u - v) * Math.SQRT1_2, (u + v) * Math.SQRT1_2]));
  } else {
    const w = Math.max(0.8, r * 0.2);
    poly([[-w, -r * 1.2], [w, -r * 1.2], [w, r * 1.2], [-w, r * 1.2]]);
  }
}

/** The outline of a plus sign with arms `l` long and `w` wide (half sizes). */
function plus(l: number, w: number): [number, number][] {
  return [[-w, -l], [w, -l], [w, -w], [l, -w], [l, w], [w, w], [w, l], [-w, l], [-w, w], [-l, w], [-l, -w], [-w, -w]];
}

/** Whether symbol `s` is drawn as an outline (the open versions; not the icons). */
export function isOpen(s: number): boolean {
  return s >= 8 && s < ICON_FROM;
}
