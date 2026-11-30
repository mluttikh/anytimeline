// The header: title, counts, and the toolbar of icon buttons: the tools and Time/Order, the
// whole timeline, clearing the selection, full screen, and a
// menu (⋯) with the rest (previous view, legend, display, export, mouse and keys), each
// with its key. The hint for the active tool shows when the tool changes and when the plot
// first gets the focus, then fades: the pressed button and the cursor say the rest.

import type { ExportEntry, ExportHow } from "./export";
import { ICONS } from "./icons";
import { ROW, roving } from "./roving";
import type { XScale } from "./types";

export type Tool = "pan" | "zoom" | "select" | "measure";
export const TOOLS: Tool[] = ["pan", "zoom", "select", "measure"];

/** A button of the toolbar, as `Timeline(toolbar=[...])` names it. */
export type ToolbarButton = Tool | "scale" | "home" | "clear" | "fullscreen" | "menu";
/** The toolbar: shown, shown on hover (or with the focus), none, or some buttons. */
export type ToolbarShow = boolean | "hover" | ToolbarButton[];

export interface ToolbarActions {
  tool(tool: Tool): void;
  xscale(xscale: XScale): void;
  previous(): void;
  home(): void;
  clear(): void;
  legend(): void;
  fullscreen(): void;
  /** The Export menu's entries, for what this page can do now. */
  exportEntries(): ExportEntry[];
  /** Copy, download or save a picture (an entry of the Export menu). */
  exportImage(how: ExportHow): void;
  help(): void;
  /** Text size in px, or null to go back to the default. */
  fontSize(px: number | null): void;
  /** Mark size as a factor of the layers' own, or null for 1. */
  markScale(factor: number | null): void;
  /** Spread overlapping events over sub-rows (dodging), or draw them on the lane's line. */
  dodge(on: boolean): void;
  /** Show the measures, or hide them all (and the bands they take). */
  measures(on: boolean): void;
  /** A range button (ranges=): show this span (ticks), or the whole timeline (null). */
  range(span: number | null): void;
  /** Show the marks as a table under the plot, or close it. */
  table(): void;
}

export interface ToolbarState {
  tool: Tool;
  /** Tools on offer (Select only when something can be selected). */
  tools: Tool[];
  xscale: XScale;
  /** Time is off for data with an order only. */
  timeAvailable: boolean;
  /** Order is off for plots of samples only (values layers): there is no order of events. */
  orderAvailable: boolean;
  canGoBack: boolean;
  zoomed: boolean;
  selected: number;
  legend: boolean;
  hasLegend: boolean;
  fullscreen: boolean;
  fullscreenAvailable: boolean;
  fontSize: number;
  markScale: number;
  dodge: boolean;
  /** Whether any layer spreads its events (the switch shows only then). */
  dodges: boolean;
  /** Whether the measures are shown. */
  measures: boolean;
  /** Whether there are measures (the switch shows only then). */
  hasMeasures: boolean;
  /** ranges=: the range buttons, and the span the view shows (ticks). */
  ranges: { label: string; span: number | null }[];
  span: number;
  /** Whether the marks show as a table. */
  table: boolean;
}

/** How long the hint stays after the tool changes (ms) before it fades. */
export const HINT_MS = 2600;

/** The plot's text sizes in px: `least` is what Python's font_size takes (8, for small
 * multiples); the Display panel's steps go no lower than `min` (smaller text is hard to
 * read), and never up when stepping down from a smaller size. */
export const FONT_SIZES = { least: 8, min: 11, max: 24, default: 12 };
/** The mark sizes the Display panel steps through (factors of the layers' own sizes). */
export const MARK_SCALES = [0.5, 0.75, 1, 1.25, 1.5, 2];

const TOOL_TIPS: Record<Tool, string> = {
  pan: "Pan: drag to move through time and lanes · key p",
  zoom: "Zoom: drag over a time range to show it; click to zoom in, Alt-click to zoom out · key z",
  select: "Select: drag a box, or click an event; Shift adds, Alt removes · key s",
  measure: "Measure: drag from one mark's start or end to another's; double-click a bar for its length · key m measures from the keyboard",
};

