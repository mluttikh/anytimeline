# 0015: The selection summary, search and stepping are answered in Python

- Status: **implemented** in 0.7 (unreleased with 0.4 to 0.6), 27 October 2026.
- Changes: `summary.py`, `find.py`, `plot.py` (`summary`, `_summary`, `_find`, `_step`,
  `annotate`, `connect`, `_notes`, `undo_selection`, `redo_selection`), `widget.py`
  (`find`, `step`, `annotate`, `connect`, `undo`, `redo`); in the browser `summary.ts`,
  `find.ts`, `notes.ts`, and the keys in `input.ts`.

## Context

A box selection already ends in Python as table rows. What people asked of it next: how many,
how long, by category (as Perfetto's area selection shows); where a text occurs
(Perfetto's omnibox, Chrome's performance panel); and notes for the next reader (Grafana's
annotations, Perfetto's notes and flows). Layers sent as levels hold only some marks in the
browser, so the browser alone cannot count or search them.

## Decision

- **Python counts and formats**: on every change of the selection it sends `_summary`, the
  panel's numbers as text (by color category and by lane, at most 8 rows each), and
  `summary()` gives the full cross table, of the type plotted. The browser only lays it out.
- **Python searches and steps** on request (`find`, `step` messages), over every mark,
  sorted on the scale shown with ties by layer and index. A page has no Python: it searches
  the marks it holds, with the same rules (`findHeld`, `stepHeld`).
- **Annotations are Python's**: `plot.annotations` and `plot.connections` (frozen
  dataclasses, like markers); made in the plot (`a`, `c`), they come to Python as messages
  and go back as `_notes` (ticks and lane indices), drawn by the browser and by `image.py`.
  `_notes` is its own setting so a note does not lay the plot out again.
- **Undo of the selection is Python's**: the selection is Python's, so are its last 50
  values; Ctrl/Cmd+Z asks for one back.
- **Touch waits for a tap** (cooperative gestures, as in web maps): CSS lets the page scroll
  until the plot has focus, and only a tap (not a scroll) gives it focus.

## Consequences

- The summary, search and stepping are exact for any size, at the cost of a round trip
  (search waits 150 ms after typing).
- Pages show the summary and notes made before saving; they cannot make new ones.
- Search matches text and lane names only, not tooltip columns.
