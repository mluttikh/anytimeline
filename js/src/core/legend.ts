// The legend: colors, symbols and sizes of each layer, as HTML from the spec alone.

import { fmtNumber } from "./time";
import { stepped, SYMBOLS, type Tint } from "./scene";
import type { Focus, Hidden, Shown } from "./hiding";
import type { LayerSpec } from "./types";
import { PATTERN_DOT, PATTERN_INK, PATTERN_WIDTH, type Pattern, PATTERNS, patternMarks } from "./renderers/patterns";
import { ICON_FROM, tracePath } from "./renderers/symbols";
import { LIST, roving } from "./roving";

/** Timeline.legend as the view takes it: true (where it fits), false, or a place. */
export function legendSetting(value: unknown): boolean | "right" | "top" | "bottom" {
  return value === "right" || value === "top" || value === "bottom" ? value : value !== false;
}

/** The most items a block of the legend lists. */
export const MAX_ITEMS = 16;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** A small SVG of symbol `name` in `color` (CSS). */
function symbolIcon(name: string, color: string, size = 10): SVGSVGElement {
  const s = Math.max(0, SYMBOLS.indexOf(name));
  const box = size + 6;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("width", String(box));
  svg.setAttribute("height", String(box));
  svg.setAttribute("viewBox", `0 0 ${box} ${box}`);
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  const recorder = new PathRecorder();
  tracePath(recorder as unknown as Path2D, s, box / 2, box / 2, size / 2);
  path.setAttribute("d", recorder.d);
  const open = s >= 5 && s < ICON_FROM;
  path.setAttribute("fill", open ? "none" : color);
  path.setAttribute("stroke", color);
  path.setAttribute("stroke-width", open ? "1.5" : "0");
  svg.append(path);
  return svg;
}

/** A small SVG of a bar in `color` (intervals layers), filled with `pattern` too. */
function barIcon(color: string, pattern = 0): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("width", "16");
  svg.setAttribute("height", "16");
  svg.setAttribute("viewBox", "0 0 16 16");
  const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  for (const [k, v] of Object.entries({ x: "1", y: "4.5", width: "14", height: "7", rx: "1.5", fill: color })) rect.setAttribute(k, v);
  svg.append(rect);
  if (pattern) {
    // the bar's twice as tall, for the pattern to show
    rect.setAttribute("y", "2");
    rect.setAttribute("height", "12");
    const { lines, dots } = patternMarks(pattern, 1, 2, 15, 14);
    let d = "";
    for (let k = 0; k < lines.length; k += 4) d += `M${lines[k]} ${lines[k + 1]}L${lines[k + 2]} ${lines[k + 3]}`;
    for (let k = 0; k < dots.length; k += 2) d += `M${dots[k] - PATTERN_DOT} ${dots[k + 1]}a${PATTERN_DOT} ${PATTERN_DOT} 0 1 0 ${2 * PATTERN_DOT} 0a${PATTERN_DOT} ${PATTERN_DOT} 0 1 0 ${-2 * PATTERN_DOT} 0`;
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    for (const [k, v] of Object.entries({ d, stroke: "var(--atl-bg)", "stroke-width": String(PATTERN_WIDTH), fill: dots.length ? "var(--atl-bg)" : "none", "stroke-opacity": String(PATTERN_INK), "fill-opacity": String(PATTERN_INK) }))
      path.setAttribute(k, v);
    if (dots.length) path.setAttribute("stroke", "none");
    svg.append(path);
  }
  return svg;
}

/** Each legend label's pattern (an index into PATTERNS) of a layer patterned by a column. */
function patternsOf(layer: LayerSpec): Map<string, number> | null {
  if (layer.type !== "intervals" || !layer.pattern?.legend) return null;
  return new Map(layer.pattern.legend.items.map((it) => [it.label, Math.max(0, PATTERNS.indexOf(it.pattern as Pattern))]));
}

/** The one pattern of all a layer's bars (0: solid, or a pattern per bar). */
function oneLayerPattern(layer: LayerSpec): number {
  if (layer.type !== "intervals" || !layer.pattern?.value) return 0;
  return Math.max(0, PATTERNS.indexOf(layer.pattern.value as Pattern));
}

