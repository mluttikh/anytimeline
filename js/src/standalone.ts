// Standalone plots: the data embedded in the page, so they work without a kernel and without
// network access (e.g. the documentation). Any number per page: <div class="anytimeline-embed">
// holding a <script type="application/json"> with the data (Python: Timeline._embed_html).
// Each plot starts when it comes near the screen, and follows the page's light or dark theme.

import type { Notes } from "./core/notes";
import type { LayerSummary } from "./core/summary";
import type { DataSource, RendererPreference, SceneSpec, XScale } from "./core/types";
import type { ToolbarShow } from "./core/toolbar";
import { legendSetting } from "./core/legend";
import { overviewSetting } from "./core/overview";
import { type LegendPlace, type Tool, TimelineView } from "./core/view";

/** The data of one plot, as Timeline writes it (Python: _standalone_data). */
interface Payload {
  spec: SceneSpec;
  /** Buffer id → base64 bytes. */
  buffers: Record<string, string>;
  height: number;
  renderer: RendererPreference;
  title: string;
  subtitle?: string;
  /** What screen readers read for the plot: alt=, else Timeline.describe(). */
  description?: string;
  caption?: string;
  xscale: XScale;
  tool: Tool;
  legend: boolean | LegendPlace;
  /** Categories show their counts (Timeline.legend_counts). */
  legend_counts?: boolean;
  /** The overview strip (Timeline.overview). */
  overview?: boolean | "auto";
  /** Timeline.toolbar: shown, on hover, none, or some buttons. */
  toolbar?: ToolbarShow;
  hover: boolean;
  /** Jumps glide (Timeline's animate). */
  animate?: boolean;
  /** Categories hidden (Timeline.hidden): a color column → its labels. */
  hidden?: Record<string, string[]>;
  /** Lanes hidden (Timeline.hidden_lanes): their names. */
  hidden_lanes?: string[];
  /** Lanes pinned to the top (Timeline.pinned): their names. */
  pinned?: string[];
  /** Ranges shown of colors by numbers (Timeline.shown): a color column → [low, high]. */
  shown?: Record<string, [number, number]>;
  font_size: number;
  mark_scale?: number;
  dodge?: boolean;
  /** The last zoom_to or plot.view (ticks), or null. */
  zoom: [number, number] | null;
  /** The lane plot.view put at the top, or null. */
  lanes?: string | null;
  /** The selection made in Python: layer → base64 int32 event indices. */
  marks: Record<string, string>;
  /** Per events layer sent as levels: where its selected events are (float64 triplets). */
  marked?: Record<string, string>;
  /** The selection in numbers (Timeline.summary), for its panel. */
  summary?: LayerSummary[];
  /** The notes (Timeline.notes: annotations, connections, measures). */
  notes?: Notes;
  /** The group of linked plots it is in (Timeline.link), or null. */
  link?: { group: string; align: "time" | "start" } | null;
  /** Per layer, its tooltip columns as text, by event index (absent for large layers). */
  tooltips?: Record<string, { columns: string[]; values: string[][]; numbers?: boolean[]; href?: string[] }>;
  /** Timeline.card. */
  card?: boolean;
  /** Timeline.cursor. */
  cursor?: boolean;
  /** Timeline.theme (themes.Theme.to_spec). */
  theme?: unknown;
}

