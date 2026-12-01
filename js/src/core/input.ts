// Input: the pointer (pan, zoom and select drags, clicks, the wheel, taps) and keys.

import { type Box, type BoxKind, boxMode, clickMode, DOUBLE_CLICK_MS, type DragMode, globalIndex, MIN_BOX, type SelectMode } from "./common";
import * as folding from "./folding";
import * as drawing from "./drawing";
import * as picking from "./picking";
import * as measure from "./measure";
import * as overviewStrip from "./overview";
import { closeCard, openCard } from "./card";
import { placeCursor } from "./cursor";
import { axisTicks } from "./rendering";
import { openGoto } from "./goto";
import { openLaneMenu } from "./lanemenu";
import { askText, markOf, type MeasureLabel, type MeasurePlace, type NoteMeasure } from "./notes";
import type { MenuItem, TimelineView } from "./view";

export function cancelDrag(view: TimelineView): void {
  if (view.drag?.mode === "measure") view.measureDraft = null;
  view.drag = null;
  view.box = null;
  view.handleDrag = null;
  view.lineDrag = null;
  view.stage.classList.remove("atl-panning");
  view.requestRender();
}

export function bindInput(view: TimelineView): void {
  const stage = view.stage;
  // focus that came with a click shows no ring (the plot focuses itself from script, which
  // browsers count as keyboard focus); a key pressed in the plot shows it
  const root = view.root;
  root.addEventListener("pointerdown", () => root.classList.add("atl-pointer"), true);
  // the reader takes over: a glide stops where it is
  stage.addEventListener("pointerdown", () => view.finishGlide(true), true);
  stage.addEventListener("wheel", () => view.finishGlide(true), { capture: true, passive: true });
  // a key (an arrow pans) goes on from where the glide was going
  root.addEventListener("keydown", () => view.finishGlide(), true);
  root.addEventListener("keydown", () => root.classList.remove("atl-pointer"), true);
  root.addEventListener("focusout", (e) => {
    if (!root.contains(e.relatedTarget as Node | null)) root.classList.remove("atl-pointer");
  });
  const local = (e: MouseEvent) => {
    const r = stage.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  stage.addEventListener("wheel", (e) => {
    const active = view.root.contains(document.activeElement) || view.isFullscreen() || view.root.matches(":focus-within");
    if (!active && !e.ctrlKey && !e.metaKey) {
      view.flashNotice("Click the plot, then scroll to zoom");
      return;
    }
    e.preventDefault();
    const now = performance.now();
    if (now - view.lastWheel > 500) view.pushHistory();
    view.lastWheel = now;
    const p = local(e);
    const plot = view.plot();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    if (e.shiftKey) {
      view.scrollY += (e.deltaY || e.deltaX) * unit;
      folding.clampScroll(view);
    } else {
      // over the overview strip: around the view's middle (the strip is not the view's axis)
      const around = overviewStrip.partAt(view, p) ? plot.w / 2 : Math.max(0, Math.min(plot.w, p.x - plot.x));
      if (e.deltaY) view.camera.zoomAt(around, Math.exp(-e.deltaY * unit * 0.0022));
      if (e.deltaX) view.camera.pan(-e.deltaX * unit);
    }
    view.afterMove();
  }, { passive: false });

  // touch waits for a tap (as web maps do): before it, a finger scrolls the page; after it
  // (until the plot loses focus), one finger pans and two pinch to zoom
  const touches = new Map<number, { x: number; y: number }>();
  let pinch: { d: number } | null = null;
  let waiting = false; // a touch on the plot before its tap
  const active = () => view.root.contains(document.activeElement) || view.isFullscreen();
  const spread = () => {
    const [a, b] = [...touches.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y), mid: (a.x + b.x) / 2 };
  };

  // a right-click on a measure's label opens its menu, as a click does; on a lane (its name
  // or its row), the lane's menu
  stage.addEventListener("contextmenu", (e) => {
    const p = local(e);
    const m = measure.labelAt(view, p);
    if (m) {
      e.preventDefault();
      cancelDrag(view);
      openMeasure(view, m, p);
      return;
    }
    const plot = view.plot();
    const lane = p.y >= plot.y && p.y < plot.y + plot.h && p.x < plot.x + plot.w ? folding.laneAtY(view, p.y) : -1;
    if (lane < 0) return;
    e.preventDefault();
    cancelDrag(view);
    openLaneMenu(view, lane, p);
  });
  stage.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    if (e.pointerType === "touch") {
      if (!active()) {
        waiting = true;
        return;
      }
      touches.set(e.pointerId, local(e));
      if (touches.size >= 2) {
        // a second finger: pinch, not a drag
        cancelDrag(view);
        if (touches.size === 2) {
          view.pushHistory();
          pinch = { d: spread().d };
        }
        return;
      }
    }
    view.root.focus({ preventScroll: true });
    const p = local(e);
    const plot = view.plot();
    // the overview strip: drag its window, an edge of it, or a new one
    const part = overviewStrip.partAt(view, p, e.pointerType === "touch");
    if (part) {
      stage.setPointerCapture(e.pointerId);
      view.stripDrag = overviewStrip.startDrag(view, part, p.x);
      view.drag = { x: p.x, y: p.y, left: view.camera.left, scrollY: view.scrollY, mode: "overview", moved: false };
      return;
    }
    // a press on a measure's label selects it; a drag from there (or from the selected one's
    // line) moves it to another level, place, lane or band, and a click (no drag) opens its
    // menu. An end of the selected one drags to another edge.
    const handle = measure.handleAt(view, p);
    let line = handle ? null : measure.lineAt(view, p);
    const label = handle || line ? null : measure.labelAt(view, p);
    if (label) {
      view.selectMeasure(label.id, null, [], label.part ?? null);
      line = measure.lineAt(view, p); // now it is selected: its line, if it can move
    }
    if (!handle && !line && !label && view.selectedMeasure !== null) view.selectMeasure(null);
    stage.setPointerCapture(e.pointerId);
    let mode: DragMode;
    if (line) {
      mode = "line";
      view.lineDrag = { from: line, change: null };
    } else if (label) {
      mode = "label"; // a measure that cannot move: a click opens its menu
      view.pressedMeasure = label;
    } else if (handle) {
      mode = "handle";
      view.handleDrag = { id: handle.m.id, end: handle.end, to: handle.m[handle.end] };
    } else if (view.annotating) mode = "note";
    else if (view.spaceDown) mode = "pan";
    else if (p.x >= plot.x && onAxis(view, plot, p.y)) mode = "axis";
    else if (view.tool === "zoom") mode = "zoom";
    else if (view.tool === "select") mode = "select";
    else if (view.tool === "measure") {
      mode = "measure";
      const a = measure.endAt(view, p, e.shiftKey);
      view.measureDraft = { a, lane: a.lane ?? measure.laneAtY(view, p.y), b: null };
    } else mode = e.shiftKey ? "zoom" : "pan";
    view.drag = { x: p.x, y: p.y, left: view.camera.left, scrollY: view.scrollY, mode, moved: false };
  });

  stage.addEventListener("pointermove", (e) => {
    const p = local(e);
    if (e.pointerType === "touch" && touches.has(e.pointerId)) {
      touches.set(e.pointerId, p);
      if (pinch && touches.size === 2) {
        const s = spread();
        const plot = view.plot();
        if (pinch.d > 0 && s.d > 0) view.camera.zoomAt(Math.max(0, Math.min(plot.w, s.mid - plot.x)), s.d / pinch.d);
        pinch.d = s.d;
        view.afterMove();
        return;
      }
    }
    view.pointer = p;
    view.pointerTouch = e.pointerType === "touch";
    placeCursor(view);
    const d = view.drag;
    if (d) {
      const dx = p.x - d.x;
      const dy = p.y - d.y;
      if (!d.moved && Math.abs(dx) + Math.abs(dy) > 4) {
        d.moved = true;
        if (d.mode === "pan" || d.mode === "overview") view.pushHistory();
        if (d.mode === "pan" || (d.mode === "overview" && view.stripDrag?.part === "window")) stage.classList.add("atl-panning");
        // a measure's menu does not stay over the plot while it is dragged
        if ((d.mode === "line" || d.mode === "handle") && view.menuOpen) view.selectMeasure(view.selectedMeasure);
        picking.setHovered(view, null);
      }
      if (!d.moved) return;
      if (d.mode === "line" && view.lineDrag) {
        view.lineDrag.change = measure.placeAt(view, view.lineDrag.from, p.y);
        view.requestRender();
      } else if (d.mode === "measure" || d.mode === "handle") {
        const at = measure.endAt(view, p, e.shiftKey);
        if (d.mode === "measure" && view.measureDraft) view.measureDraft.b = at;
        if (d.mode === "handle" && view.handleDrag) view.handleDrag.to = at;
        view.snapEdge = at.side ? at : null;
        view.requestRender();
      } else if (d.mode === "overview") {
        if (view.stripDrag) overviewStrip.dragTo(view, view.stripDrag, p.x);
        view.afterMove();
      } else if (d.mode === "pan") {
        view.camera.left = d.left;
        view.camera.pan(dx);
        view.scrollY = d.scrollY - dy;
        folding.clampScroll(view);
        view.afterMove();
      } else {
        view.box = { x0: d.x, y0: d.y, x1: p.x, y1: p.y, kind: boxKind(view, d.mode) };
        view.requestRender();
      }
      return;
    }
    if (view.tool === "measure" || view.measureDraft) {
      // the edge an end would take, and the line of a measure begun with `m`
      const at = measure.endAt(view, p, e.shiftKey);
      view.snapEdge = at.side ? at : null;
      if (view.measureDraft) view.measureDraft.b = at;
      view.requestRender();
    }
    const label = view.menuOpen ? null : measure.labelAt(view, p);
    if (label) {
      picking.setHovered(view, null);
      const key = `m${label.id}`;
      if (view.tooltipKey !== key) view.requestRender(); // a label without room shows
      picking.showRows(view, key, measure.describe(view, label));
      return;
    }
    if (view.tooltipKey.startsWith("m")) {
      view.tooltipKey = "";
      view.tooltip.classList.remove("atl-show");
      view.requestRender();
    }
    const onStrip = overviewStrip.partAt(view, p);
    view.stage.style.cursor = overviewStrip.cursorFor(onStrip) || (onDateRow(view, p) ? "pointer" : "");
    if (onStrip) {
      picking.setHovered(view, null);
      view.shareCursor(null);
      return;
    }
    if (view.hoverEnabled) picking.setHovered(view, picking.pick(view, p.x, p.y));
    const plotNow = view.plot();
    view.shareCursor(p.x >= plotNow.x && p.x <= plotNow.x + plotNow.w ? p.x : null);
    view.stage.classList.toggle("atl-foldable", folding.foldableAt(view, p) || !!drawing.badgeAt(view, p) || drawing.pinUnder(view, p) >= 0);
    // a states tooltip shows the lanes at the pointer's time: it changes with the pointer
    if (view.hovered?.bar && view.bars[view.hovered.layer]?.data.states && !view.tipTimer) picking.showTooltip(view);
    else if (view.hovered) picking.placeTooltip(view);
  });

  const end = (e: PointerEvent) => {
    if (e.pointerType === "touch") {
      if (waiting) {
        // the tap: the plot takes the fingers from now on
        waiting = false;
        view.root.focus({ preventScroll: true });
        view.flashNotice("Drag to pan · pinch to zoom · tap outside the plot to scroll the page");
        return;
      }
      touches.delete(e.pointerId);
      if (pinch) {
        if (touches.size < 2) pinch = null;
        return;
      }
    }
    const d = view.drag;
    const box = view.box;
    view.drag = null;
    view.box = null;
    stage.classList.remove("atl-panning");
    if (!d) return;
    const p = local(e);
    if (d.mode === "overview") {
      const strip = view.stripDrag;
      view.stripDrag = null;
      if (!d.moved && strip) {
        // a click centers the view there; a second one soon after shows everything
        const now = performance.now();
        if (now - view.lastStripTap < DOUBLE_CLICK_MS) {
          view.lastStripTap = 0;
          view.resetView();
        } else {
          view.lastStripTap = now;
          if (strip.part === "strip") overviewStrip.centerAt(view, p.x);
        }
      }
      view.requestRender();
      return;
    }
    const wide = box && Math.abs(box.x1 - box.x0) >= MIN_BOX;
    if (d.mode === "note") {
      note(view, p, d.moved && box && wide ? box : null);
      view.requestRender();
      return;
    }
    if (d.mode === "line") {
      const line = view.lineDrag;
      view.lineDrag = null;
      if (line && d.moved && line.change) measure.changeMeasure(view, line.from.m, line.change);
      else if (line && !d.moved) openMeasure(view, line.from.m, p);
      view.requestRender();
      return;
    }
    if (d.mode === "label") {
      const m = view.pressedMeasure;
      view.pressedMeasure = null;
      if (m && !d.moved) openMeasure(view, m, p);
      return;
    }
    if (d.mode === "measure" || d.mode === "handle") {
      view.snapEdge = null;
      if (d.mode === "handle") {
        const h = view.handleDrag;
        view.handleDrag = null;
        const m = h && view.measureHits.find((x) => x.m.id === h.id)?.m;
        if (d.moved && h && m) measure.moveEnd(view, m, h.end, h.to);
      } else {
        const draft = view.measureDraft;
        view.measureDraft = null;
        if (d.moved && draft) void finishMeasure(view, draft, p, e.shiftKey);
        else measureClick(view, p);
      }
      view.requestRender();
      return;
    }
    if (d.moved && box && d.mode !== "pan") {
      if (box.kind === "select" || box.kind === "range-select") {
        if (wide || box.kind === "select") selectBox(view, box, boxMode(e));
      } else if (wide) {
        zoomToBox(view, box);
      }
      view.requestRender();
      return;
    }
    if (d.moved) return;
    click(view, p, e, d.mode);
  };
  stage.addEventListener("pointerup", end);
  stage.addEventListener("pointercancel", (e) => {
    if (e.pointerType === "touch") {
      touches.delete(e.pointerId);
      if (touches.size < 2) pinch = null;
      if (waiting) {
        // the page scrolled under the finger
        waiting = false;
        view.flashNotice("Tap the plot first, then drag to pan");
      }
    }
    cancelDrag(view);
  });
  stage.addEventListener("pointerleave", () => {
    view.pointer = null;
    placeCursor(view);
    if (view.snapEdge) {
      view.snapEdge = null;
      view.requestRender();
    }
    view.shareCursor(null);
    if (!view.drag) picking.setHovered(view, null);
  });

  view.root.addEventListener("keydown", (e) => key(view, e));
  view.root.addEventListener("keyup", (e) => {
    if (e.key === " ") {
      view.spaceDown = false;
      view.root.classList.remove("atl-space");
    }
  });
  view.root.addEventListener("blur", () => {
    view.spaceDown = false;
    view.root.classList.remove("atl-space");
  });
  document.addEventListener("fullscreenchange", view.onFullscreenChange);
}

