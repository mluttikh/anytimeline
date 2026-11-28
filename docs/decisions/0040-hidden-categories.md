# 0040: Hide categories from the legend

- Status: **implemented**, 28 November 2026 (branch `legend`). R8 of the experience report
  (stage 2), its first part: click to hide, double-click to show only. Hovering an entry
  to dim the rest comes with R9 (focus), which needs the same dimming; counts, the legend's
  position, a brush on a color bar and a search field follow.
- Changes: `plot.py` (`hidden`, `_hidden`), `scene.py` (`hideable`, `shown_rows`, `subset`,
  `_legend_marked`; `make(hidden=)`), `layers/common.py` (`mark_index`), `summary.py`,
  `describe.py`, `image.py` (the legend), `widget.py`; `legend.ts`, `view.ts`
  (`hidden`, `hideCategory`, `onHidden`), `widget.ts`, `types.ts`, `widget.css`; tests in
  `test_hidden.py`, `interaction.spec.ts`; `encodings.md`, `marimo.md`.

## Decision

- **Python leaves the rows out.** `plot.hidden` maps a color column to the categories not
  drawn; `scene.make` lays each layer out from a copy of its record with only the rows
  shown (`subset`), each keeping its table row. Rejected: hiding in the browser by a
  category per mark. It would be instant and work in saved pages, but layers sent as
  levels (bins mix categories), the summary, `describe()`, pictures and the order all
  have to agree, and only Python sees all of them. A click costs one round trip.
- **Nothing moves but the marks.** The time base, the lanes and the axis's extent are those
  of all the rows, so hiding a category never re-lays the plot out; the order (Order scale)
  is that of the marks drawn.
- **Rows still map to marks.** A layer's `perm` (mark → position in its rows) is composed
  with the subset's positions, so selection, tooltips, find and notes work unchanged;
  `common.mark_index` gives a row's mark or -1, and the few places that inverted `perm`
  use it. A hidden row stays selected and is not drawn; `_mark_at` raises for it, so a note
  on it is not drawn while it is hidden.
- **Keyed by the color column** (the legend's title), as the report proposed: layers
  colored by one column hide together, as Plotly's legend groups do. Values are the
  legend's labels (`"missing"` for rows without a value); `plot.hidden` stores them as text.
- **Gestures as Plotly's**: click toggles (after 250 ms, so that a double-click is one
  change, not two hides and a show), double-click or Alt-click shows only that category,
  and again on the only one shown shows them all. Entries are checkboxes (`aria-checked`:
  shown), reachable with Tab; Space and Alt+Enter. A hidden entry is muted, its icon gray
  and its label struck through, in the browser and in pictures.
- **Not yet**: saved pages (no Python: they show the state, not change it) and layers with a
  tree of bars (`parent=`, flame charts): their tree and critical path are of all their
  bars by position. `hideable: false` in the spec keeps their entries plain.
