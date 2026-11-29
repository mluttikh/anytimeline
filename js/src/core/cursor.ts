// The time cursor (Timeline.cursor): a hairline at the pointer down the lanes, and its time
// in a small label on the axis. Elements over the canvas, not drawn in it: following the
// pointer moves two boxes and never draws the marks again (a plot of millions of marks
// stays as quick under a moving pointer as it was). Not for touch, where there is no
// pointer to follow, and not in pictures.

import { div } from "./common";
import type { TimelineView } from "./view";

export interface Cursor {
  line: HTMLDivElement;
  label: HTMLDivElement;
  /** The label's text, and its size (measured when the text changes: not on every move). */
  text: string;
  w: number;
  h: number;
}

export function makeCursor(): Cursor {
  const line = div("atl-cursor");
  const label = div("atl-cursor-label");
  // the time is on the axis for the eye; the tooltip and the card say it to a reader
  line.setAttribute("aria-hidden", "true");
  label.setAttribute("aria-hidden", "true");
  line.hidden = label.hidden = true;
  return { line, label, text: "", w: 0, h: 0 };
}

/** Put the cursor at the pointer, with the time there; hidden while the pointer is off the
 * plot (and its axis), on touch, or with Timeline(cursor=False). */
export function placeCursor(view: TimelineView): void {
  const c = view.cursor;
  const p = view.pointer;
  const plot = view.plot();
  const axis = view.axis;
  const bands = view.axisBands(plot);
  const below = bands.find((b) => b.below);
  const bottom = below ? below.y + below.h : plot.y + plot.h;
  const on = view.cursorOn && !view.pointerTouch && p !== null && !!view.spec && !!axis && p.x >= plot.x && p.x <= plot.x + plot.w && p.y >= 0 && p.y <= bottom;
  if (!on || !p || !axis) {
    c.line.hidden = c.label.hidden = true;
    return;
  }
  const x = Math.round(p.x);
  c.line.hidden = c.label.hidden = false;
  c.line.style.transform = `translate(${x}px, ${plot.y}px)`;
  c.line.style.height = `${plot.h}px`;
  const cam = view.camera;
  const text = axis.formatCursor(cam.fromPx(p.x - plot.x), cam.left, cam.right, plot.w);
  if (text !== c.text || !c.w) {
    c.text = text;
    c.label.textContent = text;
    c.w = c.label.offsetWidth;
    c.h = c.label.offsetHeight;
  }
  // on the row of the tick labels of the first axis (Axis.position), centered on the line,
  // kept within the plot
  const { w, h } = c;
  const left = Math.min(plot.x + plot.w - w, Math.max(plot.x, x - w / 2));
  const band = bands[0];
  const top = band?.below ? band.y + 6 : Math.max(0, (band?.h ?? view.axisH) - 6 - h);
  c.label.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
}
