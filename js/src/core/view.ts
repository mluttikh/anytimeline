// TimelineView: one timeline in a DOM element. It lays out the lanes and the time axis,
// keeps the camera, culls and dodges the events in view, and hands the backend what to draw.
// Three canvases are stacked: the back (lane bands, grid lines), the renderer's (events,
// routes) and the front (axis, lane names, labels, hover ring, selection box).
//
// Framework-agnostic: widget.ts connects it to anywidget; another host supplies a
// DataSource and the callbacks.
//
// The view's parts are modules of functions that take it: folding (rows and folding),
// rendering (a frame), drawing (the front canvas), picking (and tooltips) and input. Its
// members without `private` are theirs to use; other code uses its methods.

import { following, NowClock, nowTick, wholeTime } from "./now";
import { BarLayer, decodeBars, fit } from "./bars";
import { TimeCamera } from "./camera";
import { MarksTable } from "./table";
import { announcer, marksStop, type Nav } from "./marknav";
import { GLIDE_MS, glidePath, type GlideState, MORPH_MARKS, MORPH_MS } from "./motion";
import { buildHelp } from "./help";
import { type Focus, type Hidden, type Hide, noHide, setDim, setHide, setMarks, type Shown } from "./hiding";
import { Linked } from "./linked";
import { BAR_RADIUS } from "./renderers/renderer";
import { applyTheme, isThemeSpec, sizeOf, type ThemeSpec } from "./theme";
import { buildLegend, syncLegend } from "./legend";
import { type FindAsk, Finder, type Match, reveal, revealLane, type StepAsk, stepHeld } from "./find";
import { buildSummary, type LayerSummary } from "./summary";
import { type MarkRef, type MeasureChange, type MeasureLaid, type NewNote, type NoteEnd, type NoteMeasure, type Notes } from "./notes";
import type { EndRef, MeasureDraft, SnapAsk } from "./measure";
import { FLAG_SELECTED, freshVersion, type MarkLayerDraw, type Renderer } from "./renderers/renderer";
import { createRenderer } from "./renderers/select";
import { type Align, compatible, convert, frameOf, join, leave, type LinkFrame, type LinkPeer, type LinkSpec, others } from "./link";
import { legendPainter } from "./snapshot";
import { canCopyImages, canCopySvg, copyPng, copySvg, download, type ExportHow, exportEntries, type FigureRequest, fileName, isDark, svgCopiedMessage, svgToPng } from "./export";
import type { StemPlaced } from "./stems";
import { decodeValues, ValueLayer, type ValueView } from "./values";
import { BarDetail, Detail, type DetailView, ValueDetail, type WindowAsk } from "./levels";
import { decodeEvents, type EventsData, fillSolid, lowerBound, specBufferIds, stepped, toStep, view as bufferView } from "./scene";
import { Sequence } from "./sequence";
import { Tips } from "./tips";
import { fmtNumber, TimeAxis, UNIT_NS } from "./time";
import { FONT_SIZES, type Tool, Toolbar, type ToolbarShow, TOOLS } from "./toolbar";
import type { DataSource, EventsLayerSpec, IntervalsLayerSpec, LayerSpec, RendererKind, RendererPreference, SceneSpec, ValuesLayerSpec, XScale } from "./types";
import { AUTO_LANE, bands, type Box, canvas, div, type DragMode, findGaps, fontFamily, gapsOf, type Gesture, HISTORY, type Hit, isStems, type Layer, MIN_LANE, PAD_BOTTOM, PAD_RIGHT, rowsOf, type Theme, THEME_ATTRIBUTES } from "./common";
import * as folding from "./folding";
import * as rendering from "./rendering";
import * as drawing from "./drawing";
import * as overviewStrip from "./overview";
import { closeCard, type CardAnswer, type CardState } from "./card";
import { type Cursor, makeCursor, placeCursor } from "./cursor";
import * as picking from "./picking";
import type { TipRow } from "./picking";
import * as input from "./input";

export type { Gesture, SelectMode } from "./common";
export { findGaps } from "./common";
export type { Tool } from "./toolbar";

/** A click or a hover as Python hears of it: the mark (`layer` null: none; `index` −1: a bin
 * of many or merged bars), the time under the pointer in the spec's ticks (null on the Order
 * scale), the lane under it (−1: none) and the keys held. */
export interface Pointed {
  type: "click" | "hover";
  layer: string | null;
  index: number;
  at: number | null;
  lane: number;
  keys: string[];
}

export interface ViewCallbacks {
  onGesture?: (g: Gesture) => void;
  /** The time range in sight, the names of the lanes in sight (top to bottom), and per lane
   * of the tree whether it is open (1) or folded (0). */
  onView?: (range: [number, number], lanes: string[], open: number[]) => void;
  /** A click in the plot, or the mark under the pointer changed (Python listens: `listen`). */
  onPoint?: (p: Pointed) => void;
  /** Python draws an SVG of what the plot shows (the Export menu); without, PNG only. */
  onFigure?: (request: FigureRequest) => Promise<string>;
  /** Python writes a picture next to the notebook: the PNG given, or an SVG it draws for
   * the request; it answers with the path written. */
  onSaveImage?: (name: string, request: FigureRequest, png: Blob | null) => Promise<string>;
  onXScale?: (xscale: XScale) => void;
  /** Tooltip columns of one event: [name, value] rows. */
  onTooltip?: (layer: string, index: number) => Promise<string[][]>;
  /** Every column of a mark's row and its link, for its card. */
  onCard?: (layer: string, index: number) => Promise<CardAnswer>;
  /** The columns of some marks' rows (a layer's, by index), for the table (table.ts). */
  onRows?: (layer: string, indices: number[]) => Promise<string[][][]>;
  /** What a bin of a layer sent as levels holds (rows of category and count). */
  onBinTooltip?: (layer: string, scale: XScale, lane: number, range: [number, number]) => Promise<string[][]>;
  /** A window of a layer sent as levels (Python serves them; without, the levels are all). */
  onWindow?: WindowAsk;
  onPerf?: (update: Record<string, unknown>) => void;
  /** The backend to start with (default "auto"). */
  renderer?: RendererPreference;
  /** The user switched the tool (toolbar or key). */
  onTool?: (tool: Tool) => void;
  /** The user showed (true, or its place) or hid (false) the legend. */
  onLegend?: (on: boolean | LegendPlace) => void;
  /** The user changed the text size (px). */
  onFontSize?: (px: number) => void;
  /** The user changed the mark size (a factor of the layers' own). */
  onMarkScale?: (factor: number) => void;
  /** The user switched spreading overlapping events on or off. */
  onDodge?: (on: boolean) => void;
  /** The categories hidden changed (a click in the legend): a color column → its labels. */
  onHidden?: (hidden: Record<string, string[]>) => void;
  /** The lanes hidden changed (a lane's menu): their names. */
  onHiddenLanes?: (names: string[]) => void;
  /** The lanes pinned changed (a lane's menu, a click on a pin): their names. */
  onPinned?: (names: string[]) => void;
  /** The ranges shown changed (a drag across a color bar): a color column → [low, high]. */
  onShown?: (shown: Record<string, [number, number]>) => void;
  /** Search every mark (Python; without, the search box searches the marks held). */
  onFind?: FindAsk;
  /** The next or previous mark of a lane (Python; without, among the marks held). */
  onStep?: StepAsk;
  /** Ctrl/Cmd+Z (`redo`: with Shift, or Ctrl+Y): Python takes back a change of the
   * selection, or makes it again. */
  onUndo?: (redo: boolean) => void;
  /** An annotation made in the plot (key `a`); without, the plot makes none. */
  onAnnotate?: (note: NewNote) => void;
  /** An arrow made in the plot (key `c` on two marks); without, the plot makes none. */
  onConnect?: (a: MarkRef, b: MarkRef) => void;
  /** A measure made in the plot (the Measure tool, or `m` on two ends); `lane`: the lane
   * its line goes in when neither end is a mark's. Without, the page keeps its own. */
  onMeasure?: (a: EndRef, b: EndRef, lane: number | null) => void;
  /** An end of note `id` (its index in plot.notes) moved. */
  onNoteEnd?: (id: number, end: "a" | "b", to: EndRef) => void;
  /** Measure `id` moved to another place, lane or level, or its text edited. */
  onNoteChange?: (id: number, change: MeasureChange) => void;
  /** Note `id` removed. */
  onNoteRemove?: (id: number) => void;
  /** The edge nearest to a place, or next to it (Python, which holds every mark). */
  onSnap?: SnapAsk;
}

/** An item of a measure's menu: its text and action (`keep`: the measure stays selected),
 * or a labeled row of choices (the one in effect checked). */
export type MenuItem = [string, () => void, boolean?] | { label: string; choices: [string, () => void, boolean][] };

/** Ids of the subtitle and caption, for aria-describedby. */
let describedIds = 0;

/** How far above the plot a row scrolled under the pinned rows is (px): out of sight. */
const COVERED = 1e6;

/** How long Python waits to hear of hidden categories after a click (a double-click is three). */
const HIDDEN_SEND_MS = 300;
/** Hovers reach Python at most this often (ms). */
const POINT_MS = 50;

/** Where the legend goes (Timeline.legend, when shown). */
export type LegendPlace = "auto" | "right" | "top" | "bottom";

export class TimelineView implements DetailView {
  readonly root: HTMLDivElement;
  private readonly header: HTMLDivElement;
  private readonly titleEl: HTMLSpanElement;
  /** A line under the title, and one under the plot (Timeline's subtitle and caption). */
  private readonly subtitleEl: HTMLDivElement;
  private readonly captionEl: HTMLDivElement;
  private readonly descriptionEl: HTMLDivElement;
  readonly info: HTMLSpanElement;
  private readonly toolbar: Toolbar;
  private readonly tips: Tips;
  tool: Tool = "pan";
  private history: { left: number; span: number; scrollY: number; xscale: XScale }[] = [];
  helpEl: HTMLElement | null = null;
  spaceDown = false;
  lastWheel = 0;
  /** Text size in CSS px: lane names; axis and labels are 1 px smaller. */
  fs = FONT_SIZES.default;
  readonly stage: HTMLDivElement;
  readonly back: HTMLCanvasElement;
  readonly front: HTMLCanvasElement;
  readonly tooltip: HTMLDivElement;
  private readonly notice: HTMLDivElement;
  legendEl: HTMLElement | null = null;
  /** The selection in numbers (Python's), over the plot while something is selected. */
  summaryEl: HTMLElement | null = null;
  /** What the summary panel shows (made again when the theme turns dark or light). */
  private summaryLayers: LayerSummary[] = [];
  /** The search box (`/`, Ctrl/Cmd+F). */
  readonly finder: Finder;
  /** The mark found or stepped to (a ring, and its text), or null. */
  focus: Match | null = null;
  /** The notes (annotations, connections, measures), as Python sends them. */
  notes: Notes = {};
  /** The key `a` was pressed: the next drag or click makes a note. */
  annotating = false;
  /** The key `c` was pressed on this mark: `c` on another connects them. */
  connectFrom: MarkRef | null = null;
  /** A page's measures (made in it; gone when it is closed), with ids below 0. */
  localMeasures: NoteMeasure[] = [];
  /** The measure being made (`m` pressed once, or the Measure tool's drag), or null. */
  measureDraft: MeasureDraft | null = null;
  /** The measure whose label was clicked (its id), or null. */
  selectedMeasure: number | null = null;
  /** Of a rule's measures (all with the rule's id), the one selected (its part). */
  selectedPart: number | null = null;
  /** An end of the selected measure being dragged, and where it is now. */
  handleDrag: { id: number; end: "a" | "b"; to: NoteEnd } | null = null;
  /** The selected measure's line being dragged, and where it would go (null: where it is). */
  lineDrag: { from: MeasureLaid; change: MeasureChange | null } | null = null;
  /** Whether measures are hidden (the Display panel). */
  measuresHidden = false;
  /** The measures drawn last, where (their labels select them). */
  measureHits: MeasureLaid[] = [];
  /** The heights of the bands of measures above and below the lanes (px; 0: no band). */
  measureBands = { head: 0, foot: 0 };
  /** The edge an end would take (measuring): a tick on it, or null. */
  snapEdge: NoteEnd | null = null;
  /** A page's table rows of each mark, per layer (to copy a measure as Python). */
  tableRows: Record<string, ArrayLike<number>> = {};
  private measureMenu: HTMLElement | null = null;
  /** The measure whose label was pressed and that cannot move: a click opens its menu. */
  pressedMeasure: NoteMeasure | null = null;

  /** Whether a measure's menu is open. */
  get menuOpen(): boolean {
    return !!this.measureMenu;
  }
  private modeEl: HTMLDivElement | null = null;
  renderer: Renderer | null = null;
  private rendererPref: RendererPreference = "auto";
  private failedKinds: RendererKind[] = [];
  spec: SceneSpec | null = null;
  axis: TimeAxis | null = null;
  layers: Layer[] = [];
  /** The order of every instant (the Order scale), or null. */
  seq: Sequence | null = null;
  gaps: { at: number; span: number }[] = [];
  /** skip=: where time is taken out of the axis (positions) and how much (ticks). */
  breaks: { at: number; span: number }[] = [];
  readonly camera = new TimeCamera();
  xscale: XScale = "time";
  base = 0;
  private baseVersion = 0;
  scrollY = 0;
  laneH = AUTO_LANE;
  /** The lane each row of the plot shows; folded lanes hide the lanes under them. */
  laneAt = new Int32Array(0);
  /** The row of each lane, -1 when hidden. */
  slot = new Int32Array(0);

  // ------------------------------------------------------------------ row geometry
  // Where the rows are, from the lanes' top before scrolling (px). A row is as many units
  // high as its lane's weight (Lanes.heights; one each when none are set), and a unit is
  // laneH; everything that places a row, or finds one from a y, asks these.

  /** Per row: its top in units, and one more for the bottom; null when every row is one
   * unit (rows then are laneH apart). */
  private unitTop: Float64Array | null = null;
  /** Changes when the rows or their heights do (dodging and the row table follow it). */
  rowsVersion = 0;

  /** The rows' tops in units, from the lanes on them (folding.computeRows calls it). */
  setRowUnits(laneAt: Int32Array, weights: readonly number[] | null | undefined): void {
    this.rowsVersion++;
    if (!weights?.length || weights.every((w) => w === 1)) {
      this.unitTop = null;
      return;
    }
    const top = new Float64Array(laneAt.length + 1);
    for (let r = 0; r < laneAt.length; r++) top[r + 1] = top[r] + (weights[laneAt[r]] ?? 1);
    this.unitTop = top;
  }

  /** The rows' height in units. */
  rowUnits(): number {
    return this.unitTop ? this.unitTop[this.unitTop.length - 1] : this.laneAt.length;
  }

  /** The smallest row's height in units. */
  minRowUnits(): number {
    const t = this.unitTop;
    if (!t) return 1;
    let least = Infinity;
    for (let r = 0; r + 1 < t.length; r++) least = Math.min(least, t[r + 1] - t[r]);
    return Number.isFinite(least) ? least : 1;
  }

  /** Row r's top where it is laid out, before scrolling and pinning (the rows' content). */
  rowPlace(r: number): number {
    const t = this.unitTop;
    if (!t) return r * this.laneH;
    const n = t.length - 1;
    return (r < 0 ? r : r > n ? t[n] + (r - n) : t[r]) * this.laneH;
  }

  /** Row r's height. */
  rowH(r: number): number {
    const t = this.unitTop;
    if (!t || r < 0 || r + 1 >= t.length) return this.laneH;
    return (t[r + 1] - t[r]) * this.laneH;
  }

