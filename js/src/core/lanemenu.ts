// A lane's menu: a right-click (or a long press) on a lane, or the context-menu key (or
// Shift+F10) on a lane among the marks (marknav.ts). Pin the lane to the top or unpin it
// (Timeline.pinned), hide it (Timeline.hidden_lanes), or show the lanes hidden again.

import { LIST, roving } from "./roving";
import type { TimelineView } from "./view";

const menus = new WeakMap<TimelineView, { el: HTMLElement; close: () => void }>();

/** Whether a lane's menu is open. */
export function laneMenuOpen(view: TimelineView): boolean {
  return menus.has(view);
}

/** Close the lane's menu, if one is open. */
export function closeLaneMenu(view: TimelineView): void {
  menus.get(view)?.close();
}

/** Open lane `lane`'s menu at `at` (CSS px in the stage). `back`: where the focus goes when
 * it closes without an action that moves it (the plot, else). */
export function openLaneMenu(view: TimelineView, lane: number, at: { x: number; y: number }, back: HTMLElement = view.root): void {
  closeLaneMenu(view);
  const name = String(view.spec?.lanes.names[lane] ?? "");
  const el = document.createElement("div");
  el.className = "atl-menu atl-lane-menu";
  el.setAttribute("role", "menu");
  el.setAttribute("aria-label", `Lane ${name}`);
  const items: HTMLButtonElement[] = [];
  const item = (text: string, act: () => void) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.setAttribute("role", "menuitem");
    b.addEventListener("pointerdown", (e) => e.stopPropagation());
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      close(false);
      act();
      back.focus({ preventScroll: true });
    });
    items.push(b);
    el.append(b);
  };
  const pinned = view.isPinned(lane);
  item(pinned ? "Unpin" : "Pin to the top", () => view.pinLane(lane, !pinned));
  item(`Hide ${name || "this lane"}`, () => view.hideLane(lane));
  const hidden = view.hiddenLanes.length;
  if (hidden) item(`Show ${hidden === 1 ? "the hidden lane" : `the ${hidden} hidden lanes`}`, () => view.showHiddenLanes());

  const outside = (e: PointerEvent) => {
    if (!el.contains(e.target as Node)) close(false);
  };
  const close = (refocus: boolean) => {
    if (menus.get(view)?.el !== el) return;
    menus.delete(view);
    el.remove();
    document.removeEventListener("pointerdown", outside, true);
    if (refocus) back.focus({ preventScroll: true });
  };
  el.addEventListener("keydown", (e) => {
    if (e.key === "Escape" || e.key === "Tab") {
      e.preventDefault();
      e.stopPropagation();
      close(true);
    } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1) e.stopPropagation(); // not the plot's keys
  });
  roving(el, () => items, LIST);
  view.stage.append(el);
  view.placeInStage(el, at.x, at.y, at.y - 4);
  menus.set(view, { el, close: () => close(false) });
  document.addEventListener("pointerdown", outside, true);
  items[0]?.focus({ preventScroll: true });
}