/** A small SVG of a line in `color` (values layers). */
function lineIcon(color: string): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("width", "16");
  svg.setAttribute("height", "16");
  svg.setAttribute("viewBox", "0 0 16 16");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  for (const [k, v] of Object.entries({ d: "M1 11 5 6.5 9 9.5 15 4", fill: "none", stroke: color, "stroke-width": "2", "stroke-linejoin": "round", "stroke-linecap": "round" })) path.setAttribute(k, v);
  svg.append(path);
  return svg;
}

/** Records Path2D calls as SVG path data. */
class PathRecorder {
  d = "";
  moveTo(x: number, y: number): void {
    this.d += `M${x.toFixed(2)} ${y.toFixed(2)}`;
  }
  lineTo(x: number, y: number): void {
    this.d += `L${x.toFixed(2)} ${y.toFixed(2)}`;
  }
  closePath(): void {
    this.d += "Z";
  }
  /** A canvas arc (clockwise from angle a0 to a1) as SVG: a line to its start, then the
   * arc; a whole circle as two halves. */
  arc(x: number, y: number, r: number, a0 = 0, a1 = 2 * Math.PI): void {
    const at = (a: number) => `${(x + r * Math.cos(a)).toFixed(2)} ${(y + r * Math.sin(a)).toFixed(2)}`;
    this.d += `${!this.d || this.d.endsWith("Z") ? "M" : "L"}${at(a0)}`;
    const R = `A${r.toFixed(2)} ${r.toFixed(2)} 0`;
    if (a1 - a0 >= 2 * Math.PI - 1e-9) this.d += `${R} 1 1 ${at(a0 + Math.PI)}${R} 1 1 ${at(a0)}`;
    else this.d += `${R} ${a1 - a0 > Math.PI ? 1 : 0} 1 ${at(a1)}`;
  }
}

/** A search box for a legend of many categories: what is typed lists the entries that match
 * (`list`); Escape empties it. Its keys are not the plot's. */
function searchBox(title: string, n: number, list: (query: string) => void): HTMLInputElement {
  const input = el("input", "atl-legend-search");
  input.type = "search";
  input.placeholder = `Find among ${fmtNumber(n)}`;
  input.setAttribute("aria-label", `Find a category of ${title}`);
  input.spellcheck = false;
  input.addEventListener("input", () => list(input.value));
  input.addEventListener("pointerdown", (e) => e.stopPropagation());
  input.addEventListener("keydown", (e) => {
    e.stopPropagation(); // typing is not the plot's keys
    if (e.key === "Escape" && input.value) {
      input.value = "";
      list("");
    }
  });
  return input;
}

/** What a click on a category does: hide or show it (`toggle`), or show only it (`only`). */
export type LegendAct = (title: string, label: string, how: "toggle" | "only") => void;

/** The entry in focus changed: dim the other categories (null: none is). */
export type LegendHover = (focus: Focus | null) => void;

/** Make a category's row a control: a checkbox (checked: shown). A click hides or shows it
 * at once; a double-click (its two clicks cancel out) or an Alt-click shows only it; Space
 * and Enter (Alt-Enter) the same. The view marks the row hidden (`atl-legend-off`). Under
 * the pointer or focused by the keyboard, the other categories dim (`hover`). */
function hideable(row: HTMLElement, title: string, label: string, hidden: boolean, act: LegendAct, hover?: LegendHover): void {
  row.setAttribute("role", "checkbox");
  row.setAttribute("aria-checked", String(!hidden));
  row.dataset.title = title;
  row.dataset.label = label;
  row.tabIndex = 0;
  row.title = "Click: hide or show · double-click: show only this";
  // a press here is not the plot's (it would take the pointer, and the click with it)
  row.addEventListener("pointerdown", (e) => e.stopPropagation());
  row.addEventListener("click", (e) => {
    e.stopPropagation();
    act(title, label, e.altKey ? "only" : "toggle");
  });
  row.addEventListener("dblclick", (e) => {
    e.stopPropagation();
    act(title, label, "only");
  });
  if (hover) {
    const on = () => hover({ title, label });
    const off = () => hover(null);
    row.addEventListener("pointerenter", on);
    row.addEventListener("pointerleave", off);
    row.addEventListener("focus", on);
    row.addEventListener("blur", off);
  }
  row.addEventListener("keydown", (e) => {
    if (e.key !== " " && e.key !== "Enter") return;
    e.preventDefault();
    e.stopPropagation(); // not the plot's keys
    act(title, label, e.altKey ? "only" : "toggle");
  });
}