/** What a drag does with each tool: the hint next to the counts. */
export const HINTS: Record<Tool, string> = {
  pan: "Drag: pan · Shift-drag: zoom to a range",
  zoom: "Drag: zoom to a time range · Alt-click: zoom out",
  select: "Drag: select a box · Shift: add · Alt: remove",
  measure: "Drag: measure between edges · Shift: a free time · double-click: a bar's length",
};

/** An entry of the ⋯ menu: its name and its key. */
function menuItem(text: string, label: string, key: string, onClick: () => void, role = "menuitem"): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "atl-button atl-menu-item";
  b.setAttribute("role", role);
  b.setAttribute("aria-label", label);
  const name = document.createElement("span");
  name.className = "atl-menu-name";
  name.textContent = text;
  const k = document.createElement("kbd");
  k.className = "atl-menu-key";
  k.textContent = key;
  b.append(name, k);
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    onClick();
  });
  return b;
}

/** Arrow keys move between a menu's entries (Esc closes it: the view handles that). */
function arrowKeys(menu: HTMLElement): void {
  menu.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    e.stopPropagation();
    const items = [...menu.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")].filter((b) => !b.hidden);
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
  });
}

function button(icon: string, label: string, tip: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "atl-button atl-icon-button";
  b.innerHTML = icon;
  b.setAttribute("aria-label", label);
  b.dataset.tip = tip; // shown at once by Tips (tips.ts), not the browser's slow title
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    onClick();
  });
  return b;
}

function textButton(text: string, label: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "atl-button atl-small-button";
  b.textContent = text;
  b.setAttribute("aria-label", label);
  b.dataset.tip = label;
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    onClick();
  });
  return b;
}

export class Toolbar {
  readonly element: HTMLDivElement;
  readonly hint: HTMLSpanElement;
  private readonly toolButtons: Record<Tool, HTMLButtonElement>;
  private readonly toolGroup: HTMLDivElement;
  private readonly scaleButtons: Record<XScale, HTMLButtonElement>;
  private readonly back: HTMLButtonElement;
  private readonly home: HTMLButtonElement;
  private readonly clear: HTMLButtonElement;
  private readonly legend: HTMLButtonElement;
  private readonly full: HTMLButtonElement;
  private readonly moreButton: HTMLButtonElement;
  private readonly moreMenu: HTMLDivElement;
  private readonly popover: HTMLDivElement;
  private readonly exportMenu: HTMLDivElement;
  private readonly scaleGroup: HTMLDivElement;
  private hintTimer: ReturnType<typeof setTimeout> | undefined;
  /** The buttons `Timeline(toolbar=[...])` shows; null: all. */
  private allowed: Set<string> | null = null;
  private last: ToolbarState | null = null;
  private readonly actions: ToolbarActions;
  private readonly sizeLabel: HTMLSpanElement;
  private readonly markLabel: HTMLSpanElement;
  private readonly dodgeBox: HTMLInputElement;
  private readonly dodgeRow: HTMLLabelElement;
  private readonly measuresBox: HTMLInputElement;
  private readonly measuresRow: HTMLLabelElement;
  private fontSize = FONT_SIZES.default;
  private markScale = 1;

  /** A press outside the menus closes them. */
  private closePopover = (e: Event): void => {
    if (this.menuOpen && !this.moreButton.parentElement?.contains(e.target as Node)) this.closeMenus();
  };

  /** Whether the ⋯ menu, the Display panel or the Export menu is open. */
  get menuOpen(): boolean {
    return !this.moreMenu.hidden || !this.popover.hidden || !this.exportMenu.hidden;
  }