  /** The row laid out at y (before scrolling and pinning; may be below 0 or past the last
   * row: callers clamp). */
  rowPlaceAt(y: number): number {
    const t = this.unitTop;
    const u = y / this.laneH;
    if (!t) return Math.floor(u);
    const n = t.length - 1;
    if (u < 0) return Math.floor(u);
    if (u >= t[n]) return n + Math.floor(u - t[n]);
    // the last row whose top is at u or above
    let lo = 0;
    let hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (t[mid] <= u) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  // Pinned lanes (Timeline.pinned) are the first rows, and stay at the top while the rest
  // scroll under them: rowTop, rowMid and rowAt are where rows are seen (y from the lanes'
  // top before scrolling, as laneTop + rowTop(r) on screen). A row scrolled under the pinned
  // ones (any of it) is not seen: its top is far above the plot.

  /** How many rows are pinned (the first ones). */
  pinnedRows = 0;

  /** The pinned rows' height. */
  pinnedH(): number {
    return this.pinnedRows ? this.rowPlace(this.pinnedRows) : 0;
  }

  /** Whether row r is scrolled under the pinned rows (not seen). */
  rowCovered(r: number): boolean {
    return this.pinnedRows > 0 && r >= this.pinnedRows && this.rowPlace(r) < this.scrollY + this.pinnedH();
  }

  /** Row r's top. */
  rowTop(r: number): number {
    const top = this.rowPlace(r);
    const k = this.pinnedRows;
    if (!k || r < 0) return top;
    if (r < k) return top + this.scrollY;
    return top < this.scrollY + this.pinnedH() ? this.scrollY - COVERED : top;
  }

  /** Row r's middle. */
  rowMid(r: number): number {
    return this.rowTop(r) + this.rowH(r) / 2;
  }

  /** The row at y (may be below 0 or past the last row: callers clamp). */
  rowAt(y: number): number {
    const into = y - this.scrollY;
    if (this.pinnedRows && into >= 0 && into < this.pinnedH()) return this.rowPlaceAt(into);
    return this.rowPlaceAt(y);
  }

  /** The rows from r0 to r1 that are seen: the pinned ones, then those not under them. */
  rowsIn(r0: number, r1: number): number[] {
    const out: number[] = [];
    const n = this.laneAt.length;
    const k = this.pinnedRows;
    let r = Math.max(0, r0);
    const last = Math.min(n - 1, r1);
    for (; r <= last && r < k; r++) out.push(r);
    if (k && r <= last) r = Math.max(r, this.rowPlaceAt(this.scrollY + this.pinnedH()));
    for (; r <= last; r++) if (!this.rowCovered(r)) out.push(r);
    return out;
  }

  /** Scroll so that row r shows at the top (under the pinned rows; a pinned row shows). */
  scrollToRow(r: number): void {
    if (r < 0 || r < this.pinnedRows) return;
    this.scrollY = this.rowPlace(r) - this.pinnedH();
  }

  /** The row boundary nearest y (laid out): the first row whose top is there or below. */
  rowEdge(y: number): number {
    if (!this.unitTop) return Math.round(y / this.laneH);
    const r = this.rowPlaceAt(y);
    return y - this.rowPlace(r) < this.rowPlace(r + 1) - y ? r : r + 1;
  }

  /** All the rows' height. */
  rowsH(): number {
    return this.rowUnits() * this.laneH;
  }

  private table: { data: Float32Array; version: number; key: string } = { data: new Float32Array(2), version: 0, key: "" };

  /** Every row's top and height (px), for the renderers (FrameDraw.rows). */
  rowTable(): { data: Float32Array; version: number } {
    const n = this.laneAt.length;
    // pinned rows: where rows are seen changes with the scroll
    const key = `${this.rowsVersion}:${this.laneH}:${n}:${this.pinnedRows ? this.scrollY : 0}`;
    const t = this.table;
    if (t.key === key) return t;
    const data = t.data.length === 2 * Math.max(1, n) ? t.data : new Float32Array(2 * Math.max(1, n));
    for (let r = 0; r < n; r++) {
      data[2 * r] = this.rowTop(r);
      data[2 * r + 1] = this.rowH(r);
    }
    t.data = data;
    t.key = key;
    t.version++;
    return t;
  }
  /** Per lane of the tree (lanes.tree): whether its children show. */
  open = new Uint8Array(0);
  /** Rows the plot's automatic height is for (fixed when the spec arrives, so folding does
   * not resize the plot). */
  autoRows = 1;
  private gutter = 80;
  /** Room on the right: the legend's column when the plot is wide enough. */
  private padRight = PAD_RIGHT;
  width = 0;
  height = 0;
  private fixedHeight = 0;
  dpr = 1;
  marks: Record<string, Int32Array> = {};
  /** Per events layer sent as levels: where its selected events are (time, order, lane). */
  marked: Record<string, Float64Array> = {};
  /** The event or bar under the pointer (`bar`: an index into `bars`, else into `layers`). */
  hovered: Hit | null = null;
  bars: BarLayer[] = [];
  values: ValueLayer[] = [];
  hoverEnabled = true;
  /** The card a click left open (card.ts), and whether clicks leave one. */
  card: CardState | null = null;
  cardOn = true;
  selectionMode = "multiple";
  private showLegend = true;
  /** Where the legend goes (Timeline.legend): "auto" is right of the plot when it leaves the
   * plot room, else above it. */
  private legendPlace: LegendPlace = "auto";
  /** Where it went in the last layout. */
  private legendWhere: "right" | "top" | "bottom" | null = null;
  /** Categories show their counts (Timeline.legend_counts). */
  private legendCounts = false;
  theme: Theme;
  private frameRequested = false;
  private viewTimer: ReturnType<typeof setTimeout> | undefined;
  drag: { x: number; y: number; left: number; scrollY: number; mode: DragMode; moved: boolean } | null = null;
  /** now= and follow=: the timer that moves the line at now, and the view following it. */
  readonly nowClock = new NowClock(this);
  box: Box | null = null;
  pointer: { x: number; y: number } | null = null;
  tooltipKey = "";
  /** The tooltip columns Python sent for the hovered mark (tooltipKey's). */
  tooltipExtra: string[][] = [];
  /** The first tooltip's wait (picking.TIP_WAIT_MS), and when the last one went. */
  tipTimer: ReturnType<typeof setTimeout> | undefined;
  tipGone = -Infinity;
  private readonly resizeObserver: ResizeObserver;
  private loadToken = 0;
  private firstFrameAt = 0;
  private status: string | null = null;
  lastTap = 0;
  /** The last click on the overview strip (a second one soon after shows everything). */
  lastStripTap = 0;
  /** The group of linked plots this view is in, and how it is in it. */
  private link: { spec: LinkSpec; peer: LinkPeer } | null = null;
  /** Following another view (its range or pointer): do not pass it on. */
  private following = false;
  /** The pointer of a linked view: a time in this view's ticks, or null. */
  linkedCursor: number | null = null;
  /** This view's own gutter and right padding, before the group's widest. */
  private own = { gutter: 80, padRight: PAD_RIGHT };
  /** The last click on a lane's name: a second one soon after on the same lane zooms to it. */
  lastNameTap = { at: 0, lane: -1 };
  /** The last click on the time axis (a second one soon after, near it: zoom to its ticks). */
  lastAxisTap = { at: 0, x: -Infinity };
  /** A click on the axis' date row opens the box to type a range in, after the time a
   * double-click (zoom to the ticks) would take. */
  gotoTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly host: HTMLElement,
    readonly callbacks: ViewCallbacks = {},
  ) {
    this.root = document.createElement("div");
    this.root.className = "atl-root";
    this.root.tabIndex = 0;
    (this.root as unknown as { __view: TimelineView }).__view = this; // for tests and debugging
    this.header = div("atl-header");
    this.titleEl = document.createElement("span");
    this.titleEl.className = "atl-title";
    this.info = document.createElement("span");
    this.info.className = "atl-info";
    // the lanes hidden (a lane's menu): a click shows them again
    this.hiddenLanesEl = document.createElement("button");
    this.hiddenLanesEl.type = "button";
    this.hiddenLanesEl.className = "atl-hidden-lanes";
    this.hiddenLanesEl.hidden = true;
    this.hiddenLanesEl.addEventListener("click", (e) => {
      e.stopPropagation();
      this.showHiddenLanes();
    });
    this.toolbar = new Toolbar({
      tool: (t) => this.setTool(t, true),
      xscale: (xs) => this.setXScale(xs, true),
      previous: () => this.previousView(),
      home: () => this.resetView(),
      range: (span) => this.showSpan(span),
      clear: () => this.callbacks.onGesture?.({ kind: "clear" }),
      legend: () => this.toggleLegend(),
      table: () => this.toggleTable(),
      fullscreen: () => this.toggleFullscreen(),
      exportEntries: () =>
        exportEntries({
          copyImages: canCopyImages(),
          copySvg: canCopySvg(),
          svg: !!this.callbacks.onFigure,
          save: !!this.callbacks.onSaveImage,
        }),
      exportImage: (how) => this.exportImage(how),
      help: () => this.toggleHelp(),
      fontSize: (px) => {
        this.setFontSize(px ?? FONT_SIZES.default);
        this.callbacks.onFontSize?.(this.fs);
      },
      markScale: (factor) => {
        this.setMarkScale(factor ?? 1);
        this.callbacks.onMarkScale?.(this.markScale);
      },
      dodge: (on) => {
        this.setDodge(on);
        this.callbacks.onDodge?.(this.dodgeOn);
      },
      measures: (on) => this.showMeasures(on),
    });
    this.subtitleEl = div("atl-subtitle");
    this.captionEl = div("atl-caption");
    this.subtitleEl.id = `atl-subtitle-${++describedIds}`;
    this.captionEl.id = `atl-caption-${describedIds}`;
    this.subtitleEl.hidden = this.captionEl.hidden = true;
    // what the plot shows, for screen readers (Timeline.describe, or alt=): read, not seen
    this.descriptionEl = div("atl-description");
    this.descriptionEl.id = `atl-description-${describedIds}`;
    this.root.setAttribute("role", "figure");
    this.root.setAttribute("aria-roledescription", "timeline");
    this.root.setAttribute("aria-label", "Timeline");
    const counts = div("atl-counts");
    counts.append(this.info, this.hiddenLanesEl);
    this.header.append(this.titleEl, counts, this.toolbar.hint, this.toolbar.element, this.subtitleEl);
    this.stage = div("atl-stage");
    this.back = canvas("atl-back");
    this.front = canvas("atl-front");
    this.tooltip = div("atl-tooltip");
    this.notice = div("atl-notice");
    this.finder = new Finder(this);
    this.stage.append(this.back, this.front, this.cursor.line, this.cursor.label, this.tooltip, this.notice, this.finder.el);
    this.marksEl = marksStop(this);
    this.announceEl = announcer();
    this.marksTable = new MarksTable(this);
    this.root.append(this.marksEl, this.header, this.stage, this.marksTable.el, this.captionEl, this.descriptionEl, this.announceEl);
    this.tips = new Tips(this.root, this.header);
    // the hint for the active tool, for the first seconds the plot has the focus
    this.root.addEventListener("focus", () => {
      if (this.hintShown) return;
      this.hintShown = true;
      this.toolbar.flashHint();
    });
    host.append(this.root);
    this.theme = this.readTheme();
    input.bindInput(this);
    this.stage.dataset.tool = this.tool;
    this.updateToolbar();
    this.resizeObserver = new ResizeObserver(this.onResize);
    this.resizeObserver.observe(this.root);
    // the host's light or dark theme: the OS's, or an attribute of <html> or <body> that
    // JupyterLab, VS Code, marimo and documentation themes switch
    this.themeMedia = matchMedia?.("(prefers-color-scheme: dark)") ?? null;
    this.themeMedia?.addEventListener?.("change", this.onThemeChange);
    // Windows' high contrast (forced colors): the theme becomes the system's colors
    this.forcedMedia = matchMedia?.("(forced-colors: active)") ?? null;
    this.forcedMedia?.addEventListener?.("change", this.onThemeChange);
    this.themeWatch = new MutationObserver(this.onThemeChange);
    for (const el of [document.documentElement, document.body]) {
      if (el) this.themeWatch.observe(el, { attributes: true, attributeFilter: THEME_ATTRIBUTES });
    }
    void this.setRenderer(callbacks.renderer ?? "auto");
  }

  // ------------------------------------------------------------------ settings

  async setRenderer(pref: RendererPreference): Promise<void> {
    if (pref === this.rendererPref && (this.renderer || this.rendererToken)) return;
    this.rendererPref = pref;
    this.failedKinds = [];
    await this.makeRenderer();
  }

  private rendererToken = 0;

  private async makeRenderer(): Promise<void> {
    const token = ++this.rendererToken;
    this.renderer?.destroy();
    this.renderer?.canvas.remove();
    this.renderer = null;
    try {
      const { renderer, skipped } = await createRenderer(this.rendererPref, () => {
        const c = canvas("atl-gpu");
        this.stage.insertBefore(c, this.front);
        return c;
      }, this.failedKinds);
      if (token !== this.rendererToken) {
        // a newer request (another backend) started meanwhile: it wins
        renderer.destroy();
        renderer.canvas.remove();
        return;
      }
      this.renderer = renderer;
      renderer.onFailure = (reason) => {
        console.warn("[anytimeline]", reason);
        this.failedKinds.push(renderer.kind);
        this.callbacks.onPerf?.({ failed: [...this.failedKinds], reason });
        void this.makeRenderer();
      };
      this.callbacks.onPerf?.({ renderer: renderer.kind, description: renderer.description, skipped });
      for (const l of this.layers) this.bumpAll(l);
      for (const b of this.bars) b.bumpAll();
      this.layout();
    } catch (err) {
      this.setStatus(String(err));
    }
  }

  setTitle(title: string): void {
    this.titleEl.textContent = title;
    this.titleEl.style.display = title ? "" : "none";
    this.root.setAttribute("aria-label", title || "Timeline");
  }

  /** What screen readers read for the plot, after its subtitle: what it shows
   * (`Timeline.describe()`, or the author's `alt=`). Not drawn. */
  setDescription(text: string): void {
    if (this.descriptionEl.textContent === text) return;
    this.descriptionEl.textContent = text;
    this.describe();
  }

  /** A line under the title (`Timeline(subtitle=)`). */
  setSubtitle(text: string): void {
    this.setLine(this.subtitleEl, text);
  }

  /** A line under the plot (`Timeline(caption=)`): its source, a note. */
  setCaption(text: string): void {
    this.setLine(this.captionEl, text);
  }

  private setLine(el: HTMLElement, text: string): void {
    if (el.textContent === text && el.hidden === !text) return;
    el.textContent = text;
    el.hidden = !text;
    this.describe();
    this.layout();
  }

  /** Screen readers read the subtitle, the description and the caption with the plot. */
  private describe(): void {
    const ids = [this.subtitleEl, this.descriptionEl, this.captionEl].filter((e) => !e.hidden && e.textContent).map((e) => e.id);
    if (ids.length) this.root.setAttribute("aria-describedby", ids.join(" "));
    else this.root.removeAttribute("aria-describedby");
  }

  setHeight(height: number): void {
    this.fixedHeight = Math.max(0, height);
    this.layout();
  }

  setHover(on: boolean): void {
    this.hoverEnabled = on;
    if (!on) picking.setHovered(this, null);
  }

  /** A click on a mark leaves its card (Timeline.card). */
  setCard(on: boolean): void {
    this.cardOn = on;
    if (!on) closeCard(this);
  }

  /** The time cursor at the pointer (cursor.ts), and whether it shows (Timeline.cursor). */
  readonly cursor: Cursor = makeCursor();
  cursorOn = true;
  /** The pointer is a finger (no cursor follows it). */
  pointerTouch = false;

  setCursor(on: boolean): void {
    this.cursorOn = on;
    placeCursor(this);
  }

  // ------------------------------------------------------------------ motion