function decodeBase64(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

/** Draw one plot into `host`; resolves with its view once its data is in. */
async function show(host: HTMLElement, payload: Payload): Promise<TimelineView> {
  const buffers = new Map(Object.entries(payload.buffers).map(([id, b64]) => [id, decodeBase64(b64)]));
  const source: DataSource = {
    has: (id) => buffers.has(id),
    get: (id) => buffers.get(id)!,
    ensure: (ids) => (ids.every((id) => buffers.has(id)) ? Promise.resolve() : new Promise<void>(() => {})),
  };
  // selecting needs Python, which turns gestures into table rows: none in a page (no Select
  // tool), but a selection made in Python shows
  const tips = payload.tooltips ?? {};
  const tipRows = (layer: string, index: number): string[][] => {
    const t = tips[layer];
    return t ? t.columns.map((c, k) => (t.numbers?.[k] ? [c, t.values[k][index] ?? "", "atl-tip-num"] : [c, t.values[k][index] ?? ""])) : [];
  };
  const view = new TimelineView(host, {
    renderer: payload.renderer,
    onTooltip: (layer, index) => Promise.resolve(tipRows(layer, index)),
    // a page has no Python: the card has the tooltip's columns, and the link saved with them
    onCard: (layer, index) => Promise.resolve({ rows: tipRows(layer, index), href: tips[layer]?.href?.[index] ?? null }),
    // and the table, the same columns
    onRows: (layer, indices) => Promise.resolve(indices.map((i) => tipRows(layer, i))),
  });
  view.setTitle(payload.title ?? "");
  view.setSubtitle(payload.subtitle ?? "");
  view.setDescription(payload.description ?? "");
  view.setCaption(payload.caption ?? "");
  if (host.dataset.fill === "window") {
    // a page of its own (Timeline.save_html): the plot fills the window, inside the page's
    // padding (with no scroll bar: an axis at the bottom stays in view)
    const fit = () => {
      const css = getComputedStyle(host);
      const pad = parseFloat(css.paddingTop) + parseFloat(css.paddingBottom);
      view.setHeight(Math.max(240, window.innerHeight - host.getBoundingClientRect().top * 2 - pad));
    };
    fit();
    window.addEventListener("resize", fit);
  } else view.setHeight(payload.height ?? 0);
  view.setFontSize(payload.font_size ?? 12);
  view.setMarkScale(payload.mark_scale ?? 1);
  view.setDodge(payload.dodge !== false);
  view.setHover(payload.hover !== false);
  view.setCard(payload.card !== false);
  view.setCursor(payload.cursor !== false);
  view.setTheme(payload.theme);
  view.setAnimate(payload.animate !== false);
  view.setHidden(payload.hidden ?? {});
  view.setHiddenLanes(payload.hidden_lanes ?? []);
  view.setPinned(payload.pinned ?? []);
  view.setShown(payload.shown ?? {});
  view.setLegendCounts(payload.legend_counts === true);
  view.setOverview(overviewSetting(payload.overview));
  view.setLegend(legendSetting(payload.legend));
  view.setToolbar(payload.toolbar ?? true);
  view.setSelectionMode("none");
  view.setTool(payload.tool ?? "pan");
  view.setMarks(Object.fromEntries(Object.entries(payload.marks ?? {}).map(([k, v]) => [k, new Int32Array(decodeBase64(v))])));
  view.setMarked(Object.fromEntries(Object.entries(payload.marked ?? {}).map(([k, v]) => [k, new Float64Array(decodeBase64(v))])));
  view.setSummary(payload.summary ?? []);
  view.setNotes(payload.notes ?? {});
  if (payload.link?.group) view.setLink(payload.link);
  await view.setSpec(payload.spec, source);
  view.setXScale(payload.xscale ?? "time");
  if (payload.zoom) view.zoomTo(payload.zoom);
  if (payload.lanes) view.scrollToLane(payload.lanes);
  return view;
}

/** Start the plots of the page, each when it comes near the screen; returns `add`, which
 * starts one more (a notebook's output, Python: display="html") or, without a host, any that
 * have not started. */
function embedded(): (host?: HTMLElement | null) => void {
  const views = new Map<HTMLElement, TimelineView>();
  // a notebook's output that is cleared or replaced (a cell run again) takes its plot off the
  // page: its view stops (and leaves its group of linked plots)
  const prune = () => {
    for (const [host, view] of views) {
      if (host.isConnected) continue;
      views.delete(host);
      view.destroy();
    }
  };
  const start = (host: HTMLElement) => {
    const data = host.querySelector<HTMLScriptElement>("script[type='application/json']");
    if (!data || host.dataset.state) return;
    prune();
    host.dataset.state = "loading";
    host.querySelector(".anytimeline-note")?.remove(); // says what the plot needs if scripts do not run
    show(host, JSON.parse(data.textContent!) as Payload)
      .then((view) => {
        views.set(host, view);
        host.dataset.state = "ready";
      })
      .catch((err) => {
        host.dataset.state = "error";
        console.error("[anytimeline]", err);
        host.append(`anytimeline could not draw this plot: ${String(err)}`);
      });
  };
  const near =
    "IntersectionObserver" in window
      ? new IntersectionObserver(
          (entries) => {
            for (const e of entries) {
              if (!e.isIntersecting) continue;
              near!.unobserve(e.target);
              start(e.target as HTMLElement);
            }
          },
          { rootMargin: "300px 0px" },
        )
      : null;
  const add = (host: HTMLElement) => (near ? near.observe(host) : start(host));
  document.querySelectorAll<HTMLElement>(".anytimeline-embed").forEach(add);
  // (each view follows the page's light or dark theme itself)
  return (host) => {
    if (host) {
      // a notebook's output: JupyterLab and its exports style the HTML in outputs (striped
      // table rows, padding), and not a widget's; this output only holds the plot, which then
      // looks as it does as a widget
      host.parentElement?.classList.remove("jp-RenderedHTMLCommon");
      add(host);
    } else document.querySelectorAll<HTMLElement>(".anytimeline-embed:not([data-state])").forEach(add);
  };
}

declare global {
  interface Window {
    /** Plots in a notebook's outputs (Python: display="html"): each output runs this script
     * only when the page has not run this version of it (kept under a hash of it in
     * `window.anytimelineEmbeds`), then adds its plot. */
    anytimelineEmbed?: { add: (host?: HTMLElement | null) => void };
  }
}

if (document.readyState === "loading") {
  // a page of its own: its plots are in the page when it is read
  let add: ((host?: HTMLElement | null) => void) | null = null;
  const pending: (HTMLElement | null | undefined)[] = [];
  window.anytimelineEmbed = { add: (host) => (add ? add(host) : pending.push(host)) };
  document.addEventListener("DOMContentLoaded", () => {
    add = embedded();
    pending.forEach((h) => add!(h));
  });
} else window.anytimelineEmbed = { add: embedded() };