/** The key `a`, then a drag over a range or a click at a time: a note there (in the lane
 * dragged in, when the drag stays in one; at a click: the lane clicked), with its text. */
function note(view: TimelineView, p: { x: number; y: number }, box: Box | null): void {
  view.annotating = false;
  view.setMode(null);
  const plot = view.plot();
  const inside = (y: number) => Math.max(plot.y, Math.min(plot.y + plot.h - 1, y));
  const laneTop = plot.y - view.scrollY;
  const rowOf = (y: number) => view.rowAt(inside(y) - laneTop);
  const r0 = rowOf(box ? Math.min(box.y0, box.y1) : p.y);
  const r1 = rowOf(box ? Math.max(box.y0, box.y1) : p.y);
  const lane = r0 === r1 && p.y >= plot.y ? (view.laneAt[r0] ?? null) : null;
  const at = (x: number) => view.camera.fromPx(Math.max(0, Math.min(plot.w, x - plot.x)));
  const xa = box ? Math.min(box.x0, box.x1) : p.x;
  const xb = box ? Math.max(box.x0, box.x1) : p.x;
  // on the order scale the note's times are the instants' at its ends
  const time = (v: number) => (view.xscale === "order" ? (view.seq?.count ? view.seq.time(Math.max(0, Math.min(view.seq.count - 1, Math.round(v)))) : v) : v);
  const x0 = time(at(xa));
  const x1 = box ? time(at(xb)) : null;
  askText(view, xa, (lane === null ? plot.y : laneTop + view.rowTop(Math.max(0, r0))) + 2, (text) => {
    if (text !== null) view.callbacks.onAnnotate?.({ x0, x1, lane, text });
  });
}