  /** Jumps glide (Timeline's animate); the reader's prefers-reduced-motion turns it off. */
  private animate = true;
  private gliding: { to: GlideState; frame: number } | null = null;

  setAnimate(on: boolean): void {
    this.animate = on;
    if (!on) this.finishGlide();
  }

  /** Whether jumps glide now: the setting, the reader's wish, and a page in sight. */
  private moves(): boolean {
    if (!this.animate || document.visibilityState === "hidden") return false;
    return !(typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  private glideState(): GlideState {
    return { left: this.camera.left, span: this.camera.span, scrollY: this.scrollY };
  }

  /** Make a jump (`change` moves the camera or scrolls) and show it as a glide of GLIDE_MS
   * from where the view was, easing out; then afterMove. Wheel and drags never come here:
   * they stay direct. A glide under way is finished first, so that a key pressed twice goes
   * twice as far. */
  glide(change: () => void): void {
    this.finishGlide();
    const from = this.glideState();
    change();
    folding.clampScroll(this);
    const to = this.glideState();
    const still = Math.abs(to.left - from.left) < to.span * 1e-6 && Math.abs(to.span - from.span) < to.span * 1e-6 && Math.abs(to.scrollY - from.scrollY) < 0.5;
    if (still || !this.moves()) {
      this.afterMove();
      return;
    }
    const path = glidePath(from, to);
    const start = performance.now();
    const step = (now: number) => {
      if (!this.gliding) return;
      const t = Math.min(1, (now - start) / GLIDE_MS);
      const e = 1 - (1 - t) ** 3;
      const at = t >= 1 ? to : path(e);
      this.camera.fit(at.left, at.left + at.span, 0);
      this.scrollY = at.scrollY;
      if (t >= 1) {
        this.gliding = null;
        this.afterMove();
        return;
      }
      this.requestRender();
      this.gliding.frame = requestAnimationFrame(step);
    };
    this.camera.fit(from.left, from.left + from.span, 0);
    this.scrollY = from.scrollY;
    this.gliding = { to, frame: requestAnimationFrame(step) };
    this.requestRender();
  }

  /** Stop a glide: where it is (`stay`: the reader took over, with the wheel or a drag), or
   * at its end. */
  finishGlide(stay = false): void {
    this.finishMorph();
    const g = this.gliding;
    if (!g) return;
    cancelAnimationFrame(g.frame);
    this.gliding = null;
    if (!stay) {
      this.camera.fit(g.to.left, g.to.left + g.to.span, 0);
      this.scrollY = g.to.scrollY;
    }
    this.afterMove();
  }

  /** Whether the marks are moving between Time and Order (tests). */
  get isMorphing(): boolean {
    return this.morphing !== null;
  }

  /** Whether a glide is under way (tests; the keyboard's tooltip waits for its end). */
  get isGliding(): boolean {
    return this.gliding !== null;
  }

  setSelectionMode(mode: string): void {
    this.selectionMode = mode;
    if (!this.offeredTools().includes(this.tool)) this.setTool("pan");
    this.updateToolbar();
  }

  /** Show the legend (true: where it fits), in a place, or not (false: it keeps its place,
   * for when it is shown again). */
  setLegend(on: boolean | LegendPlace): void {
    this.showLegend = on !== false;
    if (typeof on === "string") this.legendPlace = on;
    else if (on) this.legendPlace = "auto";
    if (this.legendEl) this.legendEl.style.display = this.showLegend ? "" : "none";
    this.layout();
    this.updateToolbar();
  }

  /** Categories show their counts beside them (Timeline.legend_counts). */
  setLegendCounts(on: boolean): void {
    if (on === this.legendCounts) return;
    this.legendCounts = on;
    this.rebuildLegend();
    this.layout();
  }

  /** The size of all text in the plot (CSS px): canvas text, header, legend, tooltip. */
  setFontSize(px: number): void {
    const fs = Math.round(Math.max(FONT_SIZES.least, Math.min(FONT_SIZES.max, Number(px) || FONT_SIZES.default)));
    if (fs === this.fs && this.root.style.getPropertyValue("--atl-font-size")) return;
    this.fs = fs;
    this.root.style.setProperty("--atl-font-size", `${fs}px`);
    this.cursor.w = 0; // (its label measured again)
    for (const l of this.layers) l.dodged = null;
    this.layout();
    this.updateToolbar();
  }

  /** The size of event marks, as a factor of the sizes the layers give them (0.25 to 4). */
  setMarkScale(factor: number): void {
    const s = Math.max(0.25, Math.min(4, Number(factor) || 1));
    if (s === this.markScale) return;
    this.markScale = s;
    for (const l of this.layers) this.scaleMarks(l);
    this.requestRender();
    this.updateToolbar();
  }

  markScale = 1;

  private scaleMarks(l: Layer): void {
    const size = l.data.size;
    for (let i = 0; i < size.length; i++) size[i] = l.baseSize[i] * this.markScale;
    l.draw.size.version++;
    l.dodged = null;
  }

  /** Spread events that would overlap over sub-rows (dodging), or draw them all on the
   * lane's line (layers with overlap="overlay" never spread). */
  setDodge(on: boolean): void {
    if (on === this.dodgeOn) return;
    this.dodgeOn = on;
    for (const l of this.layers) {
      l.draw.dy.data.fill(0);
      l.draw.dy.version++;
      l.dodged = null;
    }
    this.requestRender();
    this.updateToolbar();
  }

  dodgeOn = true;

  /** The canvas font, `delta` px from the text size. */
  font(delta = 0): string {
    return `${Math.max(6, this.fs + delta)}px ${this.theme.font}`;
  }

  /** The overview strip (Timeline.overview): always, never, or when zoomed in or in full
   * screen; its height with the room above it (0: it does not show). */
  overview: boolean | "auto" = "auto";
  overviewH = 0;
  /** Counts the specs shown (what is drawn from a spec is made again for another). */
  specVersion = 0;
  stripDrag: overviewStrip.StripDrag | null = null;

  /** Where the overview strip is (CSS px in the stage), or null: it does not show. */
  strip(): overviewStrip.Strip | null {
    return overviewStrip.stripRect(this);
  }

  /** Show the overview strip: always, never, or "auto". */
  setOverview(on: boolean | "auto"): void {
    if (on === this.overview) return;
    this.overview = on;
    this.layout();
  }

  /** The time axis' height: two rows of text. */
  get axisH(): number {
    return Math.round((44 * this.fs) / FONT_SIZES.default);
  }

  /** The axis above the lanes (Axis.position "top" or "both"): its height, else 0. */
  get axisTopH(): number {
    return this.axis?.position === "bottom" ? 0 : this.axisH;
  }

  /** The axis below the lanes (Axis.position "bottom" or "both"): its height, else 0. */
  get axisBottomH(): number {
    const p = this.axis?.position;
    return p === "bottom" || p === "both" ? this.axisH : 0;
  }

  /** The axes' bands, top to bottom: where each is (CSS px from the stage's top). */
  axisBands(plot = this.plot()): { y: number; h: number; below: boolean }[] {
    const out: { y: number; h: number; below: boolean }[] = [];
    if (this.axisTopH) out.push({ y: 0, h: this.axisTopH, below: false });
    if (this.axisBottomH) out.push({ y: plot.y + plot.h + this.measureBands.foot, h: this.axisBottomH, below: true });
    return out;
  }

  /** The smallest lane: room for its name. */
  private minLane(): number {
    return Math.max(MIN_LANE, Math.round(this.fs * 1.5));
  }

  setStatus(text: string | null): void {
    this.status = text;
    this.notice.textContent = text ?? "";
    this.notice.classList.toggle("atl-show", !!text);
  }

  /** Where the selected events of layers sent as levels are (shown over their bins). */
  setMarked(marked: Record<string, Float64Array>): void {
    this.marked = marked;
    this.requestRender();
  }

  /** The selection in numbers, as Python wrote them (none: no panel). Its × hides it until
   * the next selection. */
  setSummary(layers: LayerSummary[]): void {
    this.summaryEl?.remove();
    this.summaryLayers = layers;
    const steps = (layer: string) => this.spec?.layers.find((l) => l.name === layer)?.color.steps;
    this.summaryEl = buildSummary(
      layers,
      () => {
        this.summaryEl?.remove();
        this.summaryEl = null;
      },
      (layer, hex) => stepped(hex, steps(layer), this.theme.dark),
    );
    if (!this.summaryEl) return;
    this.stage.append(this.summaryEl);
    this.placeSummary();
  }

  /** Bottom right over the plot, left of a legend in a column; the search box top left. */
  private placeSummary(): void {
    if (this.summaryEl) this.summaryEl.style.right = `${this.padRight + 6}px`;
    this.finder.el.style.left = `${this.gutter + 6}px`;
    this.finder.el.style.top = `${this.axisTopH + 4}px`;
  }

  setNotes(notes: Notes): void {
    this.notes = notes ?? {};
    const ids = new Set([...(this.notes.measures ?? []), ...this.localMeasures].map((m) => m.id));
    if (this.selectedMeasure !== null && !ids.has(this.selectedMeasure)) this.selectMeasure(null);
    this.updateToolbar();
    this.requestRender();
  }

  /** Select a measure (null: none): its ends can then be dragged, Delete removes it, and
   * `menu` (a point, CSS px) opens its menu there. */
  selectMeasure(
    id: number | null,
    menu: { x: number; y: number; beside?: { left: number; right: number; top: number; bottom: number } | null } | null = null,
    items: MenuItem[] = [],
    part: number | null = this.selectedPart,
  ): void {
    this.selectedMeasure = id;
    this.selectedPart = id === null ? null : part;
    this.measureMenu?.remove();
    this.measureMenu = null;
    if (id !== null && menu && items.length) {
      const el = div("atl-menu");
      el.setAttribute("role", "menu");
      // an item closes the menu; a choice keeps the measure selected (to go on moving it)
      const item = (text: string, act: () => void, keep: boolean) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = text;
        b.addEventListener("pointerdown", (e) => e.stopPropagation());
        b.addEventListener("click", (e) => {
          e.stopPropagation();
          // the menu closes and the plot takes the keyboard first: an action may take it on
          // (Edit text opens a text box)
          this.selectMeasure(keep ? id : null);
          this.root.focus({ preventScroll: true });
          act();
        });
        return b;
      };
      for (const it of items) {
        if (Array.isArray(it)) {
          const b = item(it[0], it[1], !!it[2]);
          b.setAttribute("role", "menuitem");
          el.append(b);
          continue;
        }
        const group = div("atl-menu-group");
        group.setAttribute("role", "group");
        group.setAttribute("aria-label", it.label);
        const title = document.createElement("span");
        title.className = "atl-menu-label";
        title.textContent = it.label;
        const choices = div("atl-menu-choices");
        for (const [text, act, on] of it.choices) {
          const b = item(text, act, true);
          b.setAttribute("role", "menuitemradio");
          b.setAttribute("aria-checked", String(on));
          choices.append(b);
        }
        group.append(title, choices);
        el.append(group);
      }
      this.stage.append(el);
      const b = menu.beside;
      if (b) {
        // right of the label, else left of it; its top at the label's top
        const room = (this.stage.clientWidth || this.width) - 4;
        const x = b.right + 8 + el.offsetWidth <= room ? b.right + 8 : Math.max(4, b.left - 8 - el.offsetWidth);
        this.placeInStage(el, x, b.top, b.bottom);
      } else this.placeInStage(el, menu.x, menu.y, menu.y - 20);
      this.measureMenu = el;
    }
    this.requestRender();
  }

  /** Put a popup (in the stage) where all of it shows: from `x`, under `below`, else over
   * `above` (its bottom there), else as high as it fits; one taller than the stage scrolls. */
  placeInStage(el: HTMLElement, x: number, below: number, above: number): void {
    const w = this.stage.clientWidth || this.width;
    const h = this.stage.clientHeight || this.height;
    el.style.maxHeight = `${Math.max(40, h - 8)}px`;
    el.style.overflowY = "auto";
    const ew = el.offsetWidth;
    const eh = el.offsetHeight;
    const top = below + eh <= h - 4 ? below : above - eh >= 4 ? above - eh : Math.max(4, h - 4 - eh);
    el.style.left = `${Math.max(4, Math.min(x, w - ew - 4))}px`;
    el.style.top = `${Math.max(0, top)}px`;
  }

  /** What the next gesture or key does, shown over the plot (null: as usual). */
  setMode(text: string | null): void {
    this.modeEl?.remove();
    this.modeEl = null;
    if (!text) return;
    this.modeEl = div("atl-mode");
    this.modeEl.textContent = text;
    this.modeEl.setAttribute("role", "status");
    this.stage.append(this.modeEl);
  }

  /** Show mark `m` (null: none): its ring, its lane in sight and, with `move`, its place
   * (`fit`: the view fits it). */
  setFocus(m: Match | null, move = false, fit = false): void {
    if (m && move) this.unhideLane(m.lane);
    this.focus = m;
    if (m && move) {
      this.pushHistory();
      this.glide(() => reveal(this, m, fit));
    } else this.requestRender();
  }

  /** Scroll lane `lane` into sight (a lane found by its name). */
  focusLane(lane: number): void {
    this.unhideLane(lane);
    this.focus = null;
    this.pushHistory();
    this.glide(() => revealLane(this, lane));
    this.focusedLane = lane;
  }

  /** The lane stepped in last (`.` and `,` without a mark found). */
  focusedLane = -1;

  /** Where the keyboard is among the marks (marknav.ts) while their stop has the focus;
   * `navAt`: where it was when it left, to come back to. */
  nav: Nav | null = null;
  navAt: Nav | null = null;
  /** The Tab stop of the marks, first in the plot. */
  readonly marksEl: HTMLDivElement;
  /** The marks as a table under the plot ("Show as table"). */
  readonly marksTable: MarksTable;
  /** Where the marks' keyboard is, said for screen readers (a live region). */
  readonly announceEl: HTMLDivElement;
  /** The tooltip shown with these rows (the keyboard's mark says them), or null. */
  tipShown: ((rows: TipRow[]) => void) | null = null;

  /** The title as shown (for what is said). */
  titleText(): string {
    return this.titleEl.textContent?.trim() ?? "";
  }

  /** `.` (forward) or `,`: the next or previous mark of the focused mark's lane, else of the
   * lane at the top of the view, from the view's left or right edge. */
  step(forward: boolean): Promise<void> {
    // one after another: quick presses step on from where the last one went
    this.stepping = this.stepping.then(() => this.stepOnce(forward));
    return this.stepping;
  }

  private stepping: Promise<void> = Promise.resolve();

  private async stepOnce(forward: boolean): Promise<void> {
    const f = this.focus;
    const scale = this.xscale;
    const order = scale === "order";
    const lane = f ? f.lane : this.focusedLane >= 0 && this.slot[this.focusedLane] >= 0 ? this.focusedLane : (this.laneAt[Math.max(0, this.rowAt(this.scrollY))] ?? 0);
    const from = f ? { x: order ? f.r : f.x, layer: f.layer, index: f.index } : { x: forward ? this.camera.left : this.camera.right, layer: null, index: -1 };
    let m: Match | null;
    try {
      m = this.callbacks.onStep ? await this.callbacks.onStep(lane, from, forward, scale) : stepHeld(this, lane, from, forward, scale);
    } catch {
      m = stepHeld(this, lane, from, forward, scale);
    }
    if (m) this.setFocus(m, true);
    else this.flashNotice(forward ? "No later mark in this lane" : "No earlier mark in this lane");
  }

  /** The selected events per layer, as indices into the layer's (sorted) events. */
  setMarks(marks: Record<string, Int32Array>): void {
    this.marks = marks;
    for (const l of this.layers) this.applyMarks(l);
    for (const b of this.bars) b.applyMarks(this.marks[b.data.spec.name]);
    this.requestRender();
    this.updateToolbar();
    this.marksTable?.refresh();
  }

  // ------------------------------------------------------------------ data

  async setSpec(spec: SceneSpec, source: DataSource): Promise<void> {
    const token = ++this.loadToken;
    closeCard(this); // its mark may be gone
    this.specVersion++;
    const t0 = performance.now();
    const ids = specBufferIds(spec);
    // layers sent as levels: the coarsest level of the scale shown, for a first frame
    const leveled = spec.layers.filter((ls): ls is EventsLayerSpec => ls.type === "events" && !!ls.levels);
    const scale: XScale = spec.time.kind === "order" ? "order" : this.xscale;
    const details = leveled.map((ls) => new Detail(ls, source, this.callbacks.onWindow ?? null, this.hideFor(ls.name)));
    for (const d of details) ids.push(...d.firstIds(scale));
    const valueDetails = spec.layers
      .filter((ls): ls is ValuesLayerSpec => ls.type === "values" && !!ls.levels)
      .map((ls) => new ValueDetail(ls, source, this.callbacks.onWindow ?? null, this.hideFor(ls.name)));
    for (const d of valueDetails) ids.push(...d.firstIds());
    const barDetails = spec.layers
      .filter((ls): ls is IntervalsLayerSpec => ls.type === "intervals" && !!ls.levels)
      .map((ls) => new BarDetail(ls, source, this.callbacks.onWindow ?? null, () => this.theme, this.hideFor(ls.name)));
    for (const d of barDetails) ids.push(...d.firstIds(scale));
    if (ids.some((id) => !source.has(id))) this.setStatus("Loading…");
    await source.ensure(ids);
    if (token !== this.loadToken) return;
    if (ids.some((id) => !source.has(id))) return; // a newer spec freed them
    if (this.status === "Loading…") this.setStatus(null);
    const firstSpec = !this.spec;
    const oldExtent = this.spec?.time.extent;
    // follow=: a view that follows now keeps its span and now's place through new data
    const kept = firstSpec ? null : this.followedView();
    const followed = !!this.spec?.time.now?.follow;
    this.spec = spec;
    this.axis = new TimeAxis(spec.time);
    for (const l of this.layers) l.detail?.destroy();
    for (const v of this.values) v.detail?.destroy();
    for (const b of this.bars) b.detail?.destroy();
    this.layers = spec.layers
      .filter((ls): ls is EventsLayerSpec => ls.type === "events")
      .map((ls) => {
        const layer = this.makeLayer(decodeEvents(ls, source, this.hideFor(ls.name)));
        const detail = details.find((d) => d.spec === ls);
        if (detail) {
          detail.preload(scale);
          layer.detail = detail;
          layer.index = new Uint32Array(0);
        }
        return layer;
      });
    this.bars = spec.layers
      .filter((ls): ls is IntervalsLayerSpec => ls.type === "intervals")
      .map((ls) => {
        const b = new BarLayer(decodeBars(ls, source, this.hideFor(ls.name)), this.theme);
        const detail = barDetails.find((d) => d.spec === ls);
        if (detail) {
          detail.preload(scale);
          b.detail = detail;
        }
        b.applyMarks(this.marks[ls.name]);
        return b;
      });
    this.values = spec.layers
      .filter((ls): ls is ValuesLayerSpec => ls.type === "values")
      .map((ls) => {
        const v = new ValueLayer(decodeValues(ls, source, this.hideFor(ls.name)), this.theme);
        const detail = valueDetails.find((d) => d.spec === ls);
        if (detail) {
          detail.preload();
          v.detail = detail;
          v.index = new Uint32Array(0);
        }
        return v;
      });
    this.tableRows = {};
    for (const ls of spec.layers) {
      if (ls.type !== "values" && ls.table_rows) this.tableRows[ls.name] = bufferView(ls.table_rows, source);
    }
    this.localMeasures = [];
    this.measureDraft = null;
    this.handleDrag = null;
    this.lineDrag = null;
    this.selectMeasure(null);
    this.hovered = null;
    this.kept = null; // (its marks are another data's)
    this.linkedKey = "";
    for (const hide of this.hides.values()) setMarks(hide, null);
    folding.initRows(this, spec);
    const sq = spec.sequence;
    this.seq = sq ? new Sequence(new Float64Array(source.get(sq.times.id)), sq.step ?? 1, sq.count) : null;
    this.breaks = (spec.time.skip?.breaks ?? []).map(([at, span]) => ({ at, span }));
    // gaps are elapsed time (with skip=, the sequence's positions mapped back to time)
    const skip = this.axis?.skip;
    const plain = this.seq?.exact ? (skip ? this.seq.kept.map((x) => skip.time(x)) : this.seq.kept) : null;
    this.gaps = sq?.gaps ? gapsOf(new Float64Array(source.get(sq.gaps.id))) : findGaps(plain);
    this.retainDraws();
    const orderOnly = spec.time.kind === "order";
    if (orderOnly && this.xscale === "time") this.xscale = "order";
    this.focus = null;
    this.applyHidden(false);
    this.rebuildLegend();
    this.infoText = this.countText();
    this.showHiddenCount();
    this.updateToolbar();
    const sameExtent = oldExtent && oldExtent[0] === spec.time.extent[0] && oldExtent[1] === spec.time.extent[1];
    this.layout();
    this.setLimits();
    if (kept && following(this) && this.axis) {
      const span = kept.spanNs / this.axis.perNs;
      const now = nowTick(this);
      if (now !== null) this.camera.fit(now - kept.at * span, now + (1 - kept.at) * span, 0);
    } else if (firstSpec || !sameExtent || (following(this) && !followed)) {
      // (follow= set: the whole timeline, which reaches now)
      this.camera.fitExtent();
      this.history = [];
      this.adoptLinkedRange();
    }
    this.nowClock.update();
    for (const p of this.link ? others(this.link.peer) : []) p.relayout();
    this.rebase(true);
    this.updateToolbar();
    this.firstFrameAt = performance.now() - t0;
    this.callbacks.onPerf?.({ load_ms: Math.round(this.firstFrameAt) });
    this.requestRender();
  }

  infoText = "";

  /** The counts in the header: the marks drawn (not those of hidden categories), and the
   * lanes or groups. */
  private countText(): string {
    const spec = this.spec;
    if (!spec) return "";
    const drawn = (l: LayerSpec, all: number) => {
      const legend = l.color.legend;
      if (legend?.kind === "continuous") return this.inRange(l.name, legend.title) ?? all;
      const off = legend?.kind === "categories" && legend.hideable ? this.hidden[legend.title] : undefined;
      if (!off?.length || legend?.kind !== "categories" || legend.items.some((it) => it.count === undefined)) return all;
      return legend.items.reduce((n, it) => n + (off.includes(it.label) ? 0 : (it.count ?? 0)), 0);
    };
    const counts: string[] = [];
    const events = spec.layers.reduce((n, l) => n + (l.type === "events" ? drawn(l, l.levels?.total ?? l.count) : 0), 0);
    if (events || (!this.bars.length && !this.values.length)) counts.push(`${fmtNumber(events)} event${events === 1 ? "" : "s"}`);
    for (const b of this.bars) counts.push(`${fmtNumber(drawn(b.data.spec, b.detail?.levels.total ?? b.data.count))} ${b.data.spec.name}`);
    for (const v of this.values) counts.push(`${fmtNumber(drawn(v.data.spec, v.detail?.levels.total ?? v.data.count))} samples`);
    const lanes = spec.lanes.names.length;
    const groups = spec.lanes.tree?.header?.length ?? 0;
    if (groups) counts.push(`${fmtNumber(groups)} group${groups === 1 ? "" : "s"}`);
    else if (!spec.lanes.tree) counts.push(`${fmtNumber(lanes)} lane${lanes === 1 ? "" : "s"}`);
    return counts.join(" · ");
  }

  /** How many marks of layer `name` have their number (a color column `title`) in the range
   * shown; null: none is set, or the layer's numbers are not all here (levels). */
  private inRange(name: string, title: string): number | null {
    const range = this.shown[title];
    if (!range) return null;
    const data = this.layers.find((l) => l.data.spec.name === name && !l.detail)?.data ?? this.bars.find((b) => b.data.spec.name === name && !b.detail)?.data;
    const nums = data?.numbers;
    if (!nums) return null;
    let n = 0;
    for (let i = 0; i < nums.length; i++) if (nums[i] >= range[0] && nums[i] <= range[1]) n++;
    return n;
  }

  /** The categories hidden (Timeline.hidden): a color column → its labels. */
  hidden: Hidden = {};
  /** The ranges shown of colors by numbers (Timeline.shown): a color column → [low, high]. */
  shown: Shown = {};
  private shownTimer: ReturnType<typeof setTimeout> | undefined;
  /** What each layer hides, by its name: shared with its levels and windows. */
  private readonly hides = new Map<string, Hide>();
  private hiddenTimer: ReturnType<typeof setTimeout> | undefined;

  hideFor(name: string): Hide {
    let h = this.hides.get(name);
    if (!h) {
      h = noHide();
      this.hides.set(name, h);
    }
    return h;
  }

  /** Python's (or a page's) ranges shown. A change of the reader's on its way to Python wins
   * (Python's answer to an earlier one would undo it). */
  setShown(shown: Shown): void {
    if (this.shownTimer !== undefined) return;
    const next = Object.fromEntries(Object.entries(shown).map(([k, v]) => [k, [Number(v[0]), Number(v[1])] as [number, number]]));
    if (JSON.stringify(next) === JSON.stringify(this.shown)) return;
    this.shown = next;
    this.applyHidden();
  }

  /** A drag across a legend's color bar: show only the numbers in `range` (null: all), at
   * once; Python hears of it once the drag settles. */
  showRange(title: string, range: [number, number] | null): void {
    const next = { ...this.shown };
    if (range) next[title] = range;
    else delete next[title];
    this.shown = next;
    this.applyHidden();
    clearTimeout(this.shownTimer);
    this.shownTimer = setTimeout(() => {
      this.shownTimer = undefined;
      this.callbacks.onShown?.(this.shown);
    }, HIDDEN_SEND_MS);
  }

  /** The names of the lanes hidden (Timeline.hidden_lanes): their rows are not drawn. */
  hiddenLanes: string[] = [];
  /** The names of the lanes pinned (Timeline.pinned), in the order pinned: their rows are
   * first, and stay at the top while the others scroll. */
  pinned: string[] = [];
  /** The find box's lane filter ("lane:" and a part of names): only the lanes it keeps
   * show, until the box closes; null: none. */
  laneFilter: string | null = null;

  /** Filter the lanes by a part of their names (null, "": every lane shows). */
  setLaneFilter(text: string | null): void {
    const t = text?.trim() ? text : null;
    if (t === this.laneFilter) return;
    this.laneFilter = t;
    if (this.spec) this.rowsChanged();
  }

  /** Keep the lane filter: hide the other lanes (the names no lane kept has) and open the
   * lanes it opened; then no filter. Returns how many names were hidden. */
  keepLaneFilter(): number {
    const n = this.spec?.lanes.names.length ?? 0;
    const f = folding.laneFilter(this, n);
    if (!f || !this.spec) return 0;
    const names = this.spec.lanes.names.map(String);
    const kept = new Set(names.filter((_, l) => f.keep[l]));
    const others = [...new Set(names.filter((name) => !kept.has(name)))];
    for (let l = 0; l < Math.min(n, this.open.length); l++) if (f.open[l]) this.open[l] = 1;
    this.laneFilter = null;
    const before = this.hiddenLanes.length;
    this.setHiddenLanes([...this.hiddenLanes, ...others], true);
    if (this.hiddenLanes.length === before) this.rowsChanged(); // only the filter went
    return others.length;
  }

  /** Python's (or a page's) lanes pinned; `send`: the user pinned or unpinned one. */
  setPinned(names: readonly string[], send = false): void {
    const list = [...new Set(names.map(String))];
    if (JSON.stringify(list) === JSON.stringify(this.pinned)) return;
    this.pinned = list;
    if (this.spec) this.rowsChanged();
    if (send) this.callbacks.onPinned?.(this.pinned);
  }

  /** Pin lane `lane` to the top (every lane of its name), or unpin it. */
  pinLane(lane: number, on: boolean): void {
    const name = this.spec?.lanes.names[lane];
    if (name === undefined) return;
    const n = String(name);
    this.setPinned(on ? [...this.pinned, n] : this.pinned.filter((p) => p !== n), true);
    this.flashNotice(on ? `${n} pinned to the top` : `${n} unpinned`);
  }

  /** Whether lane `lane` is pinned. */
  isPinned(lane: number): boolean {
    const name = this.spec?.lanes.names[lane];
    return name !== undefined && this.pinned.includes(String(name));
  }

  /** The rows changed (lanes hidden, pinned): lay them out again, the keyboard among the
   * marks on the lane now in its row when its own is gone. */
  private rowsChanged(): void {
    const rowOf = (n: Nav | null) => (n && n.lane >= 0 ? this.slot[n.lane] : -1);
    const was = { nav: rowOf(this.nav), navAt: rowOf(this.navAt) };
    folding.computeRows(this);
    for (const k of ["nav", "navAt"] as const) {
      const n = this[k];
      if (!n || n.lane < 0 || this.slot[n.lane] >= 0) continue;
      const lane = this.laneAt[Math.min(was[k], this.laneAt.length - 1)];
      this[k] = lane === undefined || was[k] < 0 ? { level: "plot", lane: -1 } : { level: "lane", lane };
    }
    if (this.focus && this.slot[this.focus.lane] < 0) this.focus = null;
    this.hovered = null;
    folding.clampScroll(this);
    this.layout();
    this.reportView();
    this.marksTable?.refresh();
  }
  /** The button in the header that shows the lanes hidden again. */
  private hiddenLanesEl: HTMLButtonElement;

  /** Python's (or a page's) lanes hidden; `send`: the user hid or showed them (Python hears). */
  setHiddenLanes(names: readonly string[], send = false): void {
    const list = [...new Set(names.map(String))];
    if (JSON.stringify(list) === JSON.stringify(this.hiddenLanes)) return;
    this.hiddenLanes = list;
    if (this.spec) this.rowsChanged();
    this.showHiddenCount();
    if (send) this.callbacks.onHiddenLanes?.(this.hiddenLanes);
  }

  /** Hide lane `lane` (every lane of its name: names repeat over groups). */
  hideLane(lane: number): void {
    const name = this.spec?.lanes.names[lane];
    if (name === undefined) return;
    this.setHiddenLanes([...this.hiddenLanes, String(name)], true);
    this.flashNotice(`${String(name)} hidden`);
  }

  /** Show every lane hidden. */
  showHiddenLanes(): void {
    if (!this.hiddenLanes.length) return;
    this.setHiddenLanes([], true);
    this.flashNotice("Every lane shows");
  }

  /** Show lane `lane` again if it is hidden (a lane or a mark found in it). */
  unhideLane(lane: number): void {
    const name = this.spec?.lanes.names[lane];
    if (name !== undefined && this.hiddenLanes.includes(String(name))) this.setHiddenLanes(this.hiddenLanes.filter((n) => n !== String(name)), true);
  }

  /** The header's count of lanes hidden (those of this plot's), and its button. */
  private showHiddenCount(): void {
    const names = new Set((this.spec?.lanes.names ?? []).map(String));
    const n = this.hiddenLanes.filter((h) => names.has(h)).length;
    this.hiddenLanesEl.hidden = n === 0;
    this.hiddenLanesEl.textContent = `${fmtNumber(n)} hidden`;
    const label = n === 1 ? `1 lane hidden (${this.hiddenLanes.find((h) => names.has(h))}): show it` : `${fmtNumber(n)} lanes hidden: show them`;
    this.hiddenLanesEl.setAttribute("aria-label", label);
    this.hiddenLanesEl.dataset.tip = label;
  }

  /** Python's (or a page's) categories hidden. */
  setHidden(hidden: Hidden): void {
    if (JSON.stringify(hidden) === JSON.stringify(this.hidden)) return;
    this.hidden = { ...hidden };
    this.applyHidden();
  }

  /** Draw without the categories hidden: what each layer hides, its dodging, the legend's
   * entries (changed in place, so the focus stays) and the counts (`now`: and the frame). */
  private applyHidden(now = true): void {
    for (const l of this.spec?.layers ?? []) setHide(this.hideFor(l.name), l.color.legend, this.hidden, this.shown);
    this.marksTable?.refresh();
    syncLegend(this.legendEl, this.shown);
    this.applyFocus();
    for (const l of this.layers) l.dodged = null;
    for (const row of this.legendEl?.querySelectorAll<HTMLElement>(".atl-legend-row[data-label]") ?? []) {
      const off = (this.hidden[row.dataset.title ?? ""] ?? []).includes(row.dataset.label ?? "");
      row.classList.toggle("atl-legend-off", off);
      row.setAttribute("aria-checked", String(!off));
    }
    if (!now) return;
    this.infoText = this.countText();
    this.updateToolbar();
    this.requestRender();
  }

  /** The mark a click keeps in focus (linked.ts): the marks joined to it stay, the rest of
   * its layer dims, while the pointer moves on. */
  kept: Hit | null = null;
  /** The mark whose joined marks are in focus now ("layer:index"; "": none). */
  private linkedKey = "";
  private linkedOf = new WeakMap<object, Linked>();

  /** A click kept this mark in focus (null: none is kept). */
  keep(h: Hit | null): void {
    this.kept = h;
    this.focusLinked();
  }

  /** Bring forward the marks joined to the mark kept, or else to the one under the pointer
   * (an event's route, a bar's tree and chain): the others of its layer dim. A mark that
   * joins none dims nothing. */
  focusLinked(): void {
    let found: { name: string; key: string; mask: Uint8Array } | null = null;
    for (const h of [this.kept, this.hovered]) {
      const t = h && this.joinsOf(h);
      if (!h || !t) continue;
      const key = `${t.name}:${h.index}`;
      if (key === this.linkedKey) return;
      const mask = t.linked.of(h.index);
      if (mask) {
        found = { name: t.name, key, mask };
        break;
      }
    }
    const key = found?.key ?? "";
    if (key === this.linkedKey) return;
    this.linkedKey = key;
    for (const hide of this.hides.values()) setMarks(hide, null);
    if (found) setMarks(this.hideFor(found.name), found.mask);
    this.requestRender();
  }

  /** The marks of a layer changed (a window's events came): what was in focus is gone. */
  private dropLinked(at: number): void {
    if (this.kept && !this.kept.bar && !this.kept.val && this.kept.layer === at) this.kept = null;
    this.linkedKey = "";
    for (const hide of this.hides.values()) setMarks(hide, null);
    this.focusLinked();
  }

  /** What joins the marks of a hit's layer (an events layer, or bars sent whole), when it
   * joins any. */
  private joinsOf(h: Hit): { name: string; linked: Linked } | null {
    if (h.val || h.bin) return null;
    let data: { spec: { name: string } };
    let make: () => Linked;
    if (h.bar) {
      const d = this.bars[h.layer]?.data;
      if (!d || d.index || d.spec.levels) return null;
      data = d;
      make = () => new Linked({ count: d.count, parents: d.parents, links: d.links, linkCount: d.spec.links?.count });
    } else {
      // (a layer sent as levels: the events of its window, with their routes in it)
      const l = this.layers[h.layer];
      if (!l) return null;
      const d = l.data;
      data = d;
      make = () => new Linked({ count: d.count, route: d.segments, routeCount: d.spec.route?.count });
    }
    let linked = this.linkedOf.get(data);
    if (!linked) {
      linked = make();
      this.linkedOf.set(data, linked);
    }
    return linked.joins ? { name: data.spec.name, linked } : null;
  }

  /** The legend entry under the pointer (or the keyboard's): the other categories dim. */
  legendFocus: Focus | null = null;

  /** An entry of the legend came into focus (null: none is): dim the other categories. */
  focusCategory(focus: Focus | null): void {
    const was = this.legendFocus;
    if (was?.title === focus?.title && was?.label === focus?.label) return;
    this.legendFocus = focus;
    this.applyFocus();
    this.requestRender();
  }

  /** Dim every category but the one in focus; none for a hidden one (nothing would stay). */
  private applyFocus(): void {
    const f = this.legendFocus;
    const focus = f && !(this.hidden[f.title] ?? []).includes(f.label) ? f : null;
    for (const l of this.spec?.layers ?? []) setDim(this.hideFor(l.name), l.color.legend, focus);
  }

  /** A click on a legend entry: hide or show the category, or show only it (as Plotly does:
   * when it is the only one shown already, show them all). Python draws the plot again. */
  hideCategory(title: string, label: string, how: "toggle" | "only"): void {
    const all = new Set<string>();
    for (const l of this.spec?.layers ?? []) {
      const legend = l.color.legend;
      if (legend?.kind === "categories" && legend.title === title) for (const it of legend.items) all.add(it.label);
    }
    const off = new Set(this.hidden[title] ?? []);
    if (how === "toggle") {
      if (off.has(label)) off.delete(label);
      else off.add(label);
    } else {
      const alone = !off.has(label) && [...all].every((k) => k === label || off.has(k));
      off.clear();
      if (!alone) for (const k of all) if (k !== label) off.add(k);
    }
    const next = { ...this.hidden };
    if (off.size) next[title] = [...all].filter((k) => off.has(k));
    else delete next[title];
    this.hidden = next;
    this.applyHidden();
    // Python hears of it once the clicks settle (a double-click is three changes)
    clearTimeout(this.hiddenTimer);
    this.hiddenTimer = setTimeout(() => this.callbacks.onHidden?.(this.hidden), HIDDEN_SEND_MS);
  }

  /** The legend of the spec in the theme's colors (made again when the theme turns dark or
   * light: its swatches take the palette's step). */
  private rebuildLegend(): void {
    const old = this.legendEl;
    const act = (title: string, label: string, how: "toggle" | "only") => this.hideCategory(title, label, how);
    this.legendFocus = null; // (its entry is gone)
    this.applyFocus();
    const opts = {
      act,
      hidden: () => this.hidden,
      shown: () => this.shown,
      brush: (title: string, range: [number, number] | null) => this.showRange(title, range),
      hover: (f: Focus | null) => this.focusCategory(f),
      counts: this.legendCounts,
      // a search changed its size: a column's width, or a band's height, is the plot's
      changed: () => {
        this.layout();
        this.requestRender();
      },
    };
    this.legendEl = this.spec ? buildLegend(this.spec.layers, this.theme, opts) : null;
    if (!this.legendEl) {
      old?.remove();
      this.legendWhere = null;
      return;
    }
    this.legendEl.style.display = this.showLegend ? "" : "none";
    if (old?.parentNode) {
      // where the old one was, as it was (a column, or a band)
      this.legendEl.className = old.className;
      this.legendEl.style.top = old.style.top;
      old.replaceWith(this.legendEl);
    } else this.stage.append(this.legendEl);
  }

  private makeLayer(data: EventsData, index: Uint32Array | null = null): Layer {
    const n = data.count;
    if (data.themeColor) fillSolid(data.color, this.theme.accent, data.spec.color.alpha);
    else toStep(data, data.color, data.spec.color.steps, this.theme.dark);
    const sf = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) sf[4 * i] = data.symbol[i];
    const key = data.spec.time.id + data.spec.name;
    const v0 = freshVersion();
    const draw: MarkLayerDraw = {
      key,
      count: n,
      x: { data: new Float32Array(n), version: v0 },
      lane: { data: rowsOf(data.lane, this.slot), version: v0 },
      dy: { data: new Float32Array(n), version: v0 },
      size: { data: data.size, version: v0 },
      color: { data: data.color, version: v0 },
      sf: { data: sf, version: v0 },
      offset: 0,
      scale: 1,
      laneTop: 0,
      fade: false,
      visible: new Uint32Array(n),
      visibleCount: 0,
    };
    const layer: Layer = { data, draw, xs: new Float64Array(n), dodged: null, baseSize: Float32Array.from(data.size), index };
    if (this.markScale !== 1) this.scaleMarks(layer);
    this.applyMarks(layer);
    return layer;
  }

