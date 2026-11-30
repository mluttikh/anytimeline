// The marks by keyboard: a tree of the plot, its groups, their lanes and the lanes' marks,
// after Zong and colleagues' "Rich screen reader experiences for accessible data
// visualization" (2022). A Tab stop of its own (`.atl-marks`, first in the plot), since the
// arrows pan the plot elsewhere: ↓ enters a level, ↑ leaves it, ← → move between siblings
// (between marks: the step of `.` and `,`), Home and End go to the first and the last,
// Enter selects the mark, Space folds a group or a lane with lanes under it, Esc goes back
// to the plot. Rings show where the keyboard is: the plot, a group, a lane, or the mark
// (its ring and its tooltip); a live region says it ("auth, 412 events, 3 of 5"; "authorized,
// time 08:14:03, user 4411, 3 of 412").

import type { Hit } from "./common";
import { placeCursor } from "./cursor";
import { type Match, revealLane, type StepFrom, stepHeld } from "./find";
import * as folding from "./folding";
import { openLaneMenu } from "./lanemenu";
import * as picking from "./picking";
import { fmtNumber } from "./time";
import type { TimelineView } from "./view";

/** Where the keyboard is: the plot, a lane (a group's header lane: the group), or the mark
 * in `view.focus`. */
export interface Nav {
  level: "plot" | "lane" | "mark";
  lane: number;
}

const PLOT: Nav = { level: "plot", lane: -1 };
/** Beyond any time or place of the data: a step from here finds the first or last mark. */
const FAR = 1e300;

/** The Tab stop of the marks, first in the plot, read by screen readers as an application
 * (it takes the arrows). */
export function marksStop(view: TimelineView): HTMLDivElement {
  const el = document.createElement("div");
  el.className = "atl-marks";
  el.tabIndex = 0;
  el.setAttribute("role", "application");
  el.setAttribute("aria-roledescription", "timeline marks");
  el.setAttribute("aria-label", "Marks: down arrow enters a level, up arrow leaves it, left and right arrows move, Enter selects, Escape leaves");
  el.addEventListener("focus", () => {
    view.nav = view.navAt && (view.navAt.level !== "mark" || view.focus) ? view.navAt : PLOT;
    view.root.classList.add("atl-navigating");
    if (view.nav.level === "mark") showTip(view);
    else sayWhere(view);
    view.requestRender();
  });
  el.addEventListener("blur", () => {
    view.navAt = view.nav;
    view.nav = null;
    view.root.classList.remove("atl-navigating");
    hideTip(view);
    view.requestRender();
  });
  el.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || !view.nav) return;
    let handled = true;
    switch (e.key) {
      case "ArrowDown":
        down(view);
        break;
      case "ArrowUp":
        up(view);
        break;
      case "ArrowLeft":
      case "ArrowRight":
        side(view, e.key === "ArrowRight");
        break;
      case "Home":
      case "End":
        end(view, e.key === "End");
        break;
      case "Enter":
        if (view.nav.level === "mark") select(view, e.shiftKey);
        else down(view);
        break;
      case " ":
        fold(view);
        break;
      case "Escape":
        view.root.focus({ preventScroll: true });
        break;
      case "ContextMenu":
      case "F10":
        if (e.key === "F10" && !e.shiftKey) handled = false;
        else laneMenu(view, el);
        break;
      default:
        handled = false; // the plot's other keys (t, f, ., …) still work here
    }
    if (!handled) return;
    e.preventDefault();
    e.stopPropagation();
    view.requestRender();
  });
  return el;
}

/** The group a lane is in (its header lane), or -1. */
export function groupOf(view: TimelineView, lane: number): number {
  const heads = folding.headerSet(view);
  const size = view.spec?.lanes.tree?.size;
  if (!heads || !size) return -1;
  for (const h of heads) if (lane > h && lane < h + size[h]) return h;
  return -1;
}

/** The lanes under `parent` shown now, top to bottom: under the plot (-1) the groups and the
 * lanes in none; under a group its lanes. A tree of lanes (spans) is read as its rows. */
