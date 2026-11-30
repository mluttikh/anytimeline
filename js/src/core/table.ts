// The marks as a table ("Show as table" in the ⋯ menu): the selection, or else the marks in
// the time range shown, as a table under the plot that sorts by a click on a column's name.
// At most TABLE_ROWS rows, with a count of all. Its columns are a tooltip's (exact), and the
// columns of each mark's row: from Python in a notebook (every column, as the card has),
// from the page in a saved page (the tooltip's columns saved with it). For screen readers a
// table is how a chart's data is read; for everyone, a way to copy values.

import type { Hit } from "./common";
import type { Match } from "./find";
import { hiddenAt } from "./hiding";
import * as picking from "./picking";
import { lowerBound } from "./scene";
import { fmtNumber } from "./time";
import type { TimelineView } from "./view";

/** The most rows the table lists (a count says how many more there are). */
export const TABLE_ROWS = 500;
/** How long the table waits after the view stops changing before it is made again (ms). */
const REFRESH_MS = 250;

/** A mark the table lists. */
interface Entry {
  hit: Hit;
  layer: string;
  /** Its index among its layer's (Python's). */
  index: number;
  x: number;
  x2: number;
  r: number;
  r2: number;
  lane: number;
  text: string;
}

/** A cell: its text and what it sorts by (a number, else the text). */
interface Cell {
  text: string;
  key: number | null;
  num: boolean;
}

/** The marks to list: the selected ones (`selection`), else those in the time range shown
 * in the lanes shown, not hidden by the legend. `missing`: marks counted but not held here
 * (a layer sent as levels shows bins: zoom in for its events). */
export function tableEntries(view: TimelineView): { list: Entry[]; selection: boolean; missing: number; binned: string[] } {
  const marks = view.marks;
  const selection = Object.values(marks).some((m) => m.length > 0);
  const order = view.xscale === "order";
  const [a, b] = [view.camera.left, view.camera.right];
  const list: Entry[] = [];
  let missing = 0;
  const binned: string[] = [];
  for (let li = 0; li < view.layers.length; li++) {
    const l = view.layers[li];
    const d = l.data;
    const name = d.spec.name;
    const push = (i: number) => list.push({ hit: { layer: li, index: i }, layer: name, index: l.index ? l.index[i] : i, x: d.time[i], x2: d.time[i], r: d.rank[i], r2: d.rank[i], lane: d.lane[i], text: d.text?.[i] ?? "" });
    if (selection) {
      for (const g of marks[name] ?? []) {
        const i = l.index ? lowerBound(l.index, g) : g;
        if (l.index ? i < l.index.length && l.index[i] === g : i >= 0 && i < d.count) push(i);
        else missing++;
      }
      continue;
    }
    if (l.detail?.shown) {
      binned.push(name);
      continue;
    }
    for (let i = 0; i < d.count; i++) {
      const x = order ? d.rank[i] : d.time[i];
      if (x < a || x > b || view.slot[d.lane[i]] < 0 || hiddenAt(d.hide, d.codes, i, d.numbers)) continue;
      push(i);
    }
  }
  for (let bi = 0; bi < view.bars.length; bi++) {
    const bars = view.bars[bi];
    const d = bars.data;
    const name = d.spec.name;
    const push = (i: number) => list.push({ hit: { layer: bi, index: i, bar: true }, layer: name, index: bars.globalIndex(i), x: d.start[i], x2: d.end[i], r: d.rankStart[i], r2: d.rankEnd[i], lane: d.lane[i], text: (d.text ?? d.states)?.[i] ?? "" });
    if (selection) {
      for (const g of marks[name] ?? []) {
        const i = bars.localIndex(g);
        if (i >= 0) push(i);
        else missing++;
      }
      continue;
    }
    for (let i = 0; i < d.count; i++) {
      const lo = order ? d.rankStart[i] : d.start[i];
      const hi = order ? d.rankEnd[i] : d.end[i];
      // a bar merged from short ones (levels) is not a row of the table
      if (hi < a || lo > b || bars.globalIndex(i) < 0 || view.slot[d.lane[i]] < 0 || hiddenAt(d.hide, d.codes, i, d.numbers)) continue;
      push(i);
    }
  }
  list.sort((p, q) => (order ? p.r - q.r : p.x - q.x) || p.lane - q.lane);
  return { list, selection, missing, binned };
}

