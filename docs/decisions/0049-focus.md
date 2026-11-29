# 0049: Focus on one thing: a route, a tree, a chain

- Status: **implemented**, 29 November 2026 (branch `focus`). R9 of the experience report
  (stage 2): "Hovering an event that belongs to a route highlights the whole route and dims
  the others; clicking keeps it. The same for a span's ancestors and descendants in a
  trace, and for a task's dependency chain in a Gantt chart."
- Changes: `linked.ts` (new: `Linked`, the graphs of a layer's joins), `hiding.ts`
  (`Hide.marks`, `setMarks`, `joinedAt`; `dimmedAt` reads both), `view.ts` (`kept`, `keep`,
  `focusLinked`, `joinsOf`, `dropLinked`), `picking.ts` (`setHovered`), `input.ts` (click,
  Escape), `card.ts` (closing lets go), `rendering.ts` (the route in focus drawn
  stronger), `bars.ts` (`parents`; the critical path and the links over dimmed bars
  faint), `help.ts`; `layers/intervals.py` (each bar's parent, `parents` in the spec).
  Tests: `js/test/linked.test.ts`, `interaction.spec.ts`, `tests/test_spans.py`.

## Decision

- **What a mark is joined to**:
  - an event on a route: every event of its route (the route's segments, both ways);
  - a bar in a tree (`parent=`, `spans()`): its ancestors to the root and all its
    descendants, not its siblings or cousins;
  - a bar with links (`depends=`): the bars before it and after it, following the arrows
    all the way, but not the branches of those. "What does this wait for, what waits for
    it" is what the chain answers; a sibling branch would bring back the clutter.
  - A bar with both gets both. A mark joined to nothing dims nothing: focus is for marks
    with something to follow.
- **Dimmed as the legend dims**: the marks not joined, in the same layer, take `FLAG_DIM`
  through the same `dimmedAt`, so text, story boxes, links and the critical path fade with
  them, and the legend's focus and this one combine (either dims a mark). A per-mark mask
  (`Hide.marks`) sits beside the per-category one; setting it bumps `stamp` only.
  Other layers stay as they are: they are not on the route.
- **The route in focus is drawn stronger** (alpha 230 instead of 140): on a plot of 1,800
  routes it is the line one wants to follow.
- **Hover, and a click keeps it.** The click that opens the card also keeps the focus,
  and closing the card lets it go; with `card=False` the click keeps it alone, until
  Escape or a click on empty space. Not in the Zoom tool, where a click zooms. While a
  mark is kept, hovering others does not move the focus; a mark that joins nothing cannot
  be kept.
- **The browser works it out.** Python sends each bar's parent in a tree (`parents`, as
  the bars are sorted; 0xFFFFFFFF for a root) with layers sent whole; routes and links are
  in the spec already. The graphs are built once per data, the first time a mark of it is
  pointed at.
- **Layers sent as levels**: events focus within the window shown (its routes come with
  it); a new window lets the focus go, since its indices are another set. Bars sent as
  levels do not focus: a window carries no tree. Bins never do.
- **Pictures do not focus**: there is no pointer.

## Not in this change

- "Show only this lane's connections" on a lane name (the report's third point, after
  KronoGraph's focus). Pointing at a lane name already folds, zooms and selects; a fourth
  meaning wants a gesture of its own.
- Events of another layer on a span's lane (logs of a span) do not fade with their span.
- No browser test of a route in a window of a layer sent as levels: the levels app has no
  routes. The window's events are drawn by the same code as a layer sent whole.