export function childrenOf(view: TimelineView, parent: number): number[] {
  const heads = folding.headerSet(view);
  const out: number[] = [];
  for (const lane of view.laneAt) {
    const header = heads?.has(lane) ?? false;
    const group = groupOf(view, lane);
    if (parent < 0 ? header || group < 0 : group === parent && !header) out.push(lane);
  }
  return out;
}

/** Whether a lane is a group's header. */
export function isGroup(view: TimelineView, lane: number): boolean {
  return folding.headerSet(view)?.has(lane) ?? false;
}

function toLane(view: TimelineView, lane: number): void {
  hideTip(view);
  view.setFocus(null);
  view.nav = { level: "lane", lane };
  view.focusedLane = lane;
  view.pushHistory();
  view.glide(() => revealLane(view, lane));
  sayWhere(view);
}

/** ↓ (and Enter): into the groups and lanes, a group's lanes, a lane's marks. */
function down(view: TimelineView): void {
  const nav = view.nav!;
  if (nav.level === "plot") {
    const lanes = childrenOf(view, -1);
    // the first in sight
    const top = view.scrollY;
    const lane = lanes.find((l) => view.rowTop(view.slot[l]) >= top - 1) ?? lanes[0];
    if (lane === undefined) return tell(view, "No lanes");
    toLane(view, lane);
  } else if (nav.level === "lane" && isGroup(view, nav.lane)) {
    if (!view.open[nav.lane]) folding.toggleLane(view, nav.lane);
    const lanes = childrenOf(view, nav.lane);
    if (!lanes.length) return tell(view, "No lanes in this group");
    toLane(view, lanes[0]);
  } else if (nav.level === "lane") {
    const lane = nav.lane;
    // the first mark from the view's left edge on, else the last before its right edge
    const left = { x: view.camera.left, layer: null, index: -1 };
    const right = { x: view.camera.right, layer: null, index: -1 };
    void stepTo(view, lane, left, true, () => stepTo(view, lane, right, false, () => tell(view, "No marks in this lane")));
  }
}

/** ↑: out to the lane of the mark, the group of the lane, or the plot. */
function up(view: TimelineView): void {
  const nav = view.nav!;
  if (nav.level === "mark") {
    const lane = view.focus?.lane ?? nav.lane;
    hideTip(view);
    view.setFocus(null);
    view.nav = { level: "lane", lane };
    sayWhere(view);
  } else if (nav.level === "lane") {
    const group = groupOf(view, nav.lane);
    if (group >= 0) toLane(view, group);
    else {
      view.nav = PLOT;
      sayWhere(view);
    }
  }
}

/** ← →: the previous or next group or lane beside this one, or mark in the lane. */
function side(view: TimelineView, forward: boolean): void {
  const nav = view.nav!;
  if (nav.level === "lane") {
    const sibs = childrenOf(view, isGroup(view, nav.lane) ? -1 : groupOf(view, nav.lane));
    const next = sibs[sibs.indexOf(nav.lane) + (forward ? 1 : -1)];
    if (next === undefined) return tell(view, forward ? "The last" : "The first");
    toLane(view, next);
  } else if (nav.level === "mark" && view.focus) {
    const f = view.focus;
    const from = { x: view.xscale === "order" ? f.r : f.x, layer: f.layer, index: f.index };
    void stepTo(view, f.lane, from, forward, () => tell(view, forward ? "No later mark in this lane" : "No earlier mark in this lane"));
  }
}

/** Home, End: the first or the last group or lane beside this one, or mark in the lane. */
function end(view: TimelineView, last: boolean): void {
  const nav = view.nav!;
  if (nav.level === "lane") {
    const sibs = childrenOf(view, isGroup(view, nav.lane) ? -1 : groupOf(view, nav.lane));
    const to = last ? sibs[sibs.length - 1] : sibs[0];
    if (to !== undefined) toLane(view, to);
  } else if (nav.level === "mark" && view.focus) {
    void stepTo(view, view.focus.lane, { x: last ? FAR : -FAR, layer: null, index: -1 }, !last, () => {});
  }
}

/** The context-menu key (Shift+F10): the menu of the lane in focus (of the mark's lane), at
 * its name. */
