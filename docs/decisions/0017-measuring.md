# 0017: Measures are notes; notes are one list, and their ends are edges

- Status: **implemented** for the release after 0.4.0, 28 October 2026.
- Changes: `parts.py` (`Edge`, `start`, `end`, `Measure`; `Marker` gone), `notes.py` (new:
  ends resolved, `_notes`, the `measured` table), `plot.py` (`notes`, `measure`,
  `measured`, the browser's `measure`, `note_end`, `note_remove` and `snap` messages),
  `find.py` (`nearest_edge`, `step_edge`), `scene.py` (`order`, `with_table_rows`),
  `image.py` (dimension lines). In the browser: `measure.ts` (new), `notes.ts`, `input.ts`,
  the Measure tool. Report: "Measuring time between events in anytimeline" (28 October).

## Context

How long from this to that is the most common question asked of a timeline after "what
happened": a gap between two marks, start to start, a bar's own length, a time to a mark.
Gantt tools draw the four links (finish to start, start to start, ...); profilers and
trace viewers measure a selected range or the time between two flags; CAD draws dimension
lines between extension lines. The plot had annotations, connections (end to start only)
and markers, three lists for one idea.

## Decision

- **An end is an edge or a time.** `Edge(row, side, layer)` names a mark's start or end by
  its table row, so a note stays on the mark however the plot is laid out (sorted, folded,
  on the Order scale). An event's start and end are its time. There is no default side:
  `atl.start(row)` and `atl.end(row)` say which.
- **A measure is a note**, beside annotations and connections, in one list `plot.notes`, in
  the order made. Ids in the browser are indices into it, so moving or removing a note made
  in the plot is a message with an index. `Marker` folds into `Annotation`: a point across
  all lanes is drawn as markers were.
- **Python resolves, the browser draws.** `_notes` carries each end's ticks, place in the
  order and lane; the browser lays the lines out (levels per row, labels in the middle or
  beyond the right end), as `image.py` does for pictures, with the same rules.
- **A measure is kept when its second end is placed** (Esc drops it). Ends snap to the
  nearest edge in the lane within 8 px; Shift takes the time. Where the browser holds bins,
  Python finds the edge (`snap`), as it does for search and stepping.
- **A page keeps its own measures until it is closed**, and offers each as a line of Python
  (`table_rows`, each mark's table row, is in every page's spec for that).

## Consequences

- Breaking: `plot.annotations`, `plot.connections`, `plot.markers`, `plot.marker()` and
  `Marker` raise errors that name their replacements.
- On the Order scale a measure counts the instants strictly between its ends; a time is
  placed between the instants around it, an edge at its mark's own place.
- A difference in values (ΔY on values layers) came after 0.5.0: a sample is a mark whose
  start and end are its time, and a measure between two samples of one layer has the change
  in value (`change` in `_notes`, `a_value`, `b_value`, `change` in `measured`), drawn with
  a dot on each sample and placed on the Order scale where the browser draws samples.
