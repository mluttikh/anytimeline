# 0050: A time cursor at the pointer

- Status: **implemented**, 29 November 2026 (branch `cursor`). R10 of the experience report
  (stage 2): "A hairline at the pointer with its time in a small label on the axis.
  Linked plots already draw the other plot's pointer as a dashed line; the plot under the
  pointer has none."
- Changes: `cursor.ts` (new: `makeCursor`, `placeCursor`), `time.ts`
  (`TimeAxis.formatCursor`), `view.ts` (`cursor`, `cursorOn`, `pointerTouch`,
  `setCursor`), `input.ts` (pointer move and leave), `rendering.ts` (each frame),
  `widget.ts`, `standalone.ts`, `widget.css`; `plot.py` (`cursor`), `widget.py`, `page.py`.
  Tests: `core.test.ts`, `interaction.spec.ts`, `tests/test_cursor.py`.

## Decision

- **Elements over the canvas, not drawn in it.** A line and a label, moved with a
  transform. Following the pointer then never draws the marks again, so a plot of millions
  of marks is as quick under a moving pointer as before. (The linked plots' dashed line is
  drawn in the canvas, since it comes with a frame anyway.) The label is measured only when
  its text changes.
- **Where**: the line from the top of the lanes to their bottom, in the muted color at
  55%, under the tooltip and the card. The label is on the row of the tick labels,
  centered on the line and kept within the plot. It covers the tick labels under it, in
  the text color on the background color, as DevTools' and Perfetto's do. It shows while
  the pointer is over the lanes or the axis (the axis is a zoom handle: the time there
  helps), not over lane names, the legend or the overview strip.
- **What it says**: as precise as a pixel of the view tells apart, never more than the
  data's unit: "08:34", "08:34:55", "08:34:55.712", "08:34:55.712 345 678". The date
  only when the view spans more than one day, since the axis' context row says it
  otherwise. At a day or more per pixel, the date; a month, "2026-10"; a year, "2026". In
  the plot's time zone. The zone is left out: the tooltip and the card say it. Numbers,
  durations and the Order scale's places ("#1 183") as the tooltip writes them.
- **When**: updated on every pointer move and every frame, so a pan, a zoom or a glide
  under a still pointer keeps the time right.
- **Not on touch**, where no pointer rests anywhere, and not in pictures or exports. It is
  `aria-hidden`: the tooltip and the card give the time to a screen reader.
- **`Timeline(cursor=True)`**, synced, and in saved pages; `False` turns it off.

## Not in this change

- A label at the dashed line linked plots draw.
- Each lane's state at the cursor (the report's last point): the states tooltip shows it
  already.
- A snapping cursor (to the nearest mark's time): the tooltip and the card give that time
  exactly.