function laneMenu(view: TimelineView, el: HTMLElement): void {
  const nav = view.nav!;
  const lane = nav.level === "mark" ? (view.focus?.lane ?? nav.lane) : nav.lane;
  const row = lane >= 0 ? view.slot[lane] : -1;
  if (row < 0) return tell(view, "Choose a lane first: ↓");
  hideTip(view);
  const y = view.plot().y - view.scrollY + view.rowTop(row) + view.rowH(row);
  openLaneMenu(view, lane, { x: 8, y }, el);
}

/** Space: fold or unfold the group or lane in focus (one with lanes under it). */
function fold(view: TimelineView): void {
  const nav = view.nav!;
  const size = view.spec?.lanes.tree?.size;
  if (nav.level !== "lane" || !size || !(size[nav.lane] > 1)) return;
  folding.toggleLane(view, nav.lane);
  sayWhere(view);
}

/** Enter on a mark: select it (Shift: add it or take it out). */
function select(view: TimelineView, toggle: boolean): void {
  const f = view.focus;
  if (!f) return;
  const spec = view.spec?.layers.find((l) => l.name === f.layer);
  if (view.selectionMode === "none" || !spec?.select || !view.callbacks.onGesture) return tell(view, "Marks are not selected here");
  view.callbacks.onGesture({ kind: "click", layer: f.layer, index: f.index, mode: toggle ? "toggle" : "replace" });
}

let stepping: Promise<void> = Promise.resolve();

/** Go to the next or previous mark of `lane` from `from` (as `.` and `,`, asking Python
 * when the browser has a window of the data), else `none()`. One step after another. */
function stepTo(view: TimelineView, lane: number, from: StepFrom, forward: boolean, none: () => void): Promise<void> {
  stepping = stepping.then(async () => {
    const scale = view.xscale;
    let m: Match | null;
    try {
      m = view.callbacks.onStep ? await view.callbacks.onStep(lane, from, forward, scale) : stepHeld(view, lane, from, forward, scale);
    } catch {
      m = stepHeld(view, lane, from, forward, scale);
    }
    if (!view.nav) return; // the keyboard went elsewhere meanwhile
    if (!m) return none();
    view.nav = { level: "mark", lane: m.lane };
    view.setFocus(m, true);
    showTip(view);
  });
  return stepping;
}

/** The mark in focus as the browser holds it (null: not held, as a window's mark out of it). */
export function hitOf(view: TimelineView, m: Match): Hit | null {
  const li = view.layers.findIndex((l) => l.data.spec.name === m.layer);
  if (li >= 0) {
    const l = view.layers[li];
    const i = l.index ? l.index.indexOf(m.index) : m.index;
    return i >= 0 && i < l.data.count ? { layer: li, index: i } : null;
  }
  const bi = view.bars.findIndex((b) => b.data.spec.name === m.layer);
  if (bi >= 0) {
    const i = view.bars[bi].localIndex(m.index);
    return i >= 0 ? { layer: bi, index: i, bar: true } : null;
  }
  return null;
}

/** Whether the tooltip shown is the keyboard's (the mark in focus), not the pointer's. */
const tipOfNav = new WeakSet<TimelineView>();

/** The focused mark's tooltip, as if the pointer rested on it: once the view stops gliding
 * there. */
function showTip(view: TimelineView): void {
  const show = () => {
    const f = view.focus;
    if (!f || view.nav?.level !== "mark") return;
    if (view.isGliding) return void requestAnimationFrame(show);
    const hit = hitOf(view, f);
    const row = view.slot[f.lane];
    if (!hit || row === undefined || row < 0) {
      hideTip(view);
      return say(view, markText(view, f, null));
    }
    // said as the tooltip shows it (again with what Python adds to it), else from its rows
    view.tipShown = (rows) => say(view, markText(view, f, rows));
    say(view, markText(view, f, picking.markRows(view, hit, false)));
    const plot = view.plot();
    const at = view.xscale === "order" ? f.r : f.x;
    view.pointer = { x: plot.x + view.camera.toPx(at), y: plot.y - view.scrollY + view.rowMid(row) };
    tipOfNav.add(view);
    picking.setHovered(view, hit);
    clearTimeout(view.tipTimer);
    view.tipTimer = undefined;
    picking.showTooltip(view);
    placeCursor(view);
  };
  show();
}