  /** Every array changed (a new renderer): upload them all again. */
  private bumpAll(l: Layer): void {
    for (const a of [l.draw.x, l.draw.lane, l.draw.dy, l.draw.size, l.draw.color, l.draw.sf]) a.version++;
  }

  private applyMarks(l: Layer): void {
    const sf = l.draw.sf.data;
    for (let i = 0; i < l.data.count; i++) sf[4 * i + 1] &= ~FLAG_SELECTED;
    const m = this.marks[l.data.spec.name];
    const index = l.index;
    if (m && index) {
      // a window's events: the selected ones among them (both in the layer's order)
      for (const g of m) {
        const i = lowerBound(index, g);
        if (i < index.length && index[i] === g) sf[4 * i + 1] |= FLAG_SELECTED;
      }
    } else if (m) for (const i of m) if (i >= 0 && i < l.data.count) sf[4 * i + 1] |= FLAG_SELECTED;
    l.draw.sf.version++;
  }

  /** A window's events came for a layer sent as levels: they are its events now. */
  setWindow(detail: Detail, data: EventsData, index: Uint32Array): void {
    const at = this.layers.findIndex((l) => l.detail === detail);
    if (at < 0) return;
    const layer = this.makeLayer(data, index);
    layer.detail = detail;
    this.layers[at] = layer;
    if (this.hovered && !this.hovered.bar && !this.hovered.val && this.hovered.layer === at) picking.setHovered(this, null);
    this.dropLinked(at);
    this.rebase(true);
    this.retainDraws();
    this.requestRender();
  }