  /** Close the ⋯ menu, the Display panel and the Export menu. */
  closeMenus(): void {
    // the focus in a menu that closes goes back to the plot, where the keys work
    const menus = [this.moreMenu, this.popover, this.exportMenu];
    if (menus.some((m) => !m.hidden && m.contains(document.activeElement))) {
      this.element.closest<HTMLElement>(".atl-root")?.focus({ preventScroll: true });
    }
    this.moreMenu.hidden = true;
    this.popover.hidden = true;
    this.exportMenu.hidden = true;
    this.moreButton.setAttribute("aria-expanded", "false");
  }

  /** Open or close the ⋯ menu. */
  toggleMore(open = this.moreMenu.hidden): void {
    this.closeMenus();
    this.moreMenu.hidden = !open;
    this.moreButton.setAttribute("aria-expanded", String(open));
    if (open) this.moreMenu.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({ preventScroll: true });
  }

  /** Open or close the Display panel (from the ⋯ menu). */
  togglePopover(open = this.popover.hidden): void {
    this.closeMenus();
    this.popover.hidden = !open;
    this.moreButton.setAttribute("aria-expanded", String(open));
  }

  /** Whether the Export menu is open. */
  get exportOpen(): boolean {
    return !this.exportMenu.hidden;
  }

  /** Open or close the Export menu (from the ⋯ menu, key e): its entries are what works now. */
  toggleExport(open = this.exportMenu.hidden): void {
    this.closeMenus();
    this.exportMenu.hidden = !open;
    this.moreButton.setAttribute("aria-expanded", String(open));
    if (!open) return;
    const items = this.actions.exportEntries().map((entry) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "atl-button atl-export-item";
      b.setAttribute("role", "menuitem");
      b.dataset.how = entry.how;
      const label = document.createElement("span");
      label.textContent = entry.label;
      const note = document.createElement("span");
      note.className = "atl-export-note";
      note.textContent = entry.note;
      b.append(label, note);
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        this.toggleExport(false);
        this.actions.exportImage(entry.how);
      });
      return b;
    });
    this.exportMenu.replaceChildren(...items);
    items[0]?.focus({ preventScroll: true });
  }

  /** Show the hint for a while (the tool changed, or the plot got the focus), then fade it. */
  flashHint(): void {
    clearTimeout(this.hintTimer);
    this.hint.classList.add("atl-shown");
    this.hintTimer = setTimeout(() => this.hint.classList.remove("atl-shown"), HINT_MS);
  }

  destroy(): void {
    clearTimeout(this.hintTimer);
    document.removeEventListener("pointerdown", this.closePopover, true);
  }

  constructor(actions: ToolbarActions) {
    this.actions = actions;
    this.element = document.createElement("div");
    this.element.className = "atl-toolbar";
    this.element.setAttribute("role", "toolbar");
    this.element.setAttribute("aria-label", "Plot tools");
    this.hint = document.createElement("span");
    this.hint.className = "atl-hint";
    this.hint.setAttribute("aria-hidden", "true"); // the buttons' names and tips say it

    // ranges=: buttons for spans of time, first (shown with toolbar=False too: asked for)
    this.rangeGroup = document.createElement("div");
    this.rangeGroup.className = "atl-group atl-ranges";
    this.rangeGroup.setAttribute("role", "group");
    this.rangeGroup.setAttribute("aria-label", "Show a range");
    this.rangeGroup.hidden = true;
    this.element.append(this.rangeGroup);

    this.toolGroup = document.createElement("div");
    this.toolGroup.className = "atl-group";
    this.toolButtons = {
      pan: button(ICONS.pan, "Pan", TOOL_TIPS.pan, () => actions.tool("pan")),
      zoom: button(ICONS.zoom, "Zoom", TOOL_TIPS.zoom, () => actions.tool("zoom")),
      select: button(ICONS.select, "Select", TOOL_TIPS.select, () => actions.tool("select")),
      measure: button(ICONS.measure, "Measure", TOOL_TIPS.measure, () => actions.tool("measure")),
    };
    this.toolGroup.append(...TOOLS.map((t) => this.toolButtons[t]));

    const scale = document.createElement("div");
    scale.className = "atl-group";
    this.scaleGroup = scale;
    this.scaleButtons = {
      time: button(ICONS.time, "Time", "Time: events at their time · key t", () => actions.xscale("time")),
      order: button(ICONS.order, "Order", "Order: events in the order they happened, evenly spaced · key t", () => actions.xscale("order")),
    };
    scale.append(this.scaleButtons.time, this.scaleButtons.order);

    this.home = button(ICONS.home, "Whole timeline", "The whole timeline · key 0, or double-click with Pan", actions.home);
    this.clear = button(ICONS.close, "Clear the selection", "Clear the selection · Esc", actions.clear);
    this.clear.classList.add("atl-clear");
    this.full = button(ICONS.expand, "Full screen", "Full screen · key f, Esc to leave", actions.fullscreen);

    // ⋯: a menu with the rest; Display and Export open under it, in its place
    const more = document.createElement("div");
    more.className = "atl-popover-anchor";
    this.moreButton = button(ICONS.more, "More", "More: previous view, legend, display, export, mouse and keys", () => this.toggleMore());
    this.moreButton.setAttribute("aria-haspopup", "menu");
    this.moreButton.setAttribute("aria-expanded", "false");
    const pick = (act: () => void) => () => {
      this.closeMenus();
      act();
    };
    this.back = menuItem("Previous view", "Previous view", "Backspace", pick(actions.previous));
    this.legend = menuItem("Legend", "Legend", "l", pick(actions.legend), "menuitemcheckbox");
    const display = menuItem("Display…", "Display", "", () => this.togglePopover(true));
    display.setAttribute("aria-haspopup", "true");
    const exporting = menuItem("Export image…", "Export image", "e", () => this.toggleExport(true));
    exporting.setAttribute("aria-haspopup", "menu");
    const help = menuItem("Mouse and keys", "Mouse and keys", "?", pick(actions.help));
    this.tableItem = menuItem("Show as table", "Show as table", "", pick(actions.table), "menuitemcheckbox");
    this.moreMenu = document.createElement("div");
    this.moreMenu.className = "atl-popover atl-toolbar-menu";
    this.moreMenu.hidden = true;
    this.moreMenu.setAttribute("role", "menu");
    this.moreMenu.setAttribute("aria-label", "More");
    this.moreMenu.append(this.back, this.legend, display, this.tableItem, exporting, help);
    this.moreMenu.addEventListener("pointerdown", (e) => e.stopPropagation());
    arrowKeys(this.moreMenu);

    // Export: copy, download and save (its entries are built when it opens)
    this.exportMenu = document.createElement("div");
    this.exportMenu.className = "atl-popover atl-toolbar-menu atl-export-menu";
    this.exportMenu.hidden = true;
    this.exportMenu.setAttribute("role", "menu");
    this.exportMenu.setAttribute("aria-label", "Export image");
    this.exportMenu.addEventListener("pointerdown", (e) => e.stopPropagation());
    arrowKeys(this.exportMenu);

    // Display: text size, mark size (− value + Reset), spreading and measures shown
    this.popover = document.createElement("div");
    this.popover.className = "atl-popover";
    this.popover.hidden = true;
    this.popover.setAttribute("role", "group");
    this.popover.setAttribute("aria-label", "Display");
    const row = (title: string, ...items: HTMLElement[]) => {
      const label = document.createElement("span");
      label.className = "atl-popover-label";
      label.textContent = title;
      const r = document.createElement("div");
      r.className = "atl-popover-row";
      r.append(label, ...items);
      return r;
    };
    const step = (delta: number) => () => {
      const to = Math.min(FONT_SIZES.max, this.fontSize + delta);
      if (to >= FONT_SIZES.min || delta > 0) actions.fontSize(Math.max(to, Math.min(this.fontSize, FONT_SIZES.min)));
    };
    this.sizeLabel = document.createElement("span");
    this.sizeLabel.className = "atl-size";
    const markStep = (delta: number) => () => {
      const i = MARK_SCALES.reduce((best, s, k) => (Math.abs(s - this.markScale) < Math.abs(MARK_SCALES[best] - this.markScale) ? k : best), 0);
      actions.markScale(MARK_SCALES[Math.max(0, Math.min(MARK_SCALES.length - 1, i + delta))]);
    };
    this.markLabel = document.createElement("span");
    this.markLabel.className = "atl-size";
    this.dodgeBox = document.createElement("input");
    this.dodgeBox.type = "checkbox";
    this.dodgeBox.addEventListener("change", () => actions.dodge(this.dodgeBox.checked));
    this.dodgeRow = document.createElement("label");
    this.dodgeRow.className = "atl-popover-row atl-popover-check";
    this.dodgeRow.dataset.tip = "Spread events that would overlap over the lane's height · key d";
    this.dodgeRow.append(this.dodgeBox, document.createTextNode("Spread overlapping events"));
    this.measuresBox = document.createElement("input");
    this.measuresBox.type = "checkbox";
    this.measuresBox.addEventListener("change", () => actions.measures(this.measuresBox.checked));
    this.measuresRow = document.createElement("label");
    this.measuresRow.className = "atl-popover-row atl-popover-check";
    this.measuresRow.dataset.tip = "Show the measures, or hide them all (they stay in plot.notes)";
    this.measuresRow.append(this.measuresBox, document.createTextNode("Show measures"));
    this.popover.append(
      row("Text size", textButton("−", "Smaller text", step(-1)), this.sizeLabel, textButton("+", "Larger text", step(1)), textButton("Reset", "Default text size", () => actions.fontSize(null))),
      row("Mark size", textButton("−", "Smaller marks", markStep(-1)), this.markLabel, textButton("+", "Larger marks", markStep(1)), textButton("Reset", "Default mark size", () => actions.markScale(null))),
      this.dodgeRow,
      this.measuresRow,
    );
    this.popover.addEventListener("pointerdown", (e) => e.stopPropagation());
    more.append(this.moreButton, this.moreMenu, this.popover, this.exportMenu);
    document.addEventListener("pointerdown", this.closePopover, true);

    this.element.append(this.toolGroup, scale, this.home, this.clear, this.full, more);
    // one Tab stop: the arrows move between the buttons (the ARIA toolbar pattern); on ⋯,
    // the down arrow opens its menu (the menu button's)
    this.refreshStop = roving(this.element, () => this.buttons(), ROW);
    this.moreButton.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      e.stopPropagation();
      this.toggleMore(true);
    });
  }

  private refreshStop: () => void;
  private tableItem: HTMLButtonElement;

  /** The toolbar's own buttons, left to right (not those of its menus). */
  private buttons(): HTMLElement[] {
    return [...this.rangeButtons.map((r) => r.b), ...TOOLS.map((t) => this.toolButtons[t]), this.scaleButtons.time, this.scaleButtons.order, this.home, this.clear, this.full, this.moreButton];
  }

  /** Which toolbar to show (`Timeline(toolbar=)`): all of it, on hover, none, or some
   * buttons. The keys work in every case. */
  configure(show: ToolbarShow): void {
    // none: the buttons go, the menus the keys open (e) stay
    this.element.classList.toggle("atl-toolbar-none", show === false);
    this.element.classList.toggle("atl-toolbar-hover", show === "hover");
    this.allowed = Array.isArray(show) ? new Set(show) : null;
    if (this.last) this.update(this.last);
  }

  private rangeGroup: HTMLDivElement;
  private rangeKey = "";
  private rangeButtons: { b: HTMLButtonElement; label: string; span: number | null; tip: string }[] = [];

  /** The range buttons: made again when the ranges change; the one the view shows pressed,
   * and on the Order scale those of a span grayed (a span is of time). */
  private updateRanges(s: ToolbarState): void {
    const key = JSON.stringify(s.ranges);
    if (key !== this.rangeKey) {
      this.rangeKey = key;
      this.rangeButtons = s.ranges.map((r) => {
        const tip = r.span === null ? "The whole timeline" : `The last ${r.label} in view (or of the data)`;
        const b = textButton(r.label, r.span === null ? "Whole timeline" : `Show ${r.label}`, () => this.actions.range(r.span));
        b.classList.add("atl-range");
        return { b, label: r.label, span: r.span, tip };
      });
      this.rangeGroup.replaceChildren(...this.rangeButtons.map((r) => r.b));
      this.rangeGroup.hidden = this.rangeButtons.length === 0;
    }
    for (const r of this.rangeButtons) {
      const on = r.span === null ? !s.zoomed : s.xscale === "time" && Math.abs(s.span - r.span) <= r.span * 0.01;
      r.b.setAttribute("aria-pressed", String(on));
      r.b.disabled = r.span !== null && s.xscale !== "time";
      r.b.dataset.tip = r.b.disabled ? `${r.label}: on the Time scale (a span of time)` : r.tip;
    }
  }

  private has(button: ToolbarButton): boolean {
    return !this.allowed || this.allowed.has(button);
  }

  update(s: ToolbarState): void {
    this.last = s;
    this.updateRanges(s);
    const shown = TOOLS.filter((t) => s.tools.includes(t) && this.has(t));
    for (const t of TOOLS) {
      const b = this.toolButtons[t];
      b.hidden = !shown.includes(t);
      b.classList.toggle("atl-last", t === shown[shown.length - 1]);
      b.setAttribute("aria-pressed", String(s.tool === t));
    }
    for (const xs of ["time", "order"] as XScale[]) {
      this.scaleButtons[xs].setAttribute("aria-pressed", String(s.xscale === xs));
    }
    // a grayed button's tip says why it is grayed
    this.scaleButtons.time.disabled = !s.timeAvailable;
    this.scaleButtons.time.dataset.tip = s.timeAvailable ? "Time: events at their time · key t" : "Time: off, the data has an order but no times";
    this.scaleButtons.order.disabled = !s.orderAvailable;
    this.scaleButtons.order.dataset.tip = s.orderAvailable
      ? "Order: events in the order they happened, evenly spaced · key t"
      : "Order: off, samples (values layers) have no order of events";
    this.back.disabled = !s.canGoBack;
    this.home.disabled = !s.zoomed;
    this.home.dataset.tip = s.zoomed ? "The whole timeline · key 0, or double-click with Pan" : "The whole timeline · key 0 (shown already)";
    this.scaleGroup.hidden = !this.has("scale");
    this.home.hidden = !this.has("home");
    this.moreButton.hidden = !this.has("menu"); // its key's menus (e) still open in its place
    this.clear.hidden = s.selected === 0 || !this.has("clear");
    this.clear.dataset.tip = `Clear the selection (${s.selected} selected) · Esc`;
    this.legend.hidden = !s.hasLegend;
    this.legend.setAttribute("aria-checked", String(s.legend));
    this.tableItem.setAttribute("aria-checked", String(s.table));
    this.full.hidden = !s.fullscreenAvailable || !this.has("fullscreen");
    this.full.innerHTML = s.fullscreen ? ICONS.collapse : ICONS.expand;
    this.full.setAttribute("aria-label", s.fullscreen ? "Leave full screen" : "Full screen");
    this.full.dataset.tip = s.fullscreen ? "Leave full screen · key f or Esc" : "Full screen · key f, Esc to leave";
    this.hint.textContent = HINTS[s.tool];
    this.fontSize = s.fontSize;
    this.sizeLabel.textContent = `${s.fontSize} px`;
    this.markScale = s.markScale;
    this.markLabel.textContent = `×${Number(s.markScale.toFixed(2))}`;
    this.dodgeBox.checked = s.dodge;
    this.dodgeRow.hidden = !s.dodges;
    this.measuresBox.checked = s.measures;
    this.measuresRow.hidden = !s.hasMeasures;
    this.refreshStop();
  }
}
