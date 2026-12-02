// now= and follow=: a line at the current time, moved by the reader's clock, and a view
// that moves with it while it is in view (decision 0079).

import { place } from "./notes";
import type { Rect } from "./renderers/renderer";
import type { TimelineView } from "./view";

/** The line moves at most this often (ms), and at least every minute. */
export const NOW_MIN_MS = 200;
export const NOW_MAX_MS = 60_000;
/** A view moved by following is reported to Python at most this often (ms). */
export const FOLLOW_REPORT_MS = 5_000;

/** The reader's clock (ms since the epoch); tests replace it through page.clock. */
const wallMs = (): number => Date.now();

/** Now in the spec's ticks; null: no line at now (not asked for, or not datetimes). */
export function nowTick(view: TimelineView): number | null {
  const t = view.spec?.time;
  if (!t?.now || t.kind !== "datetime" || !view.axis) return null;
  return view.axis.tickOf(BigInt(Math.round(wallMs())) * 1_000_000n);
}

/** Whether the view follows now (follow=True, on the Time scale). */
export function following(view: TimelineView): boolean {
  return !!view.spec?.time.now?.follow && view.spec.time.kind === "datetime" && view.xscale === "time";
}

/** The line at now across the lanes: solid, red as the lines across lanes, labeled "now";
 * over the notes (as image.py's _now_line). */
export function drawNow(view: TimelineView, ctx: CanvasRenderingContext2D, plot: Rect): void {
  const now = nowTick(view);
  if (now === null) return;
  const at = place(view, now);
  if (at === null) return;
  const x = Math.round(plot.x + view.camera.toPx(at)) + 0.5;
  if (x < plot.x - 1 || x > plot.x + plot.w + 1) return;
  const color = view.theme.over;
  ctx.save();
  ctx.beginPath();
  ctx.rect(plot.x, 0, plot.w, plot.y + plot.h);
  ctx.clip();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x, plot.y);
  ctx.lineTo(x, plot.y + plot.h);
  ctx.stroke();
  ctx.font = view.font(-1);
  ctx.textBaseline = "alphabetic";
  const w = ctx.measureText("now").width + 8;
  const lx = Math.min(x + 3, plot.x + plot.w - w);
  ctx.fillStyle = view.theme.bg;
  ctx.fillRect(lx, plot.y + 3, w, view.fs + 4);
  ctx.fillStyle = color;
  ctx.fillText("now", lx + 4, plot.y + 3 + view.fs);
  ctx.restore();
}

/** The time axis' extent, reaching now when following (Home, the first view, range
 * buttons). */
export function wholeTime(view: TimelineView, extent: [number, number]): [number, number] {
  const now = view.spec?.time.now?.follow ? nowTick(view) : null;
  return now === null ? extent : [extent[0], Math.max(extent[1], now)];
}

/** Moves the line, and the view while it follows: a timer as often as now moves a pixel. */
export class NowClock {
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Now when last drawn (ticks): the view follows while it was in view. */
  private last: number | null = null;
  private reportedAt = 0;

  constructor(private readonly view: TimelineView) {}

  /** Start or stop with the spec (now= or follow= set). */
  update(): void {
    this.stop();
    this.last = nowTick(this.view);
    if (this.last !== null) this.schedule();
  }

  stop(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  /** How long now takes to move a pixel of the view (ms), within the limits. */
  private delay(): number {
    const v = this.view;
    const pxMs = (v.axis?.perNs ?? 1e6) / 1e6 / Math.max(1e-300, v.camera.scale);
    return Math.min(NOW_MAX_MS, Math.max(NOW_MIN_MS, pxMs));
  }

  private dueAt = 0;

  private schedule(): void {
    const delay = this.delay();
    this.dueAt = performance.now() + delay;
    this.timer = setTimeout(() => this.tick(), delay);
  }

  /** After a zoom: sooner, when the line now moves a pixel sooner than planned. */
  retime(): void {
    if (this.timer === undefined) return;
    if (this.dueAt - performance.now() > this.delay() * 1.5) {
      clearTimeout(this.timer);
      this.schedule();
    }
  }

  /** One step: the view follows now if it was in view, and a frame is drawn if the line
   * shows. */
  tick(): void {
    const v = this.view;
    const now = nowTick(v);
    if (now === null) return this.stop();
    const before = this.last;
    this.last = now;
    const cam = v.camera;
    let moved = false;
    if (following(v)) {
      v.refreshLimits(); // the whole timeline reaches now
      // not under a drag, nor during a glide; and only while now was in view
      if (before !== null && !v.drag && !v.isGliding && before >= cam.left && before <= cam.right) {
        cam.pan(-(now - before) * cam.scale);
        moved = true;
      }
    }
    const at = place(v, now);
    if (moved || (at !== null && at >= cam.left - 1 / cam.scale && at <= cam.right + 1 / cam.scale)) v.requestRender();
    if (moved && performance.now() - this.reportedAt >= FOLLOW_REPORT_MS) {
      this.reportedAt = performance.now();
      v.reportView();
    }
    this.schedule();
  }
}