  /** An intervals layer sent as levels draws other bars (a level's or a window's). */
  showBars(at: number, bars: BarLayer): void {
    this.bars[at] = bars;
    bars.rebase(this.base, this.xscale === "order", this.baseVersion * 1000 + 1);
    bars.setSlots(this.slot);
    bars.recolor(this.theme);
    bars.applyMarks(this.marks[bars.data.spec.name]);
    if (this.hovered?.bar && this.hovered.layer === at) picking.setHovered(this, null);
    this.retainDraws();
  }

  /** The exact times of the order from rank `offset` (a window's). */
  setSequence(offset: number, times: Float64Array): void {
    this.seq?.setSlice(offset, times);
  }

  /** Let the renderer forget what no layer draws any more. */
  retainDraws(): void {
    const keys = new Set([...this.layers.map((l) => l.draw.key), ...this.bars.map((b) => b.draw.key)]);
    for (const l of this.layers) l.detail?.keys(keys);
    for (const b of this.bars) b.detail?.keys(keys);
    this.renderer?.retain(keys);
  }

  // ------------------------------------------------------------------ scales and camera

  /** x positions of a layer's events on the current scale. */
  xsrc(l: Layer): Float64Array {
    return this.morphX.get(l) ?? (this.xscale === "order" ? l.data.rank : l.data.time);
  }

  /** Between Time and Order: each event's x in this frame, in the new scale's ticks. */
  private readonly morphX = new Map<Layer, Float64Array>();
  private morphing: { frame: number; done: () => void } | null = null;

  /** Where the events and bars are on screen now (px from the plot's left), per layer. */
  private screenXs(): { events: Float32Array[]; bars: [Float32Array, Float32Array][] } {
    const { left, scale } = this.camera;
    const px = (src: Float64Array) => Float32Array.from(src, (x) => (x - left) * scale);
    return {
      events: this.layers.map((l) => px(this.xsrc(l))),
      bars: this.bars.map((b) => {
        const [s, e] = b.ends(this.xscale === "order");
        return [px(s), px(e)];
      }),
    };
  }

  /** The Time / Order switch, shown: each event and bar moves from where it was on screen to
   * where it goes, for MORPH_MS (the camera is already the new scale's). Layers sent as
   * levels, values, notes and the axis change at once. */
  private morphFrom(before: { events: Float32Array[]; bars: [Float32Array, Float32Array][] }): void {
    this.finishMorph();
    const after = this.screenXs();
    const { left, scale } = this.camera;
    const xs = this.layers.map((l) => new Float64Array(l.data.time.length));
    const bs = this.bars.map((b) => ({ start: new Float64Array(b.data.count), end: new Float64Array(b.data.count), maxDur: new Float64Array(b.data.maxDur.length) }));
    const at = (e: number) => {
      this.layers.forEach((l, k) => {
        const p0 = before.events[k];
        const p1 = after.events[k];
        const x = xs[k];
        if (!p0 || p0.length !== x.length) return;
        for (let i = 0; i < x.length; i++) x[i] = left + (p0[i] + (p1[i] - p0[i]) * e) / scale;
        this.morphX.set(l, x);
        l.dodged = null;
      });
      this.bars.forEach((b, k) => {
        const m = bs[k];
        const [s0, e0] = before.bars[k] ?? [];
        const [s1, e1] = after.bars[k];
        if (!s0 || s0.length !== m.start.length) return;
        m.maxDur.fill(0);
        for (let i = 0; i < m.start.length; i++) {
          m.start[i] = left + (s0[i] + (s1[i] - s0[i]) * e) / scale;
          m.end[i] = left + (e0[i] + (e1[i] - e0[i]) * e) / scale;
          const lane = b.data.lane[i];
          m.maxDur[lane] = Math.max(m.maxDur[lane], m.end[i] - m.start[i]);
        }
        b.morph = m;
      });
      this.rebase(true);
      this.requestRender();
    };
    const done = () => {
      this.morphX.clear();
      for (const b of this.bars) b.morph = null;
      for (const l of this.layers) l.dodged = null;
      this.morphing = null;
      this.rebase(true);
      this.requestRender();
    };
    const start = performance.now();
    const step = (now: number) => {
      if (!this.morphing) return;
      const t = Math.min(1, (now - start) / MORPH_MS);
      if (t >= 1) return done();
      at(t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2); // ease in and out: a move of its own
      this.morphing.frame = requestAnimationFrame(step);
    };
    at(0);
    this.morphing = { frame: requestAnimationFrame(step), done };
  }

  private finishMorph(): void {
    const m = this.morphing;
    if (!m) return;
    cancelAnimationFrame(m.frame);
    m.done();
  }

  /** The view following now, before a new spec: now's place in it (0 to 1) and its span
   * in ns; null: not following, or now not in view. */
  private followedView(): { at: number; spanNs: number } | null {
    if (!following(this) || !this.axis) return null;
    const now = nowTick(this);
    const cam = this.camera;
    if (now === null || now < cam.left || now > cam.right) return null;
    return { at: (now - cam.left) / cam.span, spanNs: cam.span * this.axis.perNs };
  }

  /** The time axis' limits again (follow=: the whole timeline reaches now). */
  refreshLimits(): void {
    this.setLimits();
  }

  private setLimits(): void {
    if (!this.spec) return;
    const zoom = this.xscale === "order" ? null : this.spec.time.zoom;
    this.camera.setSpans(zoom?.min ?? null, zoom?.max ?? null);
    if (this.xscale === "order") {
      const n = this.spec.sequence?.count ?? 1;
      this.camera.setLimits([-0.5, Math.max(0.5, n - 0.5)], 1 / 200);
    } else {
      const t = this.spec.time;
      const per = UNIT_NS[t.unit] ?? 1;
      // one pixel shows at least 0.05 ns, or a billionth of the extent for plain numbers
      const min = t.kind === "number" ? Math.max(1e-300, (t.extent[1] - t.extent[0]) * 1e-9) : 0.05 / per;
      // linked: the time of the whole group, so this view can follow the others anywhere
      const extent = wholeTime(this, [t.extent[0], t.extent[1]]);
      if (this.link) {
        const to = frameOf(t);
        for (const p of others(this.link.peer)) {
          const e = p.extent();
          const f = p.frame();
          if (!e || !f || !compatible(f, to, this.link.spec.align)) continue;
          extent[0] = Math.min(extent[0], convert(e[0], f, to, this.link.spec.align));
          extent[1] = Math.max(extent[1], convert(e[1], f, to, this.link.spec.align));
        }
      }
      this.camera.setLimits(extent, min);
    }
  }

