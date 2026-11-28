# 0012: The plot is a Python object that owns its widget

- Status: **implemented** in 0.5 (unreleased with 0.4), 27 October 2026.
- Changes: `Timeline` (`plot.py`), `settings.py`, `widget.py` (protocol only), `page.py`,
  `scene.py`, `anytimeline.layers`, `parts.py` (`Route`, `Stem`, `Marker`), `view.py`
  (`View`), `types.py`, `renamed.py`; in the browser `view.ts` split into `folding`,
  `rendering`, `drawing`, `picking`, `input` and `common`.

## Context

`Timeline` was an `anywidget.AnyWidget`. Every plot had a comm, even one only saved as HTML
or shown with `display="html"`; settings were traitlets, so a wrong value was a
`TraitError` naming a trait type; a plot could not be copied or pickled; the class mixed the
protocol, the layers' logic, the HTML and the user's API in one file of 1,900 lines. In the
browser, `view.ts` had grown to 2,958 lines.

The API had grown names one at a time: `"sequence"` for what the toolbar calls Order,
`"none"` next to `None`, `label=` for a tree's lane, `labels="stems"` with `stem_shape=` and
`label_width=` that only mean something together, `plot.range` that could only be read.

## Decision

- **`Timeline` is a plain class.** Its settings are `Setting` descriptors (`settings.py`)
  with a check each, plus `@validates` and `@observes` hooks: a wrong kind is a `TypeError`,
  a wrong value a `ValueError`, both naming the setting. `plot.widget` is made the first
  time it is read or the plot is shown, with the settings as its synced traits; a change in
  the browser comes back through `Timeline._set(..., shown=True)` and is checked and
  observed as one made in Python. A value the plot refuses puts the widget back.
- **Pages need no widget**: `save_html`, `to_html` and `display="html"` read the plot.
  `save_png` needs a shown plot (the browser draws the PNG) and says so.
- **Copies and pickles** hold the layers, settings and view, not the widget, links or
  callbacks: a copy is a plot to change on its own.
- **Layers are modules** (`anytimeline.layers.events`, ...): reading the table (`build`),
  the layout and the buffers, and picking. `scene.make` lays them out together;
  `widget.py` is the protocol; `page.py` the HTML.
- **`plot.view`** is a frozen `View(start, end, lanes)`: read, the range and the lanes in
  sight (reported by the browser, debounced); set, a range and the lane to bring to the top,
  unfolding a tree's lanes above it. `zoom_to` sets the range only (no `lanes` in `_zoom`),
  so the lanes in sight stay. `None` is everything from the top.
- **`plot.dev`** holds what only developers of anytimeline need: `perf` and `benchmark`.
- **One name per idea**: `"order"` (as the toolbar), off is `None` (`selection_mode`,
  `text`), a tree's lane is `lane=`, a tree fully open is `expand="all"`, the stems of a
  story are `stems=` (`True`, a shape, or a `Stem`). Markers are `Marker` objects in
  `plot.markers`. Each option set is a `Literal` in `anytimeline.types`, and the code's
  checks take their values from those (`get_args`), so they cannot drift apart.
- **Old spellings say the new one** for one release: `renamed()` on methods (a `TypeError`
  naming the new argument), `gone()` on attributes (an `AttributeError`), and the checks of
  `xscale` and `selection_mode` name the new value.
- **No `Label` part.** The text settings of an events layer (`text`, `importance`, `stems`)
  are used apart as often as together: a `Label(text, importance)` would add a name without
  grouping anything that only matters together. `Stem` groups shape and width, which only
  matter with stems.
- **`view.ts` split by what the code does**, as module functions that take the view: the
  class keeps its state, settings, data and camera; members the modules use lost
  `private`; methods other code calls (the widget, the tests) delegate. Done by a script
  over the file, with no change in what it does: the visual tests are the check.

## Consequences

- Code that used a plot as a widget changes: `mo.ui.anywidget(plot.widget)`,
  `ipywidgets.VBox([a.widget, b.widget])`, `plot.widget.observe(...)`.
- In marimo, `plot._display_()` shows `mo.ui.anywidget(plot.widget)`; `anytimeline.marimo`
  watches the plot's settings, not traits.
- Tests: `tests/test_widget.py` (the widget made on demand, settings both ways, view, dev,
  copies, the removed names), `tests/test_types.py` (each `Literal` value accepted, others
  refused naming them), `tests/test_story.py` (stems), and in the browser
  `interaction.spec.ts` (a lane set by `plot.view` comes to the top, unfolded, and the view
  reports it).
- Lane names repeat across groups and trees: a name in `View.lanes` stands for its first
  lane.