function hideTip(view: TimelineView): void {
  view.tipShown = null;
  if (!tipOfNav.has(view)) return;
  tipOfNav.delete(view);
  view.pointer = null;
  picking.setHovered(view, null);
  placeCursor(view);
}

/** A ring around where the keyboard is: the plot's marks, a lane (its name and its marks)
 * or a group (its header and lanes). The mark's ring is drawFocus's. */
export function drawNav(view: TimelineView, ctx: CanvasRenderingContext2D, plot: { x: number; y: number; w: number; h: number }, laneTop: number): void {
  const nav = view.nav;
  if (!nav || nav.level === "mark") return;
  ctx.save();
  ctx.strokeStyle = view.theme.accent;
  ctx.lineWidth = 2;
  if (nav.level === "plot") {
    ctx.strokeRect(plot.x + 1, plot.y + 1, plot.w - 2, plot.h - 2);
    ctx.restore();
    return;
  }
  const row = view.slot[nav.lane];
  if (row === undefined || row < 0) return ctx.restore();
  // a group: down to its last lane shown
  let last = row;
  const size = view.spec?.lanes.tree?.size;
  if (isGroup(view, nav.lane) && size) for (let l = nav.lane + 1; l < nav.lane + size[nav.lane]; l++) if (view.slot[l] >= 0) last = view.slot[l];
  const y = laneTop + view.rowTop(row);
  const y2 = laneTop + view.rowTop(last) + view.rowH(last);
  ctx.beginPath();
  ctx.rect(0, plot.y, plot.x + plot.w, plot.h);
  ctx.clip();
  ctx.beginPath();
  ctx.roundRect(2, y + 1, plot.x + plot.w - 4, y2 - y - 2, 4);
  ctx.stroke();
  ctx.restore();
}

// ------------------------------------------------------------------ what is said

/** The live region the keyboard's place is said in: polite, and read whole. */
export function announcer(): HTMLDivElement {
  const el = document.createElement("div");
  el.className = "atl-announce";
  el.setAttribute("role", "status");
  el.setAttribute("aria-live", "polite");
  el.setAttribute("aria-atomic", "true");
  return el;
}

/** Quiet before a place is said (ms): quick presses say only where they end. */
export const SAY_MS = 150;
const sayTimers = new WeakMap<TimelineView, ReturnType<typeof setTimeout>>();

/** Say `text` in the live region, once the keys have been quiet for SAY_MS. The same text
 * again (a second "The last") is said again. */
export function say(view: TimelineView, text: string): void {
  clearTimeout(sayTimers.get(view));
  sayTimers.set(
    view,
    setTimeout(() => {
      const el = view.announceEl;
      el.textContent = el.textContent === text ? `${text}\u00a0` : text;
    }, SAY_MS),
  );
}

/** Show a notice and say it. */
function tell(view: TimelineView, text: string): void {
  view.flashNotice(text);
  say(view, text);
}

/** Say where the keyboard is: the plot, a group or a lane (a mark: its tooltip says it). */
function sayWhere(view: TimelineView): void {
  const nav = view.nav;
  if (!nav || nav.level === "mark") return;
  say(view, nav.level === "plot" ? plotText(view) : laneText(view, nav.lane));
}

/** `n` things: "1 lane", "412 events". */
function count(n: number, word: string): string {
  return `${fmtNumber(n)} ${word}${n === 1 ? "" : "s"}`;
}

/** The plot: its title and what it shows (the counts by the title, and its lanes). */
export function plotText(view: TimelineView): string {
  const title = view.titleText() || "Timeline";
  const info = view.infoText
    .split("·")
    .map((s) => s.trim())
    .filter(Boolean);
  const parts = [title, ...info];
  // the counts name the lanes, unless there are groups or a tree of them
  if (view.spec?.lanes.tree) parts.push(count((view.spec.lanes.names.length ?? 0) - (folding.headerSet(view)?.size ?? 0), "lane"));
  return [...parts, "down arrow goes into them"].join(", ");
}