/** How the legend is built: its entries as controls (`act`: a click hides, `hover`: focus
 * dims), what is hidden, and whether categories show their counts. */
export interface LegendOptions {
  act?: LegendAct;
  hover?: LegendHover;
  /** What is hidden now (read when rows are made, as a search makes them later). */
  hidden?: () => Hidden;
  /** The ranges shown now, and a drag across a color bar choosing one (null: all). */
  shown?: () => Shown;
  brush?: LegendBrush;
  counts?: boolean;
  /** A search changed the entries shown (the legend's size with them). */
  changed?: () => void;
}

/** A range of a color column of numbers chosen on its bar (null: all of them). */
export type LegendBrush = (title: string, range: [number, number] | null) => void;

/** A brushed number rounded to a thousandth of the bar's span (to 3 digits of it). */
export function roundTo(v: number, lo: number, hi: number): number {
  const span = hi - lo;
  if (!(span > 0)) return v;
  const step = 10 ** (Math.floor(Math.log10(span)) - 2);
  return Math.round(v / step) * step;
}

const SYNC = new WeakMap<HTMLElement, (shown: Shown) => void>();

/** Show each color bar's range in `shown` (the bar's brush and its numbers), in place. */
export function syncLegend(root: HTMLElement | null, shown: Shown): void {
  for (const ramp of root?.querySelectorAll<HTMLElement>(".atl-legend-ramp") ?? []) SYNC.get(ramp)?.(shown);
}

/** A color bar a drag across shows a range of (`brush`): live, while it moves; a click or
 * double-click on the bar, or Escape, shows all of it again. From the keyboard: the arrows
 * move the low end, Shift and the arrows the high end. */
function brushable(ramp: HTMLElement, bar: HTMLElement, title: string, clim: [number, number], brush: LegendBrush): (shown: Shown) => void {
  const [lo, hi] = clim;
  const span = hi - lo || 1;
  const window_ = el("div", "atl-legend-window");
  const left = el("div", "atl-legend-shade");
  const right = el("div", "atl-legend-shade");
  bar.append(left, right, window_);
  // under the bar: its ends, or the range's (in the text's color) while one is shown
  const [first, last] = Array.from(ramp.querySelectorAll<HTMLElement>(".atl-legend-ends > span"));
  const ends = [first?.textContent ?? "", last?.textContent ?? ""];
  bar.tabIndex = 0;
  bar.setAttribute("role", "slider");
  bar.setAttribute("aria-label", `Show a range of ${title}: drag across the bar; arrows move the low end, Shift and the arrows the high end, Escape shows all`);
  bar.setAttribute("aria-valuemin", String(lo));
  bar.setAttribute("aria-valuemax", String(hi));
  bar.title = "Drag to show a range; double-click to show all";
  let now: [number, number] | null = null;
  const sync = (shown: Shown) => {
    now = shown[title] ?? null;
    ramp.classList.toggle("atl-legend-brushed", now !== null);
    if (!now) {
      for (const e of [window_, left, right]) e.style.display = "none";
      if (first && last) [first.textContent, last.textContent] = ends;
      bar.removeAttribute("aria-valuetext");
      bar.setAttribute("aria-valuenow", String(lo));
      return;
    }
    const a = Math.max(0, Math.min(1, (now[0] - lo) / span));
    const b = Math.max(0, Math.min(1, (now[1] - lo) / span));
    for (const e of [window_, left, right]) e.style.display = "";
    window_.style.left = left.style.width = `${a * 100}%`;
    window_.style.width = `${Math.max(0, b - a) * 100}%`;
    left.style.left = "0";
    right.style.left = `${b * 100}%`;
    right.style.right = "0";
    if (first && last) [first.textContent, last.textContent] = [fmtNumber(now[0], 3), fmtNumber(now[1], 3)];
    bar.setAttribute("aria-valuenow", String(now[0]));
    bar.setAttribute("aria-valuetext", `${fmtNumber(now[0], 3)} to ${fmtNumber(now[1], 3)}`);
  };
  const at = (x: number) => {
    const r = bar.getBoundingClientRect();
    return roundTo(lo + Math.max(0, Math.min(1, (x - r.left) / (r.width || 1))) * span, lo, hi);
  };
  let from: number | null = null;
  let x0 = 0;
  let moved = false;
  bar.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    e.stopPropagation(); // (focused as a click focuses it: no ring)
    bar.setPointerCapture?.(e.pointerId);
    from = at(e.clientX);
    x0 = e.clientX;
    moved = false;
  });
  bar.addEventListener("pointermove", (e) => {
    if (from === null) return;
    if (!moved && Math.abs(e.clientX - x0) < 3) return;
    moved = true;
    const to = at(e.clientX);
    brush(title, [Math.min(from, to), Math.max(from, to)]);
  });
  const end = (e: PointerEvent) => {
    if (from === null) return;
    e.stopPropagation();
    from = null;
    if (!moved && now) brush(title, null); // a click: all again
  };
  bar.addEventListener("pointerup", end);
  bar.addEventListener("pointercancel", () => (from = null));
  bar.addEventListener("dblclick", (e) => {
    e.stopPropagation();
    brush(title, null);
  });
  bar.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && now) {
      e.preventDefault();
      e.stopPropagation();
      brush(title, null);
      return;
    }
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    e.stopPropagation(); // not the plot's keys
    const step = (e.key === "ArrowRight" ? 1 : -1) * span * 0.05;
    let [a, b] = now ?? [lo, hi];
    if (e.shiftKey) b = Math.max(a, Math.min(hi, roundTo(b + step, lo, hi)));
    else a = Math.min(b, Math.max(lo, roundTo(a + step, lo, hi)));
    brush(title, a <= lo && b >= hi ? null : [a, b]);
  });
  return sync;
}

