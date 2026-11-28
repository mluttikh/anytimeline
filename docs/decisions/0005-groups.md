# 0005: Groups of lanes in one plot

- Status: **accepted and implemented** in 0.1.0. Recorded afterwards (0.4).
- Changes: `group=` on every layer, `Timeline(group_order=, align=)`.

## Context

Comparing hosts, regions, days or runs is the most common reason for a second plot. Separate
plots each have their own axis, legend, toolbar and colors, and cannot share a selection.

## Decision

- **Small multiples are groups in one plot**, not many plots: `group=` splits a layer's rows
  by a column; each group gets a header lane with its lanes under it, **in one lane order for
  all groups**, so the groups compare row by row. One time axis, one legend (a category has
  one color everywhere), one range per values lane across groups.
- The grouping is a lane tree (`lanes.tree` with `header`), so groups fold like spans and
  need nothing new in the browser's rows.
- `align="start"` shifts each group's times to start at 0 (on copies of the records), so
  groups of different periods compare from their start; the axis then shows durations.

## Consequences

- Layers without `group=` go above the groups; spans with `group=` put each trace under its
  group's header.
- Full screen, Save as PNG, the HTML page and a selection box take all groups at once.
- Plots that must live apart (different cells, a dashboard) are linked instead
  ([0006](0006-linked-plots.md)).