/** The Measure tool's drag ended at `p`: the measure (its second end found exactly when
 * Python holds the marks there). */
async function finishMeasure(view: TimelineView, draft: measure.MeasureDraft, p: { x: number; y: number }, free: boolean): Promise<void> {
  const b = await measure.endAtExact(view, p, free);
  measure.commit(view, draft.a, b, draft.a.side || b.side ? null : draft.lane);
  view.requestRender();
}

/** A click with the Measure tool: a double-click on a bar measures its length. */
function measureClick(view: TimelineView, p: { x: number; y: number }): void {
  const now = performance.now();
  if (now - view.lastTap < DOUBLE_CLICK_MS) {
    view.lastTap = 0;
    measure.measureMark(view, picking.pick(view, p.x, p.y));
    return;
  }
  view.lastTap = now;
}

/** A measure's label clicked: select it, with its menu (its place, back to automatic, its
 * text, remove; in a page, copy it as Python). */
function openMeasure(view: TimelineView, m: NoteMeasure, p: { x: number; y: number }): void {
  const items: MenuItem[] = [];
  if (measure.changeable(view, m)) {
    const at = m.at ?? "auto";
    const places: [string, MeasurePlace][] = [["Top", "top"], ["Middle", "middle"], ["Bottom", "bottom"], ["Between", "between"], ["Header", "header"], ["Footer", "footer"]];
    if (!measure.ofChange(m))
      items.push({
        label: "Place",
        choices: places.map(([text, place]) => [text, () => measure.changeMeasure(view, m, { at: place, level: null }), at === place]),
      });
    const label = m.label ?? "auto";
    const labels: [string, MeasureLabel][] = [["Auto", "auto"], ["On", "on"], ["Above", "above"], ["Below", "below"], ["Start", "start"], ["End", "end"], ["Hover", "hover"]];
    items.push({
      label: "Label",
      choices: labels.map(([text, where]) => [text, () => measure.changeMeasure(view, m, { label: where }), label === where]),
    });
    if (at !== "auto" || (m.level ?? null) !== null) items.push(["Automatic · 0", () => measure.toAuto(view, m), true]);
    items.push(["Edit text… · Enter", () => measure.editText(view, m)]);
  }
  if (m.rule && measure.removable(view, m)) items.push([`Remove the rule (${ruleCount(view, m.id)}) · Delete`, () => measure.remove(view, m.id)]);
  else if (measure.editable(view, m)) items.push(["Remove · Delete", () => measure.remove(view, m.id)]);
  if (!view.callbacks.onMeasure) {
    items.push(["Copy as Python", () => void copy(view, measure.asPython(view, m))]);
  }
  items.push(["Copy the time", () => void copy(view, view.axis?.formatMeasureExact(m.span) ?? String(m.span))]);
  view.tooltipKey = "";
  view.tooltip.classList.remove("atl-show");
  // beside its label, not under it: the lanes it would be moved over stay in sight
  view.selectMeasure(m.id, { x: p.x, y: p.y + 10, beside: measure.labelBox(view, m) }, items, m.part ?? null);
}