/** The table under the plot: made when it opens, again when the view, the selection or
 * what is hidden changes (after REFRESH_MS of quiet). */
export class MarksTable {
  readonly el: HTMLDivElement;
  private readonly count: HTMLSpanElement;
  private readonly scroll: HTMLDivElement;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Counts the tables made: an answer from Python for an older one is dropped. */
  private made = 0;
  private columns: string[] = [];
  private rows: { entry: Entry; cells: Map<string, Cell> }[] = [];
  private sortBy: { column: string; up: boolean } | null = null;

  constructor(private readonly view: TimelineView) {
    this.el = document.createElement("div");
    this.el.className = "atl-table";
    this.el.setAttribute("role", "region");
    this.el.setAttribute("aria-label", "The marks as a table");
    this.el.hidden = true;
    // the plot's gestures and keys stay the plot's
    for (const type of ["pointerdown", "wheel", "dblclick", "keydown"]) this.el.addEventListener(type, (e) => e.stopPropagation());
    const head = document.createElement("div");
    head.className = "atl-table-head";
    this.count = document.createElement("span");
    this.count.className = "atl-table-count";
    this.count.setAttribute("aria-live", "polite");
    const copy = button("Copy", "Copy the table's rows (tab-separated, for a spreadsheet)", () => void this.copy());
    const close = button("Close", "Close the table", () => this.view.toggleTable(false));
    head.append(this.count, copy, close);
    this.scroll = document.createElement("div");
    this.scroll.className = "atl-table-scroll";
    this.el.append(head, this.scroll);
  }

  get isOpen(): boolean {
    return !this.el.hidden;
  }

  open(on: boolean): void {
    this.el.hidden = !on;
    clearTimeout(this.timer);
    if (on) this.make();
  }