  setXScale(xscale: XScale, fromUser = false): void {
    if (xscale === "order" && this.spec && !this.spec.sequence?.count) return; // samples only
    if (!this.spec || (xscale === "time" && this.spec.time.kind === "order")) {
      this.xscale = this.spec?.time.kind === "order" ? "order" : xscale;
      this.updateToolbar();
      return;
    }
    if (xscale === this.xscale) return;
    this.finishGlide();
    this.finishMorph();
    // the marks move from where they are (unless jumps cut, or there are too many to move)
    const marks = this.layers.reduce((n, l) => n + l.data.time.length, 0) + this.bars.reduce((n, b) => n + b.data.count, 0);
    const before = this.moves() && marks <= MORPH_MARKS ? this.screenXs() : null;
    const [a, b] = [this.camera.left, this.camera.right];
    const seq = this.seq;
    this.xscale = xscale;
    this.setLimits();
    if (seq && seq.count) {
      if (xscale === "order") {
        const r0 = seq.lower(a);
        const r1 = seq.upper(b) - 1;
        if (r1 >= r0) this.camera.fit(r0 - 0.5, r1 + 0.5, 0);
        else this.camera.fitExtent();
      } else {
        const i0 = Math.max(0, Math.min(seq.count - 1, Math.floor(a + 0.5)));
        const i1 = Math.max(0, Math.min(seq.count - 1, Math.ceil(b - 0.5)));
        this.camera.fit(seq.time(i0), seq.time(i1), 0.02);
      }
    }
    for (const l of this.layers) l.dodged = null;
    this.rebase(true);
    if (before) this.morphFrom(before);
    this.updateToolbar();
    if (fromUser) this.callbacks.onXScale?.(xscale);
    this.requestRender();
    this.reportView();
  }

  /** Show a time range (ticks), from Python's zoom_to. */
  zoomTo(range: [number, number]): void {
    if (!this.spec) return;
    let [a, b] = range;
    if (this.xscale === "order" && this.seq) {
      a = this.seq.lower(a) - 0.5;
      b = this.seq.upper(b) - 0.5;
    }
    this.pushHistory();
    this.glide(() => this.camera.fit(a, b, 0));
  }

  resetView(): void {
    if (this.isZoomed()) this.pushHistory();
    this.glide(() => {
      this.camera.fitExtent();
      this.scrollY = 0;
    });
  }

  /**
   * Positions go to the GPU as float32 relative to a base near the view. Rebase when the
   * view has moved far from it (relative to its span), so float32 keeps sub-pixel precision.
   */
  rebase(force = false): void {
    const center = this.camera.left + this.camera.span / 2;
    if (!force && Math.abs(center - this.base) < this.camera.span * 400) return;
    this.base = center;
    this.baseVersion++;
    for (const l of this.layers) {
      const src = this.xsrc(l);
      const x = l.draw.x.data;
      for (let i = 0; i < src.length; i++) x[i] = src[i] - this.base;
      l.draw.x.version = this.baseVersion * 1000 + 1;
    }
    for (const b of this.bars) b.rebase(this.base, this.xscale === "order", this.baseVersion * 1000 + 1);
  }

  /** What Python listens for (Timeline.on_click, on_hover): "click", "hover". */
  listen = new Set<string>();
  private pointSent = "";
  private pointNext: Pointed | null = null;
  private pointTimer: ReturnType<typeof setTimeout> | undefined;

  /** Tell Python of a click (any, in the plot) or of the mark under the pointer (`h`; null:
   * none), when it listens. Hovers: when the mark changes, at most one per POINT_MS (the
   * last one always reaches it). */
  reportPoint(type: "click" | "hover", h: Hit | null, e?: MouseEvent, where?: { x: number; y: number }): void {
    if (!this.listen.has(type) || !this.callbacks.onPoint || !this.spec) return;
    const mark = h ? picking.markOf(this, h) : null;
    const p = where ?? this.pointer;
    const plot = this.plot();
    const at = p && this.xscale === "time" && this.spec.time.kind !== "order" ? this.camera.fromPx(p.x - plot.x) + this.base : null;
    const lane = p ? folding.laneAtY(this, p.y) : -1;
    const keys = e ? (["shift", "alt", "ctrl", "meta"] as const).filter((k) => e[`${k}Key`]) : [];
    const point: Pointed = { type, layer: mark?.layer ?? null, index: mark?.index ?? -1, at, lane, keys };
    if (type === "click") {
      this.callbacks.onPoint(point);
      return;
    }
    const key = `${point.layer}:${point.index}`;
    if (this.pointTimer !== undefined) {
      this.pointNext = key === this.pointSent ? null : point;
      return;
    }
    if (key === this.pointSent) return;
    const send = (q: Pointed) => {
      this.pointSent = `${q.layer}:${q.index}`;
      this.callbacks.onPoint?.(q);
      this.pointTimer = setTimeout(() => {
        this.pointTimer = undefined;
        const next = this.pointNext;
        this.pointNext = null;
        if (next && `${next.layer}:${next.index}` !== this.pointSent) send(next);
      }, POINT_MS);
    };
    send(point);
  }

  reportView(): void {
    clearTimeout(this.viewTimer);
    this.viewTimer = setTimeout(() => {
      this.callbacks.onView?.(this.rangeInSight(), folding.lanesInSight(this), Array.from(this.open));
    }, 250);
  }

  /** The time range in sight in the spec's ticks: with the Order scale, the times of the
   * first and last event in sight. */
  rangeInSight(): [number, number] {
    let [a, b] = [this.camera.left, this.camera.right];
    if (this.xscale === "order" && this.seq?.count) {
      const n = this.seq.count;
      a = this.seq.time(Math.max(0, Math.min(n - 1, Math.ceil(a))));
      b = this.seq.time(Math.max(0, Math.min(n - 1, Math.floor(b))));
    }
    return [a, b];
  }

  /** Show a view set in Python (plot.view): a time range (null: the whole timeline), and
   * with `lane` (undefined: as it is) the lane of that name at the top, unfolding what it
   * is in (null: from the top). */
  setView(range: [number, number] | null, lane?: string | null): void {
    if (!this.spec) return;
    if (range) this.zoomTo(range);
    else this.resetView();
    if (lane !== undefined) this.scrollToLane(lane);
  }

  scrollToLane(name: string | null): void {
    return folding.scrollToLane(this, name);
  }

  // ------------------------------------------------------------------ layout

  /** Whether the hint has shown on the first focus. */
  private hintShown = false;

  /** Size the canvases to the plot; `dpr`: draw at this many pixels per CSS px (a snapshot). */
  layout(dpr = window.devicePixelRatio || 1): void {
    const width = Math.max(120, Math.round(this.root.clientWidth || this.host.clientWidth || 600));
    // the legend's place first: a band above or below the stage takes from its height
    this.width = width;
    this.gutter = this.measureGutter();
    this.placeLegend();
    // the header (title, counts, toolbar, subtitle), the caption and a legend's band take
    // from a set height
    const headerH = (this.header.offsetHeight || 30) + (this.captionEl.hidden ? 0 : this.captionEl.offsetHeight) + this.legendBand("top") + this.legendBand("bottom");
    // the overview strip: a plot of its own height grows by it, a set height gives it room
    this.overviewH = overviewStrip.wanted(this) ? overviewStrip.stripHeight(this.fs) + overviewStrip.STRIP_GAP : 0;
    const bands = this.measureBands.head + this.measureBands.foot + this.overviewH;
    // lanes of a set height (Lanes.height) fit, up to 560 px of them; else AUTO_LANE each
    const setLane = this.spec?.lanes.layout?.height;
    const lanesH = setLane ? Math.min(560, Math.max(setLane, this.autoRows * setLane)) : Math.min(560, Math.max(80, this.autoRows * AUTO_LANE));
    const auto = this.axisTopH + this.axisBottomH + bands + PAD_BOTTOM + lanesH;
    const full = this.isFullscreen();
    const stageH = full
      ? Math.max(120, (this.root.clientHeight || window.innerHeight) - headerH)
      : this.fixedHeight
        ? Math.max(120, this.fixedHeight - headerH)
        : auto;
    this.stage.style.height = `${stageH}px`;
    this.width = width;
    this.height = stageH;
    this.dpr = dpr;
    for (const c of [this.back, this.front]) {
      c.width = Math.round(width * dpr);
      c.height = Math.round(stageH * dpr);
      c.style.width = `${width}px`;
      c.style.height = `${stageH}px`;
    }
    if (this.renderer) {
      this.renderer.canvas.style.width = `${width}px`;
      this.renderer.canvas.style.height = `${stageH}px`;
      this.renderer.resize(width, stageH, dpr);
    }
    this.placeSummary();
    this.shareSizes();
    const plot = this.plot();
    // lanes fill the height (dodging then has room to spread ties); when they do not fit at
    // MIN_LANE they keep that height and scroll, with the top lane kept in view
    // the row at the top, and how far into it: kept when the rows change height
    const topRow = this.rowPlaceAt(this.scrollY);
    const into = this.rowH(topRow) > 0 ? (this.scrollY - this.rowPlace(topRow)) / this.rowH(topRow) : 0;
    // (a unit, with lanes of their own heights: the smallest of them has room for its name)
    const least = this.minLane() / Math.min(1, this.minRowUnits());
    this.laneH = Math.max(least, plot.h / Math.max(1, this.rowUnits()));
    // a tree's lanes stay compact: folding and unfolding then only moves the lanes below
    if (this.spec?.lanes.tree?.compact) this.laneH = Math.max(least, Math.min(this.laneH, Math.round(this.fs * 2.4)));
    // Lanes.height: that, whatever the room
    if (setLane) this.laneH = Math.max(6, setLane);
    this.scrollY = this.rowPlace(topRow) + into * this.rowH(topRow);
    folding.clampScroll(this);
    this.camera.setWidth(plot.w);
    this.setLimits();
    this.requestRender();
  }

  /** Linked plots take the widest lane names and legend of their group, so their time axes
   * line up; the others lay out again when this view's own sizes change. */
  private shareSizes(): void {
    const own = { gutter: this.gutter, padRight: this.padRight };
    const changed = own.gutter !== this.own.gutter || own.padRight !== this.own.padRight;
    this.own = own;
    if (!this.link) return;
    const peers = others(this.link.peer);
    for (const p of peers) {
      const s = p.sizes();
      this.gutter = Math.max(this.gutter, s.gutter);
      this.padRight = Math.max(this.padRight, s.padRight);
    }
    if (changed) for (const p of peers) p.relayout();
  }

  // ------------------------------------------------------------------ linking

  /** Join a group of linked plots (null: leave it). */
  setLink(spec: LinkSpec | null): void {
    if (spec && this.link && spec.group === this.link.spec.group && spec.align === this.link.spec.align) return;
    if (this.link) {
      const old = others(this.link.peer);
      leave(this.link.peer);
      this.link = null;
      for (const p of old) p.relayout();
    }
    this.linkedCursor = null;
    if (spec) {
      const peer = this.makePeer(spec.group);
      this.link = { spec, peer };
      join(peer);
      this.adoptLinkedRange();
    }
    this.setLimits();
    this.layout();
    for (const p of this.link ? others(this.link.peer) : []) p.relayout();
  }

  private makePeer(group: string): LinkPeer {
    return {
      group,
      frame: () => (this.spec ? frameOf(this.spec.time) : null),
      extent: () => (this.spec ? [this.spec.time.extent[0], this.spec.time.extent[1]] : null),
      range: () => (this.spec ? this.timeRange() : null),
      follow: (range, from, align) => this.followRange(range, from, align),
      cursor: (at, from, align) => this.followCursor(at, from, align),
      sizes: () => this.own,
      relayout: () => {
        this.setLimits();
        this.layout();
      },
    };
  }

  /** The time range shown, in ticks (on the Order scale: the times of the events at the edges). */
  private timeRange(): [number, number] {
    if (this.xscale !== "order" || !this.seq?.count) return [this.camera.left, this.camera.right];
    return [this.timeAt(this.camera.left), this.timeAt(this.camera.right)];
  }

  /** The time at position x (ticks; on the Order scale interpolated between the events). */
  private timeAt(x: number): number {
    if (this.xscale !== "order" || !this.seq?.count) return x;
    const seq = this.seq;
    const i = Math.max(0, Math.min(seq.count - 1, Math.floor(x)));
    const j = Math.min(seq.count - 1, i + 1);
    const f = Math.max(0, Math.min(1, x - i));
    return seq.time(i) + (seq.time(j) - seq.time(i)) * f;
  }

  /** The position of time t (ticks) on the current scale. */
  xAt(t: number): number {
    if (this.xscale !== "order" || !this.seq?.count) return t;
    const seq = this.seq;
    const j = seq.lower(t);
    if (j <= 0) return -0.5;
    if (j >= seq.count) return seq.count - 0.5;
    const span = seq.time(j) - seq.time(j - 1);
    return j - 1 + (span > 0 ? (t - seq.time(j - 1)) / span : 1);
  }

  /** Tell the group which time range this view shows. */
  private shareRange(): void {
    if (!this.link || this.following || !this.spec) return;
    const from = frameOf(this.spec.time);
    const range = this.timeRange();
    for (const p of others(this.link.peer)) p.follow(range, from, this.link.spec.align);
  }

  private followRange(range: [number, number], from: LinkFrame, align: Align): void {
    if (!this.spec) return;
    const to = frameOf(this.spec.time);
    if (!compatible(from, to, align)) return;
    const a = this.xAt(convert(range[0], from, to, align));
    const b = this.xAt(convert(range[1], from, to, align));
    if (!(b > a)) return;
    this.following = true;
    this.camera.fit(a, b, 0);
    this.rebase();
    this.requestRender();
    this.reportView();
    this.updateToolbarSoon();
    this.following = false;
  }

  private followCursor(at: number | null, from: LinkFrame | null, align: Align): void {
    if (!this.spec || at === null || !from) {
      if (this.linkedCursor !== null) {
        this.linkedCursor = null;
        this.requestRender();
      }
      return;
    }
    const to = frameOf(this.spec.time);
    this.linkedCursor = compatible(from, to, align) ? convert(at, from, to, align) : null;
    this.requestRender();
  }

  /** Show the pointer's time in the other views of the group (null: it left the plot). */
  shareCursor(px: number | null): void {
    if (!this.link || !this.spec) return;
    const at = px === null ? null : this.timeAt(this.camera.fromPx(px - this.plot().x));
    const from = frameOf(this.spec.time);
    for (const p of others(this.link.peer)) p.cursor(at, from, this.link.spec.align);
  }

  /** On joining a group, or new data: show what the group shows. */
  private adoptLinkedRange(): void {
    if (!this.link || !this.spec) return;
    for (const p of others(this.link.peer)) {
      const r = p.range();
      const f = p.frame();
      if (r && f) {
        this.followRange(r, f, this.link.spec.align);
        return;
      }
    }
  }

