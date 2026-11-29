# 0068: A typed range

- Status: **accepted**, 29 November 2026. R14 of the experience report (stage 3), part 4,
  the last, of [0065](0065-zoom-limits.md)'s four: "click the date in the axis' context
  row to type a range ("14:00 to 14:30", "last 2 h", "Oct 12")".

## Decision

- **A click on the axis' date row, or the key `g`** ("go to", free until now), opens a box
  over the date row. A double-click there still zooms to the ticks
  ([0067](0067-axis-double-click.md)): the box opens only once the time for a second
  click (300 ms) has passed. The pointer is a hand over the date row, to say it can be
  clicked.
- **Read in the browser** (`goto.ts`, `parseGoto`), so it works in saved pages and in
  `display="html"` notebooks without Python. It is not twinned: Python has `plot.view`,
  which takes any range as values.
- **What it reads**, by the data's kind:
  - datetimes: `A to B` (also `–`, `—`, `..`, and `-` or `until` with spaces around them);
    times (`14:00`, `14:00:30.25`, `2pm`, `2:30 pm`, and the locale's AM/PM); dates as
    ISO (`2026-10-12`, `2026-10`, `2026`) or with month names (`Oct 12`, `12 October
    2026`), and weekdays are skipped, so the axis' own `Mon Oct 12, 2026` can be typed
    back. Months are a prefix of three letters or more of the English or the locale's
    names. `T+5min` with `Axis(relative_to=)`.
  - durations (`1 min to 2 min 30 s`) and numbers (`100 to 250`) on plots of them.
  - `last <span>` / `first <span>` from the data's end or start (`last 2 h`,
    `last hour`), and `all`.
- **What a point means**: a date alone is the whole day (month, year); as the end of a
  range it is included (`Oct 12 to Oct 14` is three days). A time alone goes there,
  centered, keeping the zoom, since a single minute is seldom what is meant. A time
  without a date takes the other side's date, else the view's middle's day. An end before
  its start goes past midnight when it is a time alone (`23:00 to 01:00`), and else is an
  error.
- **In the plot's time zone** (`localToUtc`), as the axis shows times.
- **Text it cannot read stays in the box**, marked (`aria-invalid`) and with what it can
  read under it, as a status for screen readers. Enter tries again; Escape or a click
  elsewhere closes it. `12` (which month?) and `10/12` (which order?) are refused rather
  than guessed.
- **On the Order scale** a range shows the events in it (`zoomTo`), and the box reads
  times against the time of the event at the view's middle.
- **Back undoes it**; the view glides and keeps to `zoom_min` and `zoom_max`.
- Not read: relative words (`yesterday`, `now`), since notebook data is seldom live;
  months and years as spans (`last month`), since their length varies; `m` for minutes
  (`min`), as in measures and `zoom_min=`.

R14 is done with this.
