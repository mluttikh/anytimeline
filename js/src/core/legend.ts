// The legend: colors, symbols and sizes of each layer, as HTML from the spec alone.

import { fmtNumber } from "./time";
import { stepped, SYMBOLS, type Tint } from "./scene";
import type { Focus, Hidden } from "./hiding";
import type { LayerSpec } from "./types";
import { tracePath } from "./renderers/symbols";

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
  const open = s >= 5;
  path.setAttribute("fill", open ? "none" : color);
  path.setAttribute("stroke", color);
  path.setAttribute("stroke-width", open ? "1.5" : "0");
  svg.append(path);
  return svg;
}

/** A small SVG of a bar in `color` (intervals layers). */
function barIcon(color: string): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("width", "16");
  svg.setAttribute("height", "16");
  svg.setAttribute("viewBox", "0 0 16 16");
  const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  for (const [k, v] of Object.entries({ x: "1", y: "4.5", width: "14", height: "7", rx: "1.5", fill: color })) rect.setAttribute(k, v);
  svg.append(rect);
  return svg;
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
  arc(x: number, y: number, r: number): void {
    this.d = `M${(x - r).toFixed(2)} ${y.toFixed(2)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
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
  counts?: boolean;
  /** A search changed the entries shown (the legend's size with them). */
  changed?: () => void;
}

/** Whether a label matches what was typed in a legend's search box (any part, any case). */
export function matches(label: string, query: string): boolean {
  return label.toLowerCase().includes(query.trim().toLowerCase());
}

/** The legend of the layers, in the theme's colors (`tint`: its accent, and its background's
 * step of the default palette). As a column right of the plot or a band above or below it,
 * which the view sets with a class (`atl-legend-column`, `atl-legend-band`). */
export function buildLegend(layers: LayerSpec[], tint: Tint, opts: LegendOptions = {}): HTMLElement | null {
  const { act, hover, hidden = (): Hidden => ({}), counts = false, changed } = opts;
  const root = el("div", "atl-legend");
  let any = false;
  for (const layer of layers) {
    const blocks: HTMLElement[] = [];
    const color = layer.color.legend;
    if (color?.kind === "categories") {
      const block = el("div", "atl-legend-block");
      if (color.title) block.append(el("div", "atl-legend-title", color.title));
      const symbol = layer.type === "events" ? (layer.symbol.values ? "circle" : (layer.symbol.value ?? "circle")) : null;
      const row = (item: (typeof color.items)[number], off: Set<string>): HTMLElement => {
        const r = el("div", off.has(item.label) ? "atl-legend-row atl-legend-off" : "atl-legend-row");
        const c = stepped(item.color, layer.color.steps, tint.dark);
        const icon = symbol ? symbolIcon(symbol, c) : layer.type === "values" ? lineIcon(c) : barIcon(c);
        r.append(icon, el("span", "", item.label));
        if (counts && item.count !== undefined) r.append(el("span", "atl-legend-count", fmtNumber(item.count)));
        if (act && color.hideable) hideable(r, color.title, item.label, off.has(item.label), act, hover);
        return r;
      };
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
      block.append(ramp);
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
    if (sym) {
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