/** How many measures a rule (note `id`) makes, as "12 measures". */
function ruleCount(view: TimelineView, id: number): string {
  const n = (view.notes.measures ?? []).filter((m) => m.id === id).length;
  return `${n} measure${n === 1 ? "" : "s"}`;
}

async function copy(view: TimelineView, text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    view.flashNotice(`Copied: ${text}`);
  } catch {
    view.flashNotice(text);
  }
}

export function boxKind(view: TimelineView, mode: DragMode): BoxKind {
  if (mode === "select") return "select";
  if (mode === "axis") return view.tool === "select" ? "range-select" : "range";
  return "range";
}

/** A click (a press that did not move) with the drag mode it started in. */
export function click(view: TimelineView, p: { x: number; y: number }, e: MouseEvent, mode: DragMode): void {
  const plot = view.plot();
  const inPlot = p.x >= plot.x && p.x <= plot.x + plot.w && p.y >= plot.y && p.y <= plot.y + plot.h;
  if (mode !== "axis" && p.x < plot.x && p.y >= plot.y && p.y <= plot.y + plot.h) {
    // a lane's name: a click folds or unfolds it, a double-click shows all of it
    const lane = folding.laneAtY(view, p.y);
    const pinned = drawing.pinUnder(view, p);
    if (pinned >= 0) {
      view.pinLane(pinned, false); // a click on a pin unpins its lane
      return;
    }
    const now = performance.now();
    if (now - view.lastNameTap.at < DOUBLE_CLICK_MS && lane === view.lastNameTap.lane) {
      view.lastNameTap = { at: 0, lane: -1 };
      folding.toggleLane(view, lane, e.altKey); // undo the first click's fold
      view.zoomToLane(lane);
    } else {
      view.lastNameTap = { at: now, lane };
      folding.toggleLane(view, lane, e.altKey);
    }
    return;
  }
  if (mode === "axis") {
    // a double-click between two ticks zooms to them
    const now = performance.now();
    clearTimeout(view.gotoTimer);
    if (now - view.lastAxisTap.at < DOUBLE_CLICK_MS && Math.abs(p.x - view.lastAxisTap.x) < 6) {
      view.lastAxisTap = { at: 0, x: -Infinity };
      zoomToTicks(view, p.x - plot.x);
      return;
    }
    view.lastAxisTap = { at: now, x: p.x };
    // a click on the date row: the box to type a range in, once it is no double-click
    if (onDateRow(view, p)) view.gotoTimer = setTimeout(() => openGoto(view), DOUBLE_CLICK_MS);
    return;
  }
  if (!inPlot) return;
  const badge = drawing.badgeAt(view, p);
  if (badge) {
    drawing.zoomToBadge(view, badge);
    return;
  }
  const selecting = view.selectionMode !== "none";
  const hit = picking.pick(view, p.x, p.y);
  if (view.tool !== "zoom") {
    view.reportPoint("click", hit, e, p); // Timeline.on_click
    // the mark's card; a click on empty space closes it
    if (hit) openCard(view, hit, p);
    else closeCard(view);
    // and keeps its route (its tree, its chain) in focus
    view.keep(hit);
  }
  // a bin of a layer sent as levels: a bin of one event is that event; selecting another
  // selects the events in it
  const bins = hit?.bin ? view.layers[hit.layer]?.detail?.shown : null;
  const select = (m: SelectMode) => {
    const spec = hit && selecting ? picking.specOf(view, hit) : undefined;
    if (!hit || !spec?.select) return;
    if (bins) {
      const d = bins.data;
      const i = hit.index;
      if (d.n[i] > 1) view.callbacks.onGesture?.({ kind: "box", x: [d.lo[i], d.hi[i]], lanes: [d.lane[i], d.lane[i]], shown: [d.lane[i]], xscale: d.scale, mode: m === "toggle" ? "add" : m, layer: spec.name });
      else view.callbacks.onGesture?.({ kind: "click", layer: spec.name, index: d.top[i], mode: m });
      return;
    }
    if (hit.bar && view.bars[hit.layer].globalIndex(hit.index) < 0) {
      // short bars merged: selecting selects the bars in it
      const b = view.bars[hit.layer];
      const [lo, hi] = b.ends(view.xscale === "order");
      const i = hit.index;
      const lane = b.data.lane[i];
      view.callbacks.onGesture?.({ kind: "box", x: [lo[i], hi[i]], lanes: [lane, lane], shown: [lane], xscale: view.xscale, mode: m === "toggle" ? "add" : m, layer: spec.name });
      return;
    }
    const index = hit.bar ? view.bars[hit.layer].globalIndex(hit.index) : hit.val ? hit.index : globalIndex(view.layers[hit.layer], hit.index);
    view.callbacks.onGesture?.({ kind: "click", layer: spec.name, index, mode: m });
  };
  if (view.tool === "zoom" && mode === "zoom") {
    view.pushHistory();
    view.glide(() => view.camera.zoomAt(p.x - plot.x, e.altKey ? 0.5 : 2));
    return;
  }
  if (view.tool === "select") {
    select(clickMode(e)); // a miss changes nothing
    return;
  }
  // Pan: a plain click does nothing (it may be a click to focus, or a stray one); modifier
  // clicks add and remove; a double-click shows the whole timeline
  if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) {
    select(clickMode(e));
    return;
  }
  const now = performance.now();
  if (now - view.lastTap < DOUBLE_CLICK_MS) {
    view.lastTap = 0;
    view.resetView();
    return;
  }
  view.lastTap = now;
}