  /** The view, the selection or what is hidden changed: make the table again soon. */
  refresh(): void {
    if (!this.isOpen) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.make(), REFRESH_MS);
  }

  destroy(): void {
    clearTimeout(this.timer);
  }

  private make(): void {
    const view = this.view;
    const made = ++this.made;
    const { list, selection, missing, binned } = tableEntries(view);
    const shown = list.slice(0, TABLE_ROWS);
    const all = list.length + missing;
    const what = selection ? "selected" : view.xscale === "order" ? "in view" : "in the time range shown";
    let text = all > shown.length ? `${fmtNumber(shown.length)} of ${fmtNumber(all)} marks ${what}` : `${fmtNumber(all)} mark${all === 1 ? "" : "s"} ${what}`;
    if (missing) text += ` (${fmtNumber(missing)} not loaded: zoom in on them)`;
    if (binned.length) text += ` · zoom in to list the events of ${binned.join(", ")}`;
    this.count.textContent = text;
    const laneKey = view.spec?.lanes.title || "lane";
    const build = (extra: Map<Entry, string[][]>) => {
      this.columns = [];
      const seen = new Set<string>();
      this.rows = shown.map((entry) => {
        const rows = picking.markRows(view, entry.hit, true) ?? [];
        const all = picking.withExtra(rows, extra.get(entry) ?? []);
        const hasLane = all.some((r) => r[0] === laneKey);
        const cells = new Map<string, Cell>();
        for (const r of all) {
          if (r[2] === "atl-tip-gap" || (!r[0] && !r[1])) continue;
          // the title: the mark's text (its lane is a column then), else its lane's name
          const name = r[2] === "atl-tip-title" ? (hasLane ? "text" : laneKey) : r[0] || "text";
          if (cells.has(name)) continue;
          cells.set(name, cellOf(name, r, entry));
          if (!seen.has(name)) {
            seen.add(name);
            this.columns.push(name);
          }
        }
        return { entry, cells };
      });
      this.render();
    };
    build(new Map());
    // each layer's columns of the rows listed, in one question per layer
    const ask = view.callbacks.onRows;
    if (!ask || !shown.length) return;
    const byLayer = new Map<string, Entry[]>();
    for (const e of shown) if (e.index >= 0) byLayer.set(e.layer, [...(byLayer.get(e.layer) ?? []), e]);
    const extra = new Map<Entry, string[][]>();
    void Promise.all(
      [...byLayer].map(([layer, entries]) =>
        ask(
          layer,
          entries.map((e) => e.index),
        ).then(
          (rows) => entries.forEach((e, k) => extra.set(e, rows[k] ?? [])),
          () => {}, // the table has what the browser holds
        ),
      ),
    ).then(() => {
      if (made === this.made && extra.size) build(extra);
    });
  }

  private sorted(): { entry: Entry; cells: Map<string, Cell> }[] {
    const s = this.sortBy;
    if (!s) return this.rows;
    const sign = s.up ? 1 : -1;
    return [...this.rows].sort((p, q) => {
      const a = p.cells.get(s.column);
      const b = q.cells.get(s.column);
      if (!a || !b) return a ? -1 : b ? 1 : 0; // empty cells last
      if (a.key !== null && b.key !== null) return sign * (a.key - b.key);
      return sign * a.text.localeCompare(b.text, undefined, { numeric: true });
    });
  }

  private render(): void {
    const table = document.createElement("table");
    const head = document.createElement("tr");
    for (const c of this.columns) {
      const th = document.createElement("th");
      th.scope = "col";
      const by = this.sortBy?.column === c ? this.sortBy : null;
      th.setAttribute("aria-sort", by ? (by.up ? "ascending" : "descending") : "none");
      const b = document.createElement("button");
      b.type = "button";
      b.className = "atl-table-sort";
      b.textContent = `${c}${by ? (by.up ? " ▲" : " ▼") : ""}`;
      b.title = `Sort by ${c}`;
      b.addEventListener("click", () => {
        this.sortBy = { column: c, up: this.sortBy?.column === c ? !this.sortBy.up : true };
        this.render();
        this.scroll.querySelector<HTMLButtonElement>(`th:nth-child(${this.columns.indexOf(c) + 1}) button`)?.focus();
      });
      th.append(b);
      if (this.rows.some((r) => r.cells.get(c)?.num)) th.classList.add("atl-num");
      head.append(th);
    }
    const thead = document.createElement("thead");
    thead.append(head);
    const body = document.createElement("tbody");
    for (const row of this.sorted()) {
      const tr = document.createElement("tr");
      tr.title = "Click: show this mark";
      tr.addEventListener("click", () => this.view.setFocus(matchOf(row.entry), true));
      for (const c of this.columns) {
        const td = document.createElement("td");
        const cell = row.cells.get(c);
        td.textContent = cell?.text ?? "";
        if (cell?.num) td.classList.add("atl-num");
        tr.append(td);
      }
      body.append(tr);
    }
    table.append(thead, body);
    this.scroll.replaceChildren(table);
  }

  /** The rows shown, tab-separated with the columns' names first (for a spreadsheet). */
  tsv(): string {
    const clean = (s: string) => s.replace(/[\t\n\r]+/g, " ");
    const lines = [this.columns.map(clean).join("\t")];
    for (const row of this.sorted()) lines.push(this.columns.map((c) => clean(row.cells.get(c)?.text ?? "")).join("\t"));
    return lines.join("\n");
  }

  private async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.tsv());
      this.view.flashNotice(`Copied ${fmtNumber(this.rows.length)} row${this.rows.length === 1 ? "" : "s"}`);
    } catch {
      this.view.flashNotice("Copying is not allowed here: select the table's text instead");
    }
  }
}

function button(text: string, tip: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "atl-button atl-small-button";
  b.textContent = text;
  b.dataset.tip = tip;
  b.addEventListener("click", onClick);
  return b;
}

/** A cell of a column: what it sorts by is the time, the length or the number, where the
 * column is one of those. */
function cellOf(name: string, r: picking.TipRow, e: Entry): Cell {
  const text = r[1];
  const num = r[2] === "atl-tip-num";
  let key: number | null = null;
  if (name === "time" || name === "start" || name === "at") key = e.x;
  else if (name === "end") key = e.x2;
  else if (name === "duration") key = e.x2 - e.x;
  else if (name === "order") key = e.r;
  else if (num) {
    const v = Number(text.replace(/[\s ,_%]/g, ""));
    key = Number.isFinite(v) ? v : null;
  }
  return { text, key, num };
}

function matchOf(e: Entry): Match {
  return { layer: e.layer, index: e.index, x: e.x, x2: e.x2, r: e.r, r2: e.r2, lane: e.lane, text: e.text };
}
