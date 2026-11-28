# 0032: Measures on data with an order only

- Status: **implemented**, 28 November 2026 (branch `order-measures`). An issue the user
  found in the event-charts notebook: the Measure tool did nothing on the "Order only" plot.
- Changes: `plot.py` (`_measure_from`, `_end_from`, `_annotate_from`), `widget.py`
  (`NOTE_MESSAGES`, the `notice` message), `measure.ts` (`orderOnly`, `nearestMark`,
  `endAt`), `input.ts` (the key `a`), `widget.ts` (shows a notice); tests in `test_notes.py`,
  `interaction.spec.ts` (with `__model.message` in the harness).

## Decision

- **The cause**: `_measure_from` returned at once when the plot had no time base, which data
  with an order only never has. A measure between two marks needs none: made in Python it
  works and counts the events between, and a saved page kept it. So the plot's measure is
  kept now when both ends are marks.
- **The Measure tool stays** on such data: "2 events" between steps is a useful answer.
- **Each end is a mark there**: the nearest mark in sight in the lane under the pointer, else
  in any lane in sight; Shift (a free time) gives a mark too, as there are no times. Python
  refuses a note at a time on such data ("notes at a time need layers with times").
- **The key `a` says why not** instead of starting an annotation Python cannot place.
  Rejected for now: annotations on marks from the plot (Python can do it with an `Edge`).
- **No silent drops**: a note message Python refuses (a `ValueError`, `TypeError` or
  `KeyError`, such as a lane or mark that is gone) is answered with `{"type": "notice"}`,
  which the plot shows for 4 s. Before, some were dropped without a word and others raised in
  the kernel's log, where nobody looks; an end at no mark hit an `assert`.