/** The interval between the axis' two ticks around `px` (CSS px in the plot): from the tick
 * at or before it to the next. Past the first or last tick, a step of the ticks beyond. */
export function tickInterval(view: TimelineView, px: number): [number, number] | null {
  const xs = axisTicks(view, view.plot().w).minor.map((t) => t.x);
  if (xs.length < 2) return null;
  const at = view.camera.fromPx(px);
  const k = xs.findIndex((x) => x > at);
  if (k === 0) return [xs[0] - (xs[1] - xs[0]), xs[0]];
  if (k < 0) return [xs[xs.length - 1], xs[xs.length - 1] + (xs[xs.length - 1] - xs[xs.length - 2])];
  return [xs[k - 1], xs[k]];
}

/** A double-click on the time axis: show the interval between the ticks around it (from
 * "08:10" to "08:20"); Back undoes it. */
export function zoomToTicks(view: TimelineView, px: number): void {
  const range = tickInterval(view, px);
  if (!range) return;
  view.pushHistory();
  view.glide(() => view.camera.fit(range[0], range[1], 0));
}

export function zoomToBox(view: TimelineView, b: Box): void {
  const plot = view.plot();
  const xa = view.camera.fromPx(Math.min(b.x0, b.x1) - plot.x);
  const xb = view.camera.fromPx(Math.max(b.x0, b.x1) - plot.x);
  view.pushHistory();
  view.glide(() => view.camera.fit(xa, xb, 0));
}

