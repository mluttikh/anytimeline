# 0019: Defaults per method, plot.update, and an import without the widget

- Status: **implemented**, 1 November 2026 (branch `defaults`).
- Changes: `defaults.py` (new: `set_defaults`, `defaults`, `get_defaults`,
  `reset_defaults`, `takes_defaults`, `remembered`), `plot.py` (`update`, `arguments`,
  `_calls`, `_call_each`, the widget's ImportError), `__init__.py`, `pyproject.toml`;
  `tests/test_defaults.py`, `tests/test_without_widget.py`; how-tos "Set defaults, and change
  a layer" and "Install" (without the widget); reference "Defaults". Stage 2 of the export
  report (1 November 2026).

## Context

- Teams repeat the same arguments in every notebook (text size, height, the lane column of
  their logs). Changing one argument of a layer meant adding it again with every argument.
- `plot.py` imported `CallbackDispatcher` from ipywidgets, so `import anytimeline` loaded
  the widget stack (anywidget, ipywidgets, traitlets, IPython, …) also in report jobs and
  web apps that only make pictures and pages.

## Decision

- **`set_defaults(plot=, events=, intervals=, states=, values=, spans=)`**: dicts of the
  method's arguments, `plot` for the constructor. The call wins, then the defaults, then the
  signature's. Setting a method again adds to its defaults (a name set again takes the new
  value). Not defaults: `data` and `name`.
- **Checked when set**: an unknown argument raises `TypeError`, a word outside a `Literal`
  argument's options `ValueError` (from the type hints); nothing of the call is kept.
  Other values are checked when a method takes them.
- **`defaults(...)`** as a `with` block (restored also after an error); `get_defaults()` a
  copy; `reset_defaults(*methods)` of some methods or all.
- **A decorator** (`takes_defaults`) fills the arguments a call leaves out, so signatures
  keep their own defaults for editors, `help()` and the reference.
- **`plot.update(name, /, **changes)`** calls the layer's method again with its remembered
  arguments and the changes; `data=` gives other rows, else the table kept as read (a lazy
  query does not run again). The layer keeps its name (`name=` raises) and place. A failed
  update leaves the layer as it was. `remembered` keeps the outermost call: `spans` (which
  calls `intervals`) is remembered as `spans`. `remove`/`clear` forget; copies keep them.
- **`plot.arguments(name)`**: the remembered arguments that differ from the signature's
  defaults (those from `set_defaults` count as given).
- **No widget package on import.** `on_select` callbacks are a list called by
  `_call_each`: registered once; one that raises does not stop the others, and its
  traceback shows through IPython when present, else in the `anytimeline` log.
  `plot.widget` without anywidget raises an `ImportError` that names it and the
  alternatives (`display = "html"`, `save_image`, `save_html`). anywidget stays a
  dependency; ipywidgets and traitlets leave the direct dependencies.

### Not done

- anywidget as an extra: a fresh notebook would show no plot.
- Defaults for `annotate`, `connect`, `measure`: notes, rarely the same everywhere.

## Consequences

- `import anytimeline` loads no widget package (`test_without_widget.py` runs Python with
  them made missing).
- Presets (`gantt`, `story`, `compare_traces`) take the defaults too.
