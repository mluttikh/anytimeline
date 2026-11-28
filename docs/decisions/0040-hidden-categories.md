# 0040: Hide categories from the legend

- Status: **implemented**, 28 November 2026 (branch `legend`). R8 of the experience report
  (stage 2), its first part: click to hide, double-click to show only. Hovering an entry
  to dim the rest comes with R9 (focus), which needs the same dimming; counts beside the
  entries, the legend's position, a brush on a color bar and a search field follow.
- Changes: `hiding.ts` (new: `Hide`, `setHide`, `hiddenAt`, `binHidden`, `flagHidden`), the
  culls, picks and loops of `rendering.ts`, `dodge.ts`, `picking.ts`, `bars.ts`,
  `values.ts`, `levels.ts`, `measure.ts`; `FLAG_HIDDEN` in `renderer.ts` and both GPU
  shaders; `view.ts` (`hidden`, `hideFor`, `applyHidden`, `hideCategory`, `countText`),
  `legend.ts`, `standalone.ts`, `widget.ts`, `types.ts`, `widget.css`. Python:
  `styling.py` (`category_codes`, legend counts), the layers' `codes`, `levels.py`
  (`Bins.cats`), `scene.py` (`hideable`, `relaid`, `subset`), `plot.py` (`hidden`,
  `_drawn`), `find.py`, `layers/common.py`, `summary.py`, `describe.py`, `image.py`,
  `page.py`, `widget.py`. Tests: `test_hidden.py`, `interaction.spec.ts`,
  `saved.spec.ts`.

## Decision

- **The browser hides.** Each mark carries its color category (a `uint16` per event, bar
  and value run; 0xFFFF: none), and the view skips the marks of hidden categories where it
  culls, picks, dodges, draws routes, links and the critical path, snaps a measure and
  draws value runs. The GPU backends draw every instance, so a hidden one gets
  `FLAG_HIDDEN` and the vertex shader gives it no area. A click changes the plot in the
  next frame, without a round trip, and saved pages hide as notebooks do.
  First built the other way, Python laying each layer out again from the rows shown: it was
  slow to answer (a double-click wait, a round trip, buffers sent again) and saved pages
  could not hide; the user asked for the browser to do it.
- **One record per layer.** `Hide` (per category, hidden or not, and the bits of a bin's
  categories) is shared by a layer's data, its levels and its windows, and changed in
  place; each drawn layer compares its `version` at cull time and flags its marks again,
  so levels and windows that come later need no wiring.
- **Bins of a layer sent as levels** carry the categories they hold as a `uint32` bitmask
  (31 and up share bit 31). Without Python (a saved page) a bin is left out only when all
  its categories are hidden; a mixed one is drawn whole. With Python, such a layer is
  binned again from the rows shown (the earlier `subset` path, kept for layers without a
  tree) so its bins and windows are exact.
- **Nothing moves but the marks.** The time base, the lanes, the axis's extent and the
  order (Order scale: hidden marks leave their slots empty) are those of all the rows.
- **Python agrees where it looks for marks.** `plot._drawn(layer)` masks the marks drawn:
  find, box selection, snapping and `describe()` use it, and `image.py` (the SVG twin)
  skips hidden marks as the browser does. The header counts the marks drawn from each
  legend item's `count`, which Python sends.
- **Keyed by the color column** (the legend's title), as the report proposed: layers
  colored by one column hide together, as Plotly's legend groups do. Values are the
  legend's labels (`"missing"` for rows without a value); `plot.hidden` stores them as text.
  Python hears of a change 300 ms after the last click, so a double-click is one message.
- **Gestures as Plotly's**: click toggles at once, double-click (its two clicks cancel out)
  or Alt-click shows only that category, and again on the only one shown shows them all.
  Entries are checkboxes (`aria-checked`: shown), reachable with Tab; Space and Alt+Enter.
  A hidden entry is muted, its icon gray and its label struck through, in the browser and
  in pictures.
