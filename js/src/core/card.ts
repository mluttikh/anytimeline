// The card a click leaves (Timeline.card): a mark's details that stay while the pointer
// moves on. What the browser has, with every digit (picking.markRows with `exact`), then
// every column of the mark's row from Python (in a page: its tooltip columns), as text that
// can be selected, a button that copies it all, and a link when the layer has `href=`.
// It stays beside its mark while the view pans and zooms; Escape, its × or a click on
// empty space close it.

import { div, type Hit } from "./common";
import * as picking from "./picking";
import type { TimelineView } from "./view";

/** What Python has for a mark's card: its row's columns, and its link. */
export interface CardAnswer {
  rows: string[][];
  href?: string | null;
}

export interface CardState {
  /** The mark (picking.cardKey) and the data it is in: other data, another mark. */
  key: string;
  hit: Hit;
  data: unknown;
  /** Where it was clicked: ticks across, and px down the lanes (scrolled with them). */
  at: { x: number; y: number };
  xscale: string;
  el: HTMLDivElement;
  body: HTMLDivElement;
  link: HTMLAnchorElement;
  rows: picking.TipRow[];
  extra: string[][];
}

function dataOf(view: TimelineView, h: Hit): unknown {
  if (h.val) return view.values[h.layer]?.data;
  if (h.bar) return view.bars[h.layer]?.data;
  if (h.bin) return view.layers[h.layer]?.detail?.shown?.data;
  return view.layers[h.layer]?.data;
}

/** A link that opens a page: http(s), mailto or relative; null for any other scheme
 * (javascript: in a row of data must not run). */
export function safeHref(href: unknown): string | null {
  if (typeof href !== "string") return null;
  // as the browser reads it: tabs and line breaks anywhere, and controls and spaces around,
  // are dropped ("java\tscript:" is javascript:)
  const clean = href.replace(/[\t\n\r]/g, "").replace(/^[\u0000-\u0020]+|[\u0000-\u0020]+$/g, "");
  if (!clean) return null;
  const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(clean);
  if (scheme && !["http", "https", "mailto"].includes(scheme[1].toLowerCase())) return null;
  return clean;
}

/** Open the card of the mark `h`, clicked at `p` (CSS px in the stage). A bin of many
 * events and short bars merged have none: no one row to show. */
export function openCard(view: TimelineView, h: Hit, p: { x: number; y: number }): void {
  const spec = picking.specOf(view, h);
  if (!view.cardOn || !spec?.hover || picking.pythonIndex(view, h) < 0) return closeCard(view);
  const key = picking.cardKey(h);
  if (view.card?.key === key) return;
  const rows = picking.markRows(view, h, true);
  if (!rows) return closeCard(view);
  closeCard(view);
  const el = div("atl-card");
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-label", "Details");
  // the card is the reader's: the plot's gestures stay out of it
  for (const type of ["pointerdown", "wheel", "dblclick", "pointermove"]) el.addEventListener(type, (e) => e.stopPropagation());
  el.addEventListener("pointerenter", () => picking.setHovered(view, null));
  const tools = div("atl-card-tools");
  const copy = document.createElement("button");
  copy.type = "button";
  copy.className = "atl-card-copy";
  copy.textContent = "Copy";
  copy.setAttribute("aria-label", "Copy the details");
  copy.addEventListener("click", () => {
    const card = view.card;
    if (!card) return;
    const text = picking
      .withExtra(card.rows, card.extra)
      .filter((r) => r[2] !== "atl-tip-gap")
      .map(([k, v]) => (k ? `${k}\t${v}` : v))
      .join("\n");
    const said = (word: string) => {
      copy.textContent = word;
      setTimeout(() => (copy.textContent = "Copy"), 1200);
    };
    void navigator.clipboard?.writeText(text).then(
      () => said("Copied"),
      () => said("Not copied"),
    );
  });
  const close = document.createElement("button");
  close.type = "button";
  close.className = "atl-card-close";
  close.textContent = "×";
  close.setAttribute("aria-label", "Close the details");
  close.addEventListener("click", () => {
    closeCard(view);
    view.root.focus({ preventScroll: true });
  });
  tools.append(copy, close);
  const body = div("atl-card-rows");
  const link = document.createElement("a");
  link.className = "atl-card-link";
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = "Open ↗";
  link.hidden = true;
  el.append(tools, body, link);
  view.stage.append(el);
  const card: CardState = {
    key,
    hit: h,
    data: dataOf(view, h),
    at: { x: view.camera.fromPx(p.x - view.plot().x), y: p.y + view.scrollY },
    xscale: view.xscale,
    el,
    body,
    link,
    rows,
    extra: [],
  };
  view.card = card;
  render(view, card);
  if (view.hovered && picking.cardKey(view.hovered) === key) picking.showTooltip(view); // (hides it)
  const index = picking.pythonIndex(view, h);
  view.callbacks.onCard?.(spec.name, index).then(
    (answer) => {
      if (view.card !== card) return;
      card.extra = answer.rows ?? [];
      const href = safeHref(answer.href);
      if (href) {
        link.href = href;
        link.title = href;
        link.hidden = false;
      }
      render(view, card);
    },
    () => {},
  );
}

function render(view: TimelineView, card: CardState): void {
  card.body.replaceChildren(...picking.withExtra(card.rows, card.extra).map(picking.tipRow));
  placeCard(view);
}

export function closeCard(view: TimelineView): void {
  const card = view.card;
  if (!card) return;
  card.el.remove();
  view.card = null;
  // what it kept in focus goes with it
  if (view.kept) view.keep(null);
  // the pointer still on its mark: its tooltip, which the card kept away, comes back
  if (view.hovered && picking.cardKey(view.hovered) === card.key) picking.showTooltip(view);
}

/** Keep the card beside its mark (each frame); hidden while its mark is out of view, closed
 * when its data went (a new window, another scale). */
export function placeCard(view: TimelineView): void {
  const card = view.card;
  if (!card) return;
  if (card.xscale !== view.xscale || dataOf(view, card.hit) !== card.data) return closeCard(view);
  const plot = view.plot();
  const x = plot.x + (card.at.x - view.camera.left) * view.camera.scale;
  const y = card.at.y - view.scrollY;
  const inside = x >= plot.x && x <= plot.x + plot.w && y >= plot.y && y <= plot.y + plot.h;
  card.el.hidden = !inside;
  if (!inside) return;
  const w = card.el.offsetWidth;
  const h = card.el.offsetHeight;
  let left = x + 16;
  if (left + w > view.width - 4) left = x - w - 16;
  const top = Math.min(Math.max(4, y - 12), view.height - h - 4);
  card.el.style.transform = `translate(${Math.round(Math.max(4, left))}px, ${Math.round(Math.max(4, top))}px)`;
}
