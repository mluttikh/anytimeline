// One Tab stop for a set of controls, the arrow keys moving inside it: the "roving tabindex"
// of the ARIA toolbar pattern (https://www.w3.org/WAI/ARIA/apg/patterns/toolbar/). The
// toolbar and the legend's entries are one stop each, so Tab passes a plot in a few presses
// instead of one per button and category.

/** Which keys move to the next and the previous control. */
export interface RovingKeys {
  next: string[];
  previous: string[];
}

/** Left and right (a row, as the toolbar). */
export const ROW: RovingKeys = { next: ["ArrowRight"], previous: ["ArrowLeft"] };
/** Up and down, and left and right (a list that may wrap into a row, as the legend). */
export const LIST: RovingKeys = { next: ["ArrowDown", "ArrowRight"], previous: ["ArrowUp", "ArrowLeft"] };

/** A control that can take the focus: not hidden, not disabled, not in a hidden part, and
 * laid out when the plot is (CSS hides some, as `toolbar=False` does the buttons; a plot in
 * a hidden tab or cell is not laid out, and then every control counts). */
export function reachable(el: HTMLElement): boolean {
  if (el.hidden || (el as HTMLButtonElement).disabled || el.closest("[hidden]")) return false;
  const root = el.closest(".atl-root");
  return !root || root.getClientRects().length === 0 || el.getClientRects().length > 0;
}

/** The controls of `container` (`items`, read each time: they change) as one Tab stop: the
 * one last in focus, else the first. The keys move the focus and wrap; Home and End go to
 * the first and the last. Returns `refresh`, to call after the controls change. */
export function roving(container: HTMLElement, items: () => HTMLElement[], keys: RovingKeys): () => void {
  let current: HTMLElement | null = null;
  const refresh = () => {
    const all = items();
    const can = all.filter(reachable);
    if (!current || !can.includes(current)) current = can[0] ?? null;
    for (const el of all) el.tabIndex = el === current ? 0 : -1;
  };
  container.addEventListener("focusin", (e) => {
    const el = e.target as HTMLElement;
    if (!items().includes(el)) return;
    current = el;
    refresh();
  });
  container.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const forward = keys.next.includes(e.key);
    const back = keys.previous.includes(e.key);
    if (!forward && !back && e.key !== "Home" && e.key !== "End") return;
    const can = items().filter(reachable);
    const at = can.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return; // not on one of them (a menu under the ⋯ button)
    const to = e.key === "Home" ? 0 : e.key === "End" ? can.length - 1 : (at + (forward ? 1 : can.length - 1)) % can.length;
    e.preventDefault();
    e.stopPropagation(); // not the plot's keys (the arrows pan, Home shows everything)
    can[to].focus({ preventScroll: true });
  });
  refresh();
  return refresh;
}
