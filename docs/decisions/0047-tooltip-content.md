# 0047: What a tooltip says, and when

- Status: **implemented**, 28 November 2026 (branch `tooltip-template`). R5 of the
  experience report (stage 2), its first part: a template, default content, number
  formatting and a short wait. The card a click leaves (with every column and `href=`) is
  the second part.
- Changes: `tooltips.py` (new: `split`, `fields`, `cell`, `fill`, `rows`), `plot.py`
  (`_add` keeps the template, `_tooltip`), the records' `tooltip_template`, `page.py`
  (`tooltip_tables` with `numbers` and templates; `text` removed); `picking.ts` (`TipRow`,
  `tipRow`, `encoded`, the title, `TIP_WAIT_MS`), `time.ts` (`formatNear`), `view.ts`
  (`tipTimer`, `tipGone`), `standalone.ts`, `widget.css`; scene `saved_template.html`;
  tests in `tests/test_tooltips.py`, `saved.spec.ts`, `interaction.spec.ts`.

## Decision

- **A template is a string with `{`**: `tooltip="{request} · {bytes:,} B\n{user}"`. One
  column name and a list of names work as before. Its fields are its columns (read from a
  lazy table like any other). Python fills it in: a field with a format is Python's
  (`{bytes:,}`, `{time:%H:%M}`), one without is written as the tooltip writes a column; a
  value the format does not take (a missing one) too, so one row does not break a tooltip.
  Pages fill it in for every mark when saved. It shows under the plot's own rows, as
  columns do, so what the browser has at once does not move when Python's text arrives.
- **The first line is the mark's text, else its lane** (bold; the lane then has no row of
  its own). Observable Plot's tip and Perfetto's details lead with the name the same way.
- **The time is as precise as the view tells apart**: the seconds' decimals in steps of
  three, enough for one pixel of the view, never more than the data has: whole seconds over
  an hour, milliseconds over a few seconds. Two events a millisecond apart are one pixel
  apart there; the card (next part) and measures keep every digit (`formatFull`). On the
  Order scale times are written in full.
- **A bar's duration in the units measures use** (three digits, "273 ms"), not two.
- **What the color stands for, with a chip**: the category (or the number) of the mark,
  from the legend and the mark's color, so it is there before Python answers; an event's
  symbol's category when only one category has that symbol. When Python also sends that
  column, its exact text goes beside the chip and the row is not repeated. The place in
  the order shows only on the Order scale (and for events without times).
- **Numbers**: grouped by thin spaces as the axis writes them ("1 234 567") and set right in
  a column of their own, as wide as the widest number, so their digits line up and a lone
  number is not pushed to the far edge by a long time beside it. Floats to six digits;
  durations as measures write them; NaN and missing as "–". In pages each column says
  whether it is numbers.
- **The first tooltip waits 200 ms**, then the next mark's follows at once (also within
  400 ms of the last one going). vis-timeline waits 500 ms; in a plot that is read by
  hovering from mark to mark that felt slow, and the wait is only for the first.
- **Not in this change**: the card that stays (every column, selectable text, `href=`),
  and the small histogram of where a bar's duration falls among the layer's.
