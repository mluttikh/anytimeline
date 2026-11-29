# 0064: The plot as code

- Status: **accepted**, 29 November 2026. R18 of the experience report (stage 3), part 5
  of [0059](0059-bar-text.md)'s list: "`plot.code()` returns the Python that reproduces
  the current state: view, hidden categories, pinned lanes, notes".

## Decision

- **`plot.code(data=None, *, name="plot")` returns the whole plot**, not only the state
  on top of it: `atl.Timeline(...)` with the settings that differ from their defaults,
  each layer's call with the arguments it was made with (`plot.arguments`), then the view,
  `hidden`, `shown`, `selection` and `notes`. The state alone would need the reader's own
  code to go with it. With the whole plot, the code runs as it is, and it shows
  `set_defaults` users what their defaults gave.
- **What was done in the plot is in it** because the plot already sends it to Python:
  the tool, Time / Order, the text size, the legend and the Display panel's settings, the
  view, hidden categories and ranges, the selection, and measures made with the Measure
  tool.
- **Tables are names**: `data=` is one name or one per layer. By default it is `data`
  when the layers share one table, and otherwise each layer's name (made a Python name).
  A table is never written out: it is the reader's data, and it can be millions of rows.
- **The view is rounded** to the coarsest unit (days, hours, minutes, seconds, ms, µs, ns)
  that keeps both ends within a thousandth of its span, so a view from the plot reads as
  `"2026-10-12T08:07:26"` rather than to the nanosecond. Of the lanes in sight, only the
  top one is written (`View(lanes=(top,))` scrolls it to the top), and only when it is not
  the first lane. The whole timeline from the top writes no view.
- **Values as Python**: strings in double quotes, numpy times as `np.datetime64(...)`
  and `np.timedelta64(...)`, anytimeline's objects as `atl.Name(...)` with only the fields
  that differ from their defaults (required ones by place), ends as `atl.start(...)` and
  `atl.end(...)`, built-in themes by name. A value without Python source (a function, an
  aware datetime) is `...` with a comment above the code, so the code still parses.
  Calls longer than 100 characters get a line per argument.
- **A preset comes back as what it makes** (`story()` as `Timeline(...)` and `events(...)`):
  the presets are not remembered as calls, and what they make is what the plot is.
- **Not in it**: folded lanes (the plot has no setting for them yet), links between plots
  and callbacks. The report's "pinned lanes" do not exist in the plot.
- **Python only for now**: the browser has no copy-as-Python of the whole plot, since it
  does not have the layers' calls. Measures keep their own "copy as Python".

## Next

- R18 is done. Next in stage 3: R14 (ranges), then R27 (a gallery).