  /** The legend where Timeline.legend puts it: in a column right of the plot ("right", or
   * "auto" when that leaves the plot 360 px), else in a band above it ("top", or "auto") or
   * below it ("bottom"). A band is outside the stage, as the title and caption are. */
  private placeLegend(): void {
    const legend = this.legendEl;
    this.padRight = PAD_RIGHT;
    this.legendWhere = null;
    if (!legend || !this.showLegend) return;
    const w = this.legendColumnWidth(legend);
    const room = this.width - this.gutter - w - 24 >= 360;
    const where = this.legendPlace === "auto" ? (room ? "right" : "top") : this.legendPlace;
    this.legendWhere = where;
    legend.classList.toggle("atl-legend-column", where === "right");
    legend.classList.toggle("atl-legend-band", where !== "right");
    if (where === "right") {
      legend.style.top = `${this.axisTopH}px`;
      if (legend.parentNode !== this.stage) this.stage.append(legend);
      this.padRight = w + 20;
      return;
    }
    legend.style.top = "";
    const before = where === "top" ? this.stage : this.captionEl;
    if (legend.nextSibling !== before) this.root.insertBefore(legend, before);
  }

  /** The legend's width as a column: as it is, or (in a band) its widest entry and padding. */
  private legendColumnWidth(legend: HTMLElement): number {
    if (!legend.classList.contains("atl-legend-band")) return legend.offsetWidth;
    let w = 0;
    for (const e of legend.querySelectorAll<HTMLElement>(".atl-legend-row, .atl-legend-title, .atl-legend-layer, .atl-legend-more, .atl-legend-ramp, .atl-legend-search")) w = Math.max(w, e.offsetWidth);
    return Math.ceil(w) + 18; // padding and border
  }

  private measureGutter(): number {
    if (this.spec?.lanes.show_names === false) return 12;
    const set = this.spec?.lanes.layout?.width;
    if (set) return Math.round(Math.max(12, set));
    // (Lanes.label of several lines: the widest line)
    const names = this.spec?.lanes.labels ?? this.spec?.lanes.names ?? [];
    const tree = this.spec?.lanes.tree;
    const ctx = this.front.getContext("2d")!;
    ctx.font = this.font(0);
    let w = 0;
    for (let i = 0; i < Math.min(names.length, 2000); i++) {
      const indent = tree && i < tree.depth.length ? folding.treeIndent(this, tree.depth[i]) : 0;
      for (const line of names[i].split("\n")) w = Math.max(w, indent + ctx.measureText(line).width);
    }
    return Math.round(Math.min(this.width * (tree ? 0.35 : 0.3), Math.max(48, w + 20)));
  }

  headers: { list: number[]; set: Set<number> } | null = null;

  // ------------------------------------------------------------------ rows and folding

  rowKey = "";

  plot(): { x: number; y: number; w: number; h: number } {
    const { head, foot } = this.measureBands;
    const top = this.axisTopH;
    return { x: this.gutter, y: top + head, w: Math.max(10, this.width - this.gutter - this.padRight), h: Math.max(10, this.height - top - this.axisBottomH - head - foot - this.overviewH - PAD_BOTTOM) };
  }

  /** The measures laid out use bands this high (px): when they change, the lanes make room
   * (a band takes room only when used). */
  setMeasureBands(head: number, foot: number): void {
    if (head === this.measureBands.head && foot === this.measureBands.foot) return;
    this.measureBands = { head, foot };
    queueMicrotask(() => this.layout());
  }

  // ------------------------------------------------------------------ theme

  /** The theme from Python (Timeline.theme); null: the stylesheet's. */
  private themeSpec: ThemeSpec | null = null;

  /** Python's theme: its colors and font on the plot (theme.ts). */
  setTheme(spec: unknown): void {
    const next = isThemeSpec(spec) ? spec : null;
    if (JSON.stringify(next) === JSON.stringify(this.themeSpec)) return;
    this.themeSpec = next;
    this.refreshTheme();
  }