export function key(view: TimelineView, e: KeyboardEvent): void {
  const target = e.target as HTMLElement | null;
  if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT")) return;
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "f" && !view.helpEl) {
    // the plot's search, not the page's, while the plot has the keyboard
    e.preventDefault();
    e.stopPropagation();
    view.finder.open();
    return;
  }
  const k = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && !e.altKey && (k === "z" || (k === "y" && e.ctrlKey)) && view.callbacks.onUndo && view.selectionMode !== "none") {
    // the selection's history, kept in Python (the notebook's own undo stays out)
    e.preventDefault();
    e.stopPropagation();
    view.callbacks.onUndo(k === "y" || e.shiftKey);
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (view.helpEl && e.key !== "?" && e.key !== "Escape") return;
  const plot = view.plot();
  const move = (fn: () => void) => {
    view.pushHistory();
    fn();
  };
  let handled = true;
  switch (e.key) {
    case "p":
      view.setTool("pan", true);
      break;
    case "z":
      view.setTool("zoom", true);
      break;
    case "s":
      view.setTool("select", true);
      break;
    case "t":
    case "T":
      view.setXScale(view.xscale === "time" ? "order" : "time", true);
      break;
    case "[":
    case "]":
      if (!view.spec?.lanes.tree) return;
      folding.expandAll(view, e.key === "]");
      break;
    case "0":
    case "Home": {
      const sel = e.key === "0" ? measure.selectedLaid(view) : null;
      if (sel && measure.changeable(view, sel.m)) measure.toAuto(view, sel.m);
      else view.resetView();
      break;
    }
    case "Enter": {
      const sel = measure.selectedLaid(view);
      if (!sel || !measure.changeable(view, sel.m) || target?.tagName === "BUTTON") return;
      measure.editText(view, sel.m);
      break;
    }
    case "Backspace":
      if (view.selectedMeasure !== null) measure.remove(view, view.selectedMeasure);
      else view.previousView();
      break;
    case "+":
    case "=":
      move(() => view.glide(() => view.camera.zoomAt(plot.w / 2, 2)));
      break;
    case "-":
    case "_":
      move(() => view.glide(() => view.camera.zoomAt(plot.w / 2, 0.5)));
      break;
    case "ArrowLeft":
      view.camera.pan(plot.w * 0.2);
      break;
    case "ArrowRight":
      view.camera.pan(-plot.w * 0.2);
      break;
    case "ArrowUp":
    case "ArrowDown":
      if (measure.stepLevel(view, e.key === "ArrowUp")) break;
      view.scrollY += (e.key === "ArrowUp" ? -3 : 3) * view.laneH;
      break;
    case "d":
      if (!view.layers.some((l) => l.data.spec.overlap === "dodge")) return;
      view.setDodge(!view.dodgeOn);
      view.callbacks.onDodge?.(view.dodgeOn);
      break;
    case "l":
      if (view.legendEl) view.toggleLegend();
      break;
    case "f":
      view.toggleFullscreen();
      break;
    case "g":
      openGoto(view);
      break;
    case "e":
      view.toggleExport();
      break;
    case "/":
      view.finder.open();
      break;
    case "m":
      void measure.keyM(view);
      break;
    case "M":
      if (!measure.measureMark(view, view.hovered)) view.flashNotice("Point at a bar, then press M");
      break;
    case ">":
    case "<":
      void measure.stepEnd(view, e.key === ">");
      break;
    case "Delete":
      if (view.selectedMeasure === null) return;
      measure.remove(view, view.selectedMeasure);
      break;
    case "a":
      view.measureDraft = null;
      if (!view.callbacks.onAnnotate) {
        view.flashNotice("Annotations are made in Python here");
        break;
      }
      if (measure.orderOnly(view)) {
        // Python places annotations at times; this data has an order only
        view.flashNotice("Annotations need times: this data has an order only (connect marks with c, or measure with m)");
        break;
      }
      view.connectFrom = null;
      view.annotating = !view.annotating;
      view.setMode(view.annotating ? "Annotate: drag over a time range, or click a time · Esc cancels" : null);
      break;
    case "c": {
      view.measureDraft = null;
      if (!view.callbacks.onConnect) {
        view.flashNotice("Connections are made in Python here");
        break;
      }
      const mark = markOf(view, view.hovered) ?? (view.focus ? { layer: view.focus.layer, index: view.focus.index } : null);
      if (!mark) {
        view.flashNotice("Point at a mark, then press c");
        break;
      }
      if (!view.connectFrom) {
        view.connectFrom = mark;
        view.annotating = false;
        view.setMode("Connect: point at another mark and press c · Esc cancels");
      } else {
        const from = view.connectFrom;
        view.connectFrom = null;
        view.setMode(null);
        if (from.layer !== mark.layer || from.index !== mark.index) view.callbacks.onConnect(from, mark);
      }
      break;
    }
    case ".":
    case ",":
      void view.step(e.key === ".");
      break;
    case "F":
      if (!view.focus) return;
      view.setFocus(view.focus, true, true);
      break;
    case "?":
      view.toggleHelp();
      break;
    case " ":
      view.spaceDown = true;
      view.root.classList.add("atl-space");
      break;
    case "Escape":
      if (view.toolbarMenuOpen) {
        view.closeMenus();
        view.root.focus({ preventScroll: true });
      } else if (view.helpEl) view.toggleHelp();
      else if (view.card) closeCard(view);
      else if (view.kept) view.keep(null);
      else if (view.drag) cancelDrag(view);
      else if (view.annotating || view.connectFrom || view.measureDraft) {
        view.annotating = false;
        view.connectFrom = null;
        view.measureDraft = null;
        view.setMode(null);
      }
      else if (view.selectedMeasure !== null) view.selectMeasure(null);
      else if (view.finder.isOpen) view.finder.close();
      else if (view.focus) view.setFocus(null);
      else if (Object.values(view.marks).some((m) => m.length)) view.callbacks.onGesture?.({ kind: "clear" });
      else handled = false;
      break;
    default:
      handled = false;
  }
  if (handled) {
    // keep the key from the notebook (JupyterLab's command-mode shortcuts) and the page
    e.preventDefault();
    e.stopPropagation();
    folding.clampScroll(view);
    view.afterMove();
  }
}

