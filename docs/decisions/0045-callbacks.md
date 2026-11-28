# 0045: Callbacks for clicks, hovers and the view

- Status: **implemented**, 28 November 2026 (branch `callbacks`). R19 of the experience
  report (stage 2): "Click, hover and view callbacks (`on_click`, `on_hover`, `on_view`),
  next to the existing `on_select`."
- Changes: `plot.py` (`on_click`, `on_hover`, `on_view`, `_register`, `_pointed`, the
  `_handlers` dict, the `_listen` setting; `on_view` from `_shown`), `view.py`
  (`PointerEvent`), `data.py` (`row`), `widget.py` (the `point` message, `_listen`),
  `marimo.py` (`clicked`, `hovered`, `view`); `view.ts` (`reportPoint`, `listen`,
  `Pointed`), `picking.ts` (`markOf`, the hover report), `input.ts` (the click report),
  `widget.ts`; `tests/test_callbacks.py`, `interaction.spec.ts`, `notebook.spec.ts` and its
  app.

## Decision

- **One event type for clicks and hovers**, `PointerEvent`, frozen: `kind`, `layer`, `row`
  (the table row, as in `selection`), `data` (the row's values), `time` and `lane` under
  the pointer, and `keys`. `data` saves the lookup that every dashboard would write first;
  it is read from the layer's table (for a lazy table, the read that was drawn).
- **A click anywhere in the plot is told**, on a mark or not (`layer` None), as Bokeh's tap
  does: a click on empty space at a time and a lane is useful too (a cursor, a filter).
  Clicks of the Pan and Select tools; Zoom's and Measure's clicks are gestures of their own
  and are not told. What a click does is unchanged: it does not select by itself, and
  selecting stays `on_select`'s.
- **A hover is told when the mark under the pointer changes**, leaving one included
  (`layer` None), not on every move: Python hears of what changes, not of the pointer. At
  most one in 50 ms, the last one always (the one it settled on). The time under the
  pointer is that of the moment the mark was reached.
- **The browser tells only while Python listens**: Python syncs `_listen` (`"click"`,
  `"hover"`) as callbacks are registered and removed, so a plot without callbacks sends no
  more messages than before.
- **Bins and merged bars have no row**: a bin of many events or merged short bars stands
  for many rows; its `row` and `data` are None (its layer is named). A bin of one event is
  that event.
- **`on_view` is the view report Python already gets** (`plot.view`), a quarter of a second
  after the view stops moving, called with `plot.view` when the range or the lanes in sight
  changed. Linking plots stays the browser's (`link`): a callback that moves another plot
  waits for a round trip.
- **`on_` methods return the callback**, so they are decorators; `on_select` too (it
  returned None). A callback that raises does not stop the others, as for `on_select`.
- **marimo**: `anytimeline.marimo.clicked`, `hovered` and `view` are getters of marimo
  state, as `selection` is; calling one again replaces the plot's earlier state of that
  kind.
- **Saved pages have no Python**: the callbacks are Python's; a page tells no one.
