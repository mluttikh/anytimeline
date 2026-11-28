# 0044: Show a range of a color by numbers from the legend

- Status: **implemented**, 28 November 2026 (branch `legend-brush`). R8 of the experience
  report (stage 2), its last part: "A continuous color legend gets a brush: drag over the
  color bar to filter to a range."
- Changes: `styling.py` (each row's number, `color_numbers`), `scene.py` (`ranged`,
  `kept`: one rule for the rows drawn, categories and ranges), `levels.py` (each bin's
  `vlo`/`vhi`), the events and intervals layers (`numbers` per mark), `plot.py`
  (`shown`), `widget.py`, `page.py`, `describe.py`, `image.py`; `hiding.ts` (`lo`/`hi` in
  `Hide`, `hides`), `legend.ts` (`brushable`, `syncLegend`), `view.ts` (`showRange`,
  `setShown`), `widget.ts`, `standalone.ts`, `widget.css`; scenes `colored_numbers` and
  `colored_levels`; `tests/test_shown.py`, `hiding.test.ts`, `interaction.spec.ts`.

## Decision

- **`shown`, a setting beside `hidden`**: a dict from a color column to `(low, high)`.
  `hidden` names what is left out, `shown` what is kept: a range is said by what it keeps.
  One dict per kind keeps each simple to type, check and sync; a column colored by numbers
  has no categories, so the two never apply to the same column.
- **Like hidden categories, in the browser**: each mark carries its number (float32, NaN
  for none), and the browser leaves the others out at once, during the drag, with the same
  flag (`FLAG_HIDDEN`) and the same places that skip hidden marks. Python hears of it once
  the drag settles (300 ms), as for a click in the legend. A change of the reader's on its
  way to Python wins over Python's answer to an earlier one.
- **Marks without a number are hidden** while a range is shown: they are not in it.
- **Bins**: a layer sent as levels keeps each bin's lowest and highest number; a bin is
  left out when none of its numbers is in the range. In a notebook Python bins the rows
  shown again, as for hidden categories. The header counts the marks drawn from each mark's
  number; for a layer sent as levels the browser does not have them, so it counts all
  until Python sends the layer again (in a saved page, it stays the count of all).
- **Merged bars** (many bars sent as levels) keep their longest bar's number, as they keep
  its category.
- **The drag**: a drag of 3 px or more across the bar shows the range under it, updated
  while it moves; a click (no drag) or a double-click shows all, and so does Escape on the
  bar. Numbers are rounded to a thousandth of the bar's span. The bar is a slider for
  assistive technology: its value text names the range, the arrows move the low end and
  Shift with the arrows the high end, 5% of the span at a time. No handles to drag the
  ends: the bar is 120 px, too small for handles to be worth more than a new drag.
- **What the bar shows**: the range framed, the rest faded, and the numbers under the bar
  name the range's ends (in the text's color) instead of the bar's. A third label between
  them did not fit 120 px with large numbers, and a title that grows during a drag would
  move the legend; the ends keep the same room. Pictures draw it the same way.