export function selectBox(view: TimelineView, b: Box, mode: SelectMode): void {
  const plot = view.plot();
  const laneTop = plot.y - view.scrollY;
  const xa = view.camera.fromPx(Math.min(b.x0, b.x1) - plot.x);
  const xb = view.camera.fromPx(Math.max(b.x0, b.x1) - plot.x);
  const rows = view.laneAt.length;
  let ra = 0;
  let rb = rows - 1;
  if (b.kind === "select") {
    ra = view.rowAt(Math.max(plot.y, Math.min(b.y0, b.y1)) - laneTop);
    rb = view.rowAt(Math.min(plot.y + plot.h, Math.max(b.y0, b.y1)) - laneTop);
  }
  ra = Math.max(0, Math.min(rows - 1, ra));
  rb = Math.max(0, Math.min(rows - 1, rb));
  const lanes: [number, number] = [view.laneAt[ra] ?? 0, view.laneAt[rb] ?? 0];
  // with folded, hidden or pinned lanes, the rows in the box are not one range of lanes:
  // list them (those seen: not rows scrolled under the pinned ones)
  const folded = view.laneAt.length < (view.spec?.lanes.names.length ?? 0) || view.pinnedRows > 0;
  const shown = folded ? view.rowsIn(ra, rb).map((r) => view.laneAt[r]) : undefined;
  view.callbacks.onGesture?.({ kind: "box", x: [xa, xb], lanes, shown, xscale: view.xscale, mode });
}

/** Whether a point's y is on an axis (Axis.position): above the lanes (also over the
 * measures' band there), or in the band of the axis below them. */
/** Whether a point is on an axis' date row (its context row: the half away from the lanes). */
export function onDateRow(view: TimelineView, p: { x: number; y: number }): boolean {
  const plot = view.plot();
  if (p.x < plot.x || p.x > plot.x + plot.w) return false;
  return view.axisBands(plot).some((b) => (b.below ? p.y >= b.y + b.h / 2 && p.y < b.y + b.h : p.y >= b.y && p.y < b.y + b.h / 2));
}

function onAxis(view: TimelineView, plot: { y: number; h: number }, y: number): boolean {
  return view.axisBands().some((b) => (b.below ? y >= b.y && y < b.y + b.h : y < plot.y));
}