  private readTheme(): Theme {
    applyTheme(this.root, this.themeSpec);
    const s = getComputedStyle(this.root);
    // as #rrggbb, which the drawing code parses: forced colors give system colors (Canvas,
    // CanvasText, Highlight), resolved by a probe that keeps them
    const held: { probe: HTMLSpanElement | null } = { probe: null };
    const hex = (value: string): string => {
      if (/^#[0-9a-f]{6}$/i.test(value)) return value;
      const probe = (held.probe ??= this.root.appendChild(Object.assign(document.createElement("span"), { hidden: true })));
      probe.style.setProperty("forced-color-adjust", "none");
      probe.style.color = "";
      probe.style.color = value;
      const m = getComputedStyle(probe).color.match(/[\d.]+/g);
      if (!probe.style.color || !m || m.length < 3) return value;
      return `#${m.slice(0, 3).map((c) => Math.round(Number(c)).toString(16).padStart(2, "0")).join("")}`;
    };
    const v = (name: string, fallback: string) => hex(s.getPropertyValue(name).trim() || fallback);
    try {
      return this.themeFrom(v);
    } finally {
      held.probe?.remove();
    }
  }

  private themeFrom(v: (name: string, fallback: string) => string): Theme {
    const bg = v("--atl-bg", "#ffffff");
    return {
      bg,
      text: v("--atl-text", "#1b2430"),
      muted: v("--atl-muted", "#5e6875"),
      grid: v("--atl-grid", "#e6e9ed"),
      band: v("--atl-band", "#f6f7f9"),
      select: v("--atl-select", "#1b2430"),
      accent: v("--atl-accent", "#2775d4"),
      over: v("--atl-over", "#e03131"),
      dark: isDark(bg),
      font: getComputedStyle(this.root).getPropertyValue("--atl-font").trim() || fontFamily,
      radius: sizeOf(this.themeSpec?.radius, 0, 20) ?? BAR_RADIUS,
      barHeight: sizeOf(this.themeSpec?.bar_height, 4, 200) ?? 0,
    };
  }

  refreshTheme(): void {
    const old = this.theme;
    this.theme = this.readTheme();
    const t = this.theme;
    if (t.accent !== old.accent || t.dark !== old.dark) {
      for (const l of this.layers) {
        if (l.data.themeColor) {
          fillSolid(l.data.color, t.accent, l.data.spec.color.alpha);
          l.draw.color.version++;
        } else if (toStep(l.data, l.data.color, l.data.spec.color.steps, t.dark)) l.draw.color.version++;
      }
      for (const b of this.bars) b.recolor(t);
      for (const v of this.values) v.recolor(t);
    }
    if (t.dark !== old.dark && this.spec) {
      this.rebuildLegend();
      if (this.summaryEl) this.setSummary(this.summaryLayers);
    }
    // another font: text is measured again (the lane names' column, labels)
    if (t.font !== old.font && this.spec) this.layout();
    this.requestRender();
  }

  // ------------------------------------------------------------------ frame

  requestRender(): void {
    if (this.frameRequested) return;
    this.frameRequested = true;
    const run = () => {
      this.frameRequested = false;
      this.renderFrame();
    };
    if (document.hidden) setTimeout(run, 16);
    else requestAnimationFrame(run);
  }

  renderFrame(): void {
    // "auto": the strip comes when the view leaves data out, and goes when it shows it all
    if (overviewStrip.wanted(this) !== this.overviewH > 0) this.layout();
    return rendering.renderFrame(this);
  }

  // ------------------------------------------------------------------ front canvas

  /** Boxes of stem labels as drawn in the last frame (for picking). */
  stemHits: { layer: number; index: number; x0: number; y0: number; x1: number; y1: number }[] = [];
  /** Badges ("+N") of events without a box, as drawn in the last frame: a click zooms in. */
  badgeHits: { x0: number; y0: number; x1: number; y1: number; a: number; b: number; n: number }[] = [];
  /** Images of story boxes (image=) by source: loading, loaded, or failed. */
  private pictures = new Map<string, { img: HTMLImageElement; state: "loading" | "ready" | "failed" }>();

  /** The image `src`, when it has loaded; else null, and it loads (and the plot draws
   * again when it has). Links load as CORS (so a PNG snapshot of the plot still works):
   * a server that does not allow it gets no image. */
  picture(src: string): HTMLImageElement | null {
    let p = this.pictures.get(src);
    if (!p) {
      const img = new Image();
      p = { img, state: "loading" };
      const entry = p;
      this.pictures.set(src, entry);
      img.decoding = "async";
      if (!src.startsWith("data:")) img.crossOrigin = "anonymous";
      img.onload = () => {
        entry.state = "ready";
        this.requestRender();
      };
      img.onerror = () => {
        entry.state = "failed";
      };
      img.src = src;
    }
    return p.state === "ready" ? p.img : null;
  }

  /** Per stems layer: whether its lanes have room for a level of boxes (else its text goes
   * beside the marks). */
  stemsFit = new WeakMap<Layer, boolean>();
  /** Per stems layer: the boxes laid out for a view (kept while only panning). */
  stemCache = new WeakMap<
    Layer,
    {
      key: string;
      left: number;
      a: number;
      b: number;
      boxH: number;
      start: number;
      placed: Map<number, StemPlaced[]>;
      /** Each event's box lines (wrapped), and whether a line is the box's head (the time). */
      rows: Map<number, { text: string; head: boolean }[]>;
      /** Per badge (its negative index): the events it stands for, their span (x units), and
       * where they are (row; px at layout). */
      clusters: Map<number, { n: number; a: number; b: number; row: number; px0: number; px1: number }>;
      /** Badges with no place above or below: drawn on the line, around their events. */
      onLine: number[];
    }
  >();

  valueView(plot = this.plot()): ValueView {
    return drawing.valueView(this, plot);
  }

  // ------------------------------------------------------------------ picking

  pick(px: number, py: number): Hit | null {
    return picking.pick(this, px, py);
  }

  // ------------------------------------------------------------------ tools and input

  /** Switch the tool (Pan, Zoom, Select); Select only while something can be selected. */
  setTool(tool: Tool, fromUser = false): void {
    if (!TOOLS.includes(tool)) return;
    const next = this.offeredTools().includes(tool) ? tool : "pan";
    if (next === this.tool) return;
    this.tool = next;
    this.stage.dataset.tool = next;
    input.cancelDrag(this);
    this.updateToolbar();
    this.toolbar.flashHint();
    if (fromUser) this.callbacks.onTool?.(next);
  }

  private offeredTools(): Tool[] {
    return this.selectionMode === "none" ? ["pan", "zoom", "measure"] : TOOLS;
  }

  private updateToolbar(): void {
    this.toolbar.update({
      tool: this.tool,
      tools: this.offeredTools(),
      xscale: this.xscale,
      timeAvailable: this.spec?.time.kind !== "order",
      orderAvailable: !this.spec || !!this.spec.sequence?.count,
      canGoBack: this.history.some((h) => h.xscale === this.xscale),
      zoomed: this.isZoomed(),
      selected: Object.values(this.marks).reduce((n, m) => n + m.length, 0),
      legend: this.showLegend,
      hasLegend: !!this.legendEl,
      fullscreen: this.isFullscreen(),
      fullscreenAvailable: !!document.fullscreenEnabled,
      fontSize: this.fs,
      markScale: this.markScale,
      dodge: this.dodgeOn,
      dodges: this.layers.some((l) => l.data.spec.overlap === "dodge" && !isStems(l)),
      measures: !this.measuresHidden,
      hasMeasures: !!this.notes.measures?.length || this.localMeasures.length > 0,
      ranges: this.spec?.time.ranges ?? [],
      span: this.camera.span,
      table: this.marksTable?.isOpen ?? false,
    });
  }

  /** A range button (ranges=): `span` ending where the view ends, kept within the data (so
   * from the whole timeline: its last `span`); null: the whole timeline. Back undoes it. */
  showSpan(span: number | null): void {
    if (span === null) return this.resetView();
    if (this.xscale !== "time" || !(span > 0)) return;
    const [lo, hi] = this.camera.limits;
    let b = Math.min(this.camera.right, hi);
    let a = b - span;
    if (a < lo) {
      a = lo;
      b = lo + span;
    }
    this.pushHistory();
    this.glide(() => this.camera.fit(a, b, 0));
  }

  /** Show the measures, or hide them all (and the bands they take). */
  showMeasures(on: boolean): void {
    this.measuresHidden = !on;
    if (!on) this.selectMeasure(null);
    this.updateToolbar();
    this.requestRender();
  }

  /** Whether the view differs from the whole timeline (Home has something to do). */
  private isZoomed(): boolean {
    if (!this.spec) return false;
    const [a, b] = this.xscale === "order" ? [-0.5, Math.max(0.5, (this.spec.sequence?.count ?? 1) - 0.5)] : wholeTime(this, this.spec.time.extent);
    const span = (b - a) * 1.06 || 1;
    const tol = span * 1e-3;
    return Math.abs(this.camera.span - span) > tol || Math.abs(this.camera.left - (a - (b - a) * 0.03)) > tol || this.scrollY > 0.5;
  }

  /** Remember the view before a navigation, for Back (Backspace). */
  pushHistory(): void {
    const s = { left: this.camera.left, span: this.camera.span, scrollY: this.scrollY, xscale: this.xscale };
    const last = this.history[this.history.length - 1];
    const eps = s.span * 1e-6;
    if (last && last.xscale === s.xscale && Math.abs(last.left - s.left) < eps && Math.abs(last.span - s.span) < eps && last.scrollY === s.scrollY) return;
    this.history.push(s);
    if (this.history.length > HISTORY) this.history.shift();
    this.updateToolbar();
  }

  previousView(): void {
    let s = this.history.pop();
    while (s && s.xscale !== this.xscale) s = this.history.pop();
    if (s) {
      const to = s;
      this.glide(() => {
        this.camera.fit(to.left, to.left + to.span, 0);
        this.scrollY = to.scrollY;
      });
    }
    this.updateToolbar();
  }

  isFullscreen(): boolean {
    // :fullscreen, not document.fullscreenElement: inside a shadow root (marimo puts widgets
    // there) the latter is the shadow's host
    return this.root.matches(":fullscreen");
  }

  toggleFullscreen(): void {
    if (!document.fullscreenEnabled) {
      this.flashNotice("Full screen is not available here");
      return;
    }
    const done = this.isFullscreen() ? document.exitFullscreen() : this.root.requestFullscreen();
    done?.catch((err: unknown) => this.flashNotice(`Full screen is not available here (${err instanceof Error ? err.message : String(err)})`));
  }

  onFullscreenChange = (): void => {
    const full = this.isFullscreen();
    this.root.classList.toggle("atl-fullscreen", full);
    this.layout();
    this.updateToolbar();
    if (this.helpEl) this.toggleHelp(); // its Esc line changed
  };

  toggleHelp(): void {
    if (this.helpEl) {
      this.helpEl.remove();
      this.helpEl = null;
      this.root.focus({ preventScroll: true });
      return;
    }
    this.helpEl = buildHelp(this.offeredTools(), this.isFullscreen(), () => this.toggleHelp(), !!this.spec?.lanes.tree, this.renderer?.description);
    this.root.append(this.helpEl);
    this.helpEl.focus({ preventScroll: true });
  }

  /** The toolbar: shown, on hover, none, or some buttons (`Timeline(toolbar=)`). */
  setToolbar(show: ToolbarShow): void {
    this.toolbar.configure(show);
    this.layout(); // the header's height may change
  }

  /** Show the marks as a table under the plot, or close it (`on`: which). */
  toggleTable(on = !this.marksTable.isOpen): void {
    this.marksTable.open(on);
    this.updateToolbar();
    if (on) this.marksTable.el.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
    else this.root.focus({ preventScroll: true });
  }

  toggleLegend(): void {
    this.setLegend(this.showLegend ? false : this.legendPlace);
    const place = this.legendPlace === "auto" ? true : this.legendPlace;
    this.callbacks.onLegend?.(this.showLegend ? place : false);
  }

  /** The height of the legend's band above or below the stage (0: it is not there). */
  legendBand(where: "top" | "bottom"): number {
    return this.showLegend && this.legendEl && this.legendWhere === where ? this.legendEl.offsetHeight : 0;
  }

  /**
   * The plot as a PNG: its title, the lanes, axis and marks as they are on screen, and the
   * legend; at least twice the screen's resolution.
   */
  async snapshot(): Promise<Blob> {
    const legend = this.showLegend && this.legendEl ? await legendPainter(this.legendEl, this.stage) : null;
    const title = this.titleEl.textContent ?? "";
    const subtitle = this.subtitleEl.textContent ?? "";
    const caption = this.captionEl.textContent ?? "";
    const [tH, sH, cH] = bands(this.fs, title, subtitle, caption);
    const titleH = tH + sH; // the stage goes under the title and subtitle
    // and a legend in a band above or below it (legend="top" / "bottom")
    const above = this.legendBand("top");
    const below = this.legendBand("bottom");
    const stageY = titleH + above;
    const totalH = this.height + titleH + above + below + cH;
    const scale = Math.max(2, this.dpr);
    const out = document.createElement("canvas");
    out.width = Math.round(this.width * scale);
    out.height = Math.round(totalH * scale);
    const ctx = out.getContext("2d")!;
    ctx.scale(scale, scale);
    ctx.fillStyle = this.theme.bg;
    ctx.fillRect(0, 0, this.width, totalH);
    ctx.textBaseline = "middle";
    if (title) {
      ctx.font = `600 ${this.fs + 2}px ${this.theme.font}`;
      ctx.fillStyle = this.theme.text;
      ctx.fillText(title, 10, tH / 2 + 2);
    }
    const line = (text: string, size: number, y: number) => {
      ctx.font = `${size}px ${this.theme.font}`;
      ctx.fillStyle = this.theme.muted;
      ctx.fillText(fit(ctx, text, this.width - 20), 10, y); // one line, cut with … (as in SVG)
    };
    if (subtitle) line(subtitle, this.fs, tH + sH / 2 + (title ? 0 : 2));
    if (caption) line(caption, Math.max(6, this.fs - 1), stageY + this.height + below + cH / 2);
    // draw a frame without the hover ring, at the picture's resolution, and copy the canvases
    // in the same task: a WebGPU canvas can only be read in the task that drew it
    const hovered = this.hovered;
    this.hovered = null;
    const sharp = this.dpr < scale;
    if (sharp) this.layout(scale);
    // WebGPU hands the frame's pixels back itself (its canvas cannot be copied everywhere)
    const pixels = this.renderer?.captureNext?.() ?? null;
    this.renderFrame();
    ctx.drawImage(this.back, 0, stageY, this.width, this.height);
    let front: HTMLCanvasElement = this.front;
    if (pixels || sharp) {
      // keep the front canvas as drawn, to go on top once the pixels are back, and before
      // layout() sizes it back to the screen, which clears it
      front = document.createElement("canvas");
      front.width = this.front.width;
      front.height = this.front.height;
      front.getContext("2d")!.drawImage(this.front, 0, 0);
    }
    if (!pixels && this.renderer) ctx.drawImage(this.renderer.canvas, 0, stageY, this.width, this.height);
    this.hovered = hovered;
    if (sharp) this.layout();
    if (pixels) {
      const img = await pixels.catch((err) => {
        console.warn("[anytimeline] reading the frame back failed; copying the canvas", err);
        return null;
      });
      if (img) {
        const gpu = document.createElement("canvas");
        gpu.width = img.width;
        gpu.height = img.height;
        gpu.getContext("2d")!.putImageData(img, 0, 0);
        ctx.drawImage(gpu, 0, stageY, this.width, this.height);
      } else if (this.renderer) {
        // draw the frame again and copy the canvas in the same task (best effort)
        this.hovered = null;
        if (sharp) this.layout(scale);
        this.renderFrame();
        ctx.drawImage(this.renderer.canvas, 0, stageY, this.width, this.height);
        this.hovered = hovered;
        if (sharp) this.layout();
      }
    }
    ctx.drawImage(front, 0, stageY, this.width, this.height);
    legend?.(ctx, stageY);
    this.requestRender();
    return new Promise((resolve, reject) => out.toBlob((b) => (b ? resolve(b) : reject(new Error("no image"))), "image/png"));
  }

  /** What the plot shows, for Python to draw as SVG: the size, view, folds and theme. */
  figureRequest(): FigureRequest {
    const [tH, sH, cH] = bands(this.fs, this.titleEl.textContent ?? "", this.subtitleEl.textContent ?? "", this.captionEl.textContent ?? "");
    return {
      width: Math.round(this.width),
      height: Math.round(this.height + tH + sH + cH + this.legendBand("top") + this.legendBand("bottom")),
      range: this.rangeInSight(),
      lanes: folding.lanesInSight(this),
      open: Array.from(this.open),
      theme: isDark(this.theme.bg) ? "dark" : "light",
    };
  }

  /** Open or close the Export menu (the ⋯ menu, key e). */
  toggleExport(open?: boolean): void {
    this.toolbar.toggleExport(open);
  }

  /** Whether the ⋯ menu, the Display panel or the Export menu is open. */
  get toolbarMenuOpen(): boolean {
    return this.toolbar.menuOpen;
  }

  /** Close the ⋯ menu, the Display panel and the Export menu. */
  closeMenus(): void {
    this.toolbar.closeMenus();
  }

  /**
   * Export a picture: on the clipboard, as a download, or as a file Python writes. The PNG
   * is the snapshot (the screen); the SVG is Python's, of the same view. The clipboard is
   * claimed here, during the click, with the pictures as promises.
   */
  exportImage(how: ExportHow): void {
    const name = (ext: string) => fileName(this.titleEl.textContent ?? "", ext);
    const request = this.figureRequest();
    const figure = this.callbacks.onFigure;
    const save = this.callbacks.onSaveImage;
    let done: Promise<string>;
    if (how === "copy") done = copyPng(this.snapshot()).then(() => "Copied: paste it into your slides");
    else if (how === "png") done = this.snapshot().then((png) => (download(png, name("png")), `Downloaded ${name("png")}`));
    else if (how === "save-png" && save) done = this.snapshot().then((png) => save(name("png"), request, png)).then((path) => `Saved as ${path}`);
    else if (how === "save-svg" && save) done = save(name("svg"), request, null).then((path) => `Saved as ${path}`);
    else if (figure && (how === "svg" || how === "copy-svg")) {
      const svg = figure(request);
      if (how === "svg") done = svg.then((text) => (download(new Blob([text], { type: "image/svg+xml" }), name("svg")), `Downloaded ${name("svg")}`));
      else done = copySvg(svg, svg.then((text) => svgToPng(text))).then(() => svg.then((text) => svgCopiedMessage(new Blob([text]).size)));
    } else return;
    this.flashNotice("Drawing the image…", 60_000);
    done.then(
      (message) => this.flashNotice(message, 5000),
      (err) => {
        console.warn("[anytimeline] export failed:", err);
        const copying = how === "copy" || how === "copy-svg";
        this.flashNotice(copying && err?.name === "NotAllowedError" ? "Copying is not allowed here: use Download or Save" : `Export failed: ${err instanceof Error ? err.message : String(err)}`, 6000);
      },
    );
  }

  /** Zoom time to everything on a lane and the lanes under it (a span and its children), and
   * scroll it to the top. */
  zoomToLane(lane: number): void {
    const tree = this.spec?.lanes.tree;
    if (lane < 0 || !this.spec) return;
    const last = lane + (tree && lane < tree.size.length ? tree.size[lane] : 1);
    const seq = this.xscale === "order";
    let a = Infinity;
    let b = -Infinity;
    for (const bar of this.bars) {
      const [lo, hi] = bar.ends(seq);
      const starts = bar.data.laneStarts;
      const i0 = starts[Math.min(lane, starts.length - 1)];
      const i1 = starts[Math.min(last, starts.length - 1)];
      for (let i = i0; i < i1; i++) {
        a = Math.min(a, lo[i]);
        b = Math.max(b, hi[i]);
      }
    }
    for (const l of this.layers) {
      const src = this.xsrc(l);
      const starts = l.data.laneStarts;
      const i0 = starts[Math.min(lane, starts.length - 1)];
      const i1 = starts[Math.min(last, starts.length - 1)];
      for (let i = i0; i < i1; i++) {
        a = Math.min(a, src[i]);
        b = Math.max(b, src[i]);
      }
      // a layer sent as levels: its events there, from its bins
      const e = l.detail?.extent(this.xscale, lane, last);
      if (e) {
        a = Math.min(a, e[0]);
        b = Math.max(b, e[1]);
      }
    }
    if (!(b >= a)) return;
    if (b === a) {
      a -= 0.5;
      b += 0.5;
    }
    this.pushHistory();
    this.glide(() => {
      this.camera.fit(a, b, 0.04);
      this.scrollToRow(this.slot[lane]);
    });
  }

  afterMove(): void {
    this.marksTable?.refresh();
    this.shareRange();
    this.requestRender();
    this.reportView();
    this.updateToolbarSoon();
  }

  private toolbarTimer: ReturnType<typeof setTimeout> | undefined;

  /** The Home and Back buttons follow the view, at most every 100 ms. */
  private updateToolbarSoon(): void {
    if (this.toolbarTimer !== undefined) return;
    this.toolbarTimer = setTimeout(() => {
      this.toolbarTimer = undefined;
      this.updateToolbar();
    }, 100);
  }

  private noticeTimer: ReturnType<typeof setTimeout> | undefined;
  /** "No events between …" over an empty view, and "Loading…" while levels or windows are on
   * their way; each shown after a moment, so that panning through a gap does not flicker. */
  private emptyEl: HTMLDivElement | null = null;
  private loadingEl: HTMLDivElement | null = null;
  private statusTimer: ReturnType<typeof setTimeout> | undefined;
  private statusWant = { empty: false, waiting: false };

  /** What the last frame found (`rendering`): nothing in view, or data on its way. */
  showStatus(empty: boolean, waiting: boolean, plot: { x: number; y: number; w: number; h: number }): void {
    const ready = !!this.spec && this.layers.length + this.bars.length + this.values.length >= this.spec.layers.length;
    empty &&= ready;
    if (!empty && this.emptyEl) this.emptyEl.hidden = true;
    if (!waiting && this.loadingEl) this.loadingEl.hidden = true;
    if (this.emptyEl && !this.emptyEl.hidden) this.placeEmpty(plot);
    const was = this.statusWant;
    this.statusWant = { empty, waiting };
    if (!empty && !waiting) {
      clearTimeout(this.statusTimer);
      this.statusTimer = undefined;
      return;
    }
    if (this.statusTimer !== undefined && was.empty === empty && was.waiting === waiting) return;
    clearTimeout(this.statusTimer);
    this.statusTimer = setTimeout(() => {
      this.statusTimer = undefined;
      const want = this.statusWant;
      if (want.waiting) {
        this.loadingEl ??= this.statusEl("atl-loading", "Loading…");
        this.loadingEl.hidden = false;
      }
      if (want.empty) {
        if (!this.emptyEl) {
          this.emptyEl = this.statusEl("atl-empty", "");
          const text = document.createElement("span");
          const all = document.createElement("button");
          all.type = "button";
          all.className = "atl-button";
          all.textContent = "Show all";
          all.addEventListener("pointerdown", (e) => e.stopPropagation());
          all.addEventListener("click", (e) => {
            e.stopPropagation();
            this.resetView();
          });
          this.emptyEl.replaceChildren(text, all);
        }
        const [text, all] = this.emptyEl.children as unknown as [HTMLElement, HTMLButtonElement];
        text.textContent = this.emptyText();
        all.hidden = !this.isZoomed();
        this.emptyEl.hidden = false;
        this.placeEmpty(this.plot());
      }
    }, 350);
  }

  private statusEl(cls: string, text: string): HTMLDivElement {
    const el = div(cls);
    el.setAttribute("role", "status");
    el.textContent = text;
    el.hidden = true;
    this.stage.append(el);
    return el;
  }

  /** The empty view's message, centered in the plot (not over the lane names or the axis). */
  private placeEmpty(plot: { x: number; y: number; w: number; h: number }): void {
    const el = this.emptyEl!;
    el.style.left = `${plot.x}px`;
    el.style.top = `${plot.y}px`;
    el.style.width = `${plot.w}px`;
    el.style.height = `${plot.h}px`;
  }

  /** "No events between 08:00 and 09:00 on Oct 12, 2026": the marks called as in the header. */
  private emptyText(): string {
    const nouns = new Set<string>();
    if (this.layers.length) nouns.add("events");
    for (const b of this.bars) nouns.add(b.data.spec.name);
    if (this.values.length) nouns.add("samples");
    const noun = nouns.size === 1 ? [...nouns][0] : "marks";
    if (this.xscale !== "time" || !this.axis) return `No ${noun} in view`;
    return `No ${noun} between ${this.axis.formatRange(this.camera.left, this.camera.right)}`;
  }

  /** A short message over the plot, for `ms` milliseconds. */
  flashNotice(text: string, ms = 1600): void {
    if (this.status) return;
    this.notice.textContent = text;
    this.notice.classList.add("atl-show");
    clearTimeout(this.noticeTimer);
    this.noticeTimer = setTimeout(() => {
      if (!this.status) this.notice.classList.remove("atl-show");
    }, ms);
  }

  /** Where event `index` of layer `layer` is drawn (CSS px in the stage), or null. */
  eventPosition(layer: number, index: number): { x: number; y: number } | null {
    const l = this.layers[layer];
    if (!l || index < 0 || index >= l.data.count) return null;
    const plot = this.plot();
    return {
      x: plot.x + (this.xsrc(l)[index] - this.camera.left) * this.camera.scale,
      y: plot.y - this.scrollY + this.rowMid(this.slot[l.data.lane[index]]) + l.draw.dy.data[index],
    };
  }

  /** Where bar `index` of intervals layer `layer` is drawn (its middle, CSS px in the stage). */
  barPosition(layer: number, index: number): { x: number; y: number } | null {
    const b = this.bars[layer];
    if (!b || index < 0 || index >= b.data.count) return null;
    const box = b.box(index, drawing.barView(this));
    return { x: box.milestone ? box.x0 : (box.x0 + box.x1) / 2, y: box.cy };
  }

  /** Time the drawing of `frames` frames while panning (for benchmarks). */
  async benchmark(frames = 60): Promise<Record<string, number>> {
    const times: number[] = [];
    const plot = this.plot();
    for (let i = 0; i < frames; i++) {
      const t0 = performance.now();
      this.camera.pan(i % 2 ? -plot.w / 50 : plot.w / 50);
      this.renderFrame();
      await this.renderer?.finish();
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    return { median_ms: times[Math.floor(times.length / 2)], p95_ms: times[Math.floor(times.length * 0.95)] };
  }

  private layoutRequested = false;
  /** The root changed size: lay out in the next frame. Inside the observer's callback the
   * stage's new height (and so the root's) could not be delivered: a loop error. */
  private readonly onResize = (): void => {
    if (this.layoutRequested) return;
    this.layoutRequested = true;
    requestAnimationFrame(() => {
      this.layoutRequested = false;
      if (this.root.isConnected) this.layout();
    });
  };

  private readonly themeWatch: MutationObserver;
  private readonly themeMedia: MediaQueryList | null;
  private readonly forcedMedia: MediaQueryList | null;
  private readonly onThemeChange = (): void => {
    // after the host's styles apply
    requestAnimationFrame(() => this.refreshTheme());
  };

  destroy(): void {
    this.nowClock.stop();
    this.marksTable.destroy();
    this.setLink(null);
    this.resizeObserver.disconnect();
    this.themeWatch.disconnect();
    this.themeMedia?.removeEventListener?.("change", this.onThemeChange);
    this.forcedMedia?.removeEventListener?.("change", this.onThemeChange);
    document.removeEventListener("fullscreenchange", this.onFullscreenChange);
    this.toolbar.destroy();
    this.tips.destroy();
    this.renderer?.destroy();
    this.root.remove();
  }
}
