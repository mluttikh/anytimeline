# 0029: A line across all lanes is red

- Status: **implemented**, 28 November 2026 (branch `today-line`). Chosen by the user on 28
  November 2026, part of R7 ("finish") of the report "What would make anytimeline the best
  timeline library" (15 November 2026).
- Changes: `notes.ts` (`drawNotes`: lines), `image.py` (the same in `to_svg`), the docstrings
  of `Timeline.annotate` and `Annotation`; `test_image.py`.

## Decision

- **Red by default** for a note at one time across all lanes: a deadline, "now", a Gantt
  chart's `today=`. It is the theme's `over` color (`#e03131` on light, 4.5:1 on white;
  `#ff6b6b` on dark, 6.5:1), already used for a measure past its `limit=`. Gantt and
  scheduling tools draw "today" in red or orange; a red line reads as "a time that matters".
- **Before**, such a line took the selection color. Since 0026 that is the text color, so the
  line read as one more grid line.
- **Notes over a range or in one lane** keep the accent color. `color=` sets any note's color.
- Rejected: an orange of its own (close to the palette's orange, 0026); one more theme
  variable (`over` already means "this time matters").
