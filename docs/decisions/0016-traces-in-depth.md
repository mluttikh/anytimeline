# 0016: Flame charts are a lane layout; merging and comparing make tables

- Status: **implemented** for the release after 0.4.0, 27 October 2026.
- Changes: `layers/intervals.py` (`flame`, `nesting`, `_pack(prefer=)`), `plot.py`
  (`spans(layout=, depends=)`, `_intervals`), `grouping.py` (the tree names the lanes),
  `traces.py` (`merge`, `compare`), `presets.py` (`compare_traces`), `jaeger.py`,
  `chrome.py`. No change in the browser.

## Context

The waterfall (a lane per span) answers "what called what, when". Three questions came
next: the shape of a deep trace without hundreds of lanes (Chrome's and Perfetto's flame
charts, speedscope's time order); where the time of many requests goes (speedscope's left
heavy view, flame graphs); and what changed between two requests (Jaeger's trace
comparison). And traces come in more formats than OTLP: Jaeger's JSON, and Chrome's trace
event format, which many profilers write.

## Decision

- **A flame chart is a lane layout of the intervals layer**, not a new layer kind: with
  `flame`, the tree is built as before but kept as `nesting` (for the critical path), and
  each bar's lane is its depth. Overlapping spans of a depth pack into sub-rows, each on its
  parent's sub-row where that one is free, so a call stays under its caller. The browser
  draws it with the code it has: lanes, sub-rows, text in bars, links.
- **Merging and comparing return tables**, of the shape `spans()` reads (`span_id`,
  `parent_id`, `start`, `end`, ...), so they plot with what exists and can be filtered,
  saved or joined first. A path is the by-values (service and name) from the root; compare
  also counts the spans of one parent with the same by-values, in start order, to match
  repeated calls. Merged children that ran in parallel are scaled into their parent's width;
  `total` keeps the real time.
- **The comparison plot is a preset** (`compare_traces`), two layers on the tree's lanes:
  the first trace's bars, gray and behind, and the second's, colored by the change.
- **Readers return dicts of columns**, like `read_otlp`. Jaeger's columns are OTLP's.
  Chrome's format has no traces or services: a process is the `service`, a thread the
  `thread`, `track` both; times are durations from the first event; flows become a
  `follows` column for `depends=`, and the `flows` table.

## Consequences

- A flame chart's lanes are numbers, not names, and they do not fold (groups do); events go
  on spans' lanes only in a waterfall.
- A merged flame graph's axis is time spent, not time of day; it cannot share a plot with
  layers at times.
- Comparing matches by names: names with ids in them (`GET /stock/E09`) match only the same
  id unless `by=` names other columns.
- Perfetto's protobuf format is not read (it would need a protobuf dependency); Perfetto
  exports JSON.
