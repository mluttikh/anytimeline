# 0009: Tables are read once; selected rows as a table

- Status: **implemented** in 0.4, 27 October 2026.
- Changes: `Timeline.selected(layer)`, `anytimeline.marimo.selection(plot)`; lazy tables are
  read with the columns a layer uses.

## Context

`selection` gives row positions, which the user then applies to their own table. For a lazy
table that is a second read, and a database returns rows in no fixed order, so the positions
could name other rows. A lazy table was also read whole, every column, to draw a few.

## Decision

- **A layer reads its table once and keeps what it read.** A lazy table (Polars `LazyFrame`,
  DuckDB relation, Ibis) is collected with only the columns the layer's arguments name:
  column names, the fields of templates (`"{event} ({user})"`), a `Route`'s group.
- `selected(layer)` returns the selected rows of that table, as a table of the type plotted
  (pandas keeps its index; a lazy table gives what it was read into, Polars or PyArrow).
- In marimo, `anytimeline.marimo.selection(plot)` is the selection as `mo.state`: a cell that
  calls the getter runs again on a selection only, not on every pan, tool or text size that
  `mo.ui.anywidget(plot).value` re-runs on. Calling it again replaces the plot's earlier
  state (its cell run again).

## Consequences

- The plot holds a reference to each layer's table (eager tables are not copied).
- marimo stays an optional import, in `anytimeline.marimo` only.