/** A group or a lane: its name, what is under it, its marks, folded or not, its place. */
export function laneText(view: TimelineView, lane: number): string {
  const name = view.spec?.lanes.names[lane] ?? "";
  const size = view.spec?.lanes.tree?.size;
  const under = size && lane < size.length ? size[lane] - 1 : 0;
  const group = isGroup(view, lane);
  const parts = [name];
  const lanes = [lane];
  if (group) {
    parts.push("group", count(under, "lane"));
    for (let l = lane + 1; l <= lane + under; l++) lanes.push(l);
  } else if (under > 0) parts.push(`${count(under, "lane")} under it`);
  parts.push(...countsText(view, lanes));
  if (under > 0) parts.push(view.open[lane] ? "open" : "folded");
  const sibs = childrenOf(view, group ? -1 : groupOf(view, lane));
  const at = sibs.indexOf(lane);
  if (at >= 0) parts.push(`${at + 1} of ${sibs.length}`);
  return parts.join(", ");
}

/** The events and bars in some lanes, as the browser knows them: a layer sent as levels by
 * its coarsest bins (each counts its events); bars sent as levels are not counted (their
 * levels merge short bars), and then nothing is said rather than too few. */
export function countsText(view: TimelineView, lanes: number[]): string[] {
  let events = 0;
  let bars = 0;
  let unknown = false;
  const span = (starts: Uint32Array, lane: number) => (lane + 1 < starts.length ? starts[lane + 1] - starts[lane] : 0);
  for (const l of view.layers) {
    if (l.detail) {
      const bins = l.detail.coarsest(view.xscale) ?? l.detail.coarsest("time");
      if (!bins) {
        unknown = true;
        continue;
      }
      for (const lane of lanes) for (let k = bins.laneStarts[lane] ?? 0; k < (bins.laneStarts[lane + 1] ?? 0); k++) events += bins.n[k];
    } else for (const lane of lanes) events += span(l.data.laneStarts, lane);
  }
  for (const b of view.bars) {
    if (b.detail) unknown = true;
    else for (const lane of lanes) bars += span(b.data.laneStarts, lane);
  }
  const out: string[] = [];
  if (events) out.push(count(events, "event"));
  if (bars) out.push(count(bars, "bar"));
  if (!out.length && !unknown) out.push("no marks");
  return out;
}

/** A mark: its tooltip's rows (not its lane: that was said), and its place in the lane. */
export function markText(view: TimelineView, f: Match, rows: picking.TipRow[] | null): string {
  const laneKey = view.spec?.lanes.title || "lane";
  const laneName = view.spec?.lanes.names[f.lane] ?? "";
  // not the lane (said when the keyboard came into it), as a row or as the title of a mark
  // without text of its own
  const said = (r: picking.TipRow) => r[0] === laneKey || (r[2] === "atl-tip-title" && r[1] === laneName);
  let parts: string[];
  if (rows) parts = rows.filter((r) => r[1] && r[2] !== "atl-tip-gap" && !said(r)).map((r) => (r[0] ? `${r[0]} ${r[1]}` : r[1]));
  else {
    const time = view.xscale === "order" ? `#${fmtNumber(Math.round(f.r) + 1)}` : (view.axis?.formatFull(f.x) ?? "");
    parts = [f.text, time].filter(Boolean);
  }
  const place = placeOf(view, f);
  if (place) parts.push(place);
  return parts.join(", ");
}

/** "3 of 412": the mark among its layer's in its lane, when the browser holds them all. */
function placeOf(view: TimelineView, f: Match): string {
  const hit = hitOf(view, f);
  if (!hit) return "";
  let starts: Uint32Array;
  if (hit.bar) {
    const b = view.bars[hit.layer];
    if (b.detail || b.data.index) return "";
    starts = b.data.laneStarts;
  } else {
    const l = view.layers[hit.layer];
    if (l.detail || l.index) return "";
    starts = l.data.laneStarts;
  }
  if (f.lane + 1 >= starts.length) return "";
  return `${fmtNumber(hit.index - starts[f.lane] + 1)} of ${fmtNumber(starts[f.lane + 1] - starts[f.lane])}`;
}