/** Whether a label matches what was typed in a legend's search box (any part, any case). */
export function matches(label: string, query: string): boolean {
  return label.toLowerCase().includes(query.trim().toLowerCase());
}

/** The legend of the layers, in the theme's colors (`tint`: its accent, and its background's
 * step of the default palette). As a column right of the plot or a band above or below it,
 * which the view sets with a class (`atl-legend-column`, `atl-legend-band`). */
export function buildLegend(layers: LayerSpec[], tint: Tint, opts: LegendOptions = {}): HTMLElement | null {
  const { act, hover, hidden = (): Hidden => ({}), shown = (): Shown => ({}), brush, counts = false, changed } = opts;
  const root = el("div", "atl-legend");
  let any = false;
  for (const layer of layers) {
    const blocks: HTMLElement[] = [];
    const color = layer.color.legend;
    if (color?.kind === "categories") {
      const block = el("div", "atl-legend-block");
      if (color.title) block.append(el("div", "atl-legend-title", color.title));
      const symbol = layer.type === "events" ? (layer.symbol.values ? "circle" : (layer.symbol.value ?? "circle")) : null;
      // events shaped by the color's column: each color's symbol (one block for both)
      const symOf = layer.type === "events" && layer.symbol.legend?.title === color.title ? new Map(layer.symbol.legend.items.map((it) => [it.label, it.symbol])) : null;
      // bars patterned by the color's column: each color's pattern beside it
      const byColor = layer.type === "intervals" && layer.pattern?.legend?.title === color.title ? patternsOf(layer) : null;
      const row = (item: (typeof color.items)[number], off: Set<string>): HTMLElement => {
        const r = el("div", off.has(item.label) ? "atl-legend-row atl-legend-off" : "atl-legend-row");
        const c = stepped(item.color, layer.color.steps, tint.dark);
        const icon = symbol ? symbolIcon(symOf?.get(item.label) ?? symbol, c) : layer.type === "values" ? lineIcon(c) : barIcon(c, byColor?.get(item.label) ?? oneLayerPattern(layer));
        r.append(icon, el("span", "", item.label));
        if (counts && item.count !== undefined) r.append(el("span", "atl-legend-count", fmtNumber(item.count)));
        if (act && color.hideable) hideable(r, color.title, item.label, off.has(item.label), act, hover);
        return r;
      };
      // entries to hide and show: a group, one Tab stop, the arrows moving inside it
      let refresh = () => {};
      if (act && color.hideable) {
        block.setAttribute("role", "group");
        block.setAttribute("aria-label", color.title || layer.name);
        refresh = roving(block, () => [...block.querySelectorAll<HTMLElement>('[role="checkbox"]')], LIST);
      }
      // the first MAX_ITEMS entries matching the search (all: none typed), then how many more
      let shown: HTMLElement[] = [];
      const list = (query: string) => {
        for (const e of shown) e.remove();
        const off = new Set(color.hideable ? (hidden()[color.title] ?? []) : []);
        const found = query ? color.items.filter((it) => matches(it.label, query)) : color.items;
        shown = found.slice(0, MAX_ITEMS).map((it) => row(it, off));
        if (found.length > MAX_ITEMS) shown.push(el("div", "atl-legend-more", `+${found.length - MAX_ITEMS} more`));
        else if (!found.length) shown.push(el("div", "atl-legend-more", "No match"));
        block.append(...shown);
        refresh();
      };
      // many categories: a search box finds the others
      if (color.items.length > MAX_ITEMS)
        block.append(
          searchBox(color.title || layer.name, color.items.length, (q) => {
            list(q);
            changed?.();
          }),
        );
      list("");
      blocks.push(block);
    } else if (color?.kind === "continuous") {
      const block = el("div", "atl-legend-block");
      if (color.title) block.append(el("div", "atl-legend-title", color.title));
      // the bar with its ends under it: one piece (in a band, one entry)
      const ramp = el("div", "atl-legend-ramp");
      const bar = el("div", "atl-legend-bar");
      bar.style.background = `linear-gradient(to right, ${color.colors.join(", ")})`;
      const ends = el("div", "atl-legend-ends");
      ends.append(el("span", "", fmtNumber(color.clim[0], 3)), el("span", "", fmtNumber(color.clim[1], 3)));
      ramp.append(bar, ends);
      if (brush && color.hideable) {
        const sync = brushable(ramp, bar, color.title, color.clim, brush);
        SYNC.set(ramp, sync);
        sync(shown());
      }
      block.append(ramp);
      blocks.push(block);
    }
    // bars patterned by a column of their own: a block of the patterns, in the bars' color
    if (layer.type === "intervals" && layer.pattern?.legend && layer.pattern.legend.title !== color?.title) {
      const pat = layer.pattern.legend;
      const block = el("div", "atl-legend-block");
      if (pat.title) block.append(el("div", "atl-legend-title", pat.title));
      const ink = layer.color.rgba ? "var(--atl-muted)" : layer.color.solid && layer.color.solid !== "theme" ? layer.color.solid : tint.accent;
      for (const item of pat.items.slice(0, MAX_ITEMS)) {
        const row = el("div", "atl-legend-row");
        row.append(barIcon(ink, Math.max(0, PATTERNS.indexOf(item.pattern as Pattern))), el("span", "", item.label));
        block.append(row);
      }
      if (pat.items.length > MAX_ITEMS) block.append(el("div", "atl-legend-more", `+${pat.items.length - MAX_ITEMS} more`));
      blocks.push(block);
    }
    if (layer.type !== "events") {
      if (!blocks.length) continue;
      any = true;
      if (layers.length > 1) root.append(el("div", "atl-legend-layer", layer.name));
      root.append(...blocks);
      continue;
    }
    const sym = layer.symbol.legend;
    if (sym && !(color?.kind === "categories" && sym.title === color.title)) {
      const block = el("div", "atl-legend-block");
      if (sym.title) block.append(el("div", "atl-legend-title", sym.title));
      const ink = layer.color.rgba ? "var(--atl-muted)" : layer.color.solid && layer.color.solid !== "theme" ? layer.color.solid : tint.accent;
      for (const item of sym.items.slice(0, MAX_ITEMS)) {
        const row = el("div", "atl-legend-row");
        row.append(symbolIcon(item.symbol, ink), el("span", "", item.label));
        block.append(row);
      }
      if (sym.items.length > MAX_ITEMS) block.append(el("div", "atl-legend-more", `+${sym.items.length - MAX_ITEMS} more`));
      blocks.push(block);
    }
    const size = layer.size.legend;
    if (size) {
      const block = el("div", "atl-legend-block");
      if (size.title) block.append(el("div", "atl-legend-title", size.title));
      for (const item of size.items) {
        const row = el("div", "atl-legend-row");
        row.append(symbolIcon("circle", "var(--atl-muted)", item.size), el("span", "", item.label));
        block.append(row);
      }
      blocks.push(block);
    }
    if (!blocks.length) continue;
    any = true;
    if (layers.length > 1) root.append(el("div", "atl-legend-layer", layer.name));
    root.append(...blocks);
  }
  return any ? root : null;
}
