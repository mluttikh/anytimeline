# 0080: Calendar time, part 3: stretches of time skipped

- Status: **proposed**, 3 December 2026. R13 of the experience report, part 3 of
  [0078](0078-shade-time.md)'s four: "`Timeline(skip="weekends")`, hours or a table of
  ranges: those stretches are removed from the axis and a break mark shows where, as the
  Order scale already does for long gaps. Plotly, vis-timeline, Highcharts and Mermaid all
  have this. It is harder than it looks (bars that span a break, measures across one)."

## Decision

- **`Timeline(skip=...)` takes what `shade=` takes**: `"weekends"`, `"nights"`, hours of
  every day (`"18:00-08:00"`), `(start, end)` tuples, a table with `start` and `end`
  columns, or a list of them. Days and hours are in the plot's time zone, and weekends and
  hours need a plot of datetimes.
- **A position is time with the skipped stretches taken out.** Python maps every time to
  its position where it makes ticks (`TimeBase.ticks`, `to_ticks`), and back where it
  reads one (`to_value`). The scene, levels, windows, culling, dodging, picking and the
  GPU then work in positions as they did in ticks, and need no change. The axis
  (`TimeAxis.nsOf` and `tickOf`, in Python and the browser) maps back to times, so tick
  labels, tooltips, the cursor, the card, typed ranges, `now=` and `shade=` read times as
  before. The spec sends the breaks: each break's position and how much time it removes
  (`spec.time.skip.breaks`).
- **Only between the data's first and last time.** Before and after the data, the axis is
  plain time. Weekends after the last event are not taken out, so a view zoomed out past
  the data, or following now, shows them.
- **A skipped stretch keeps a millionth of its length** on the axis, at its break. A time
  in it is placed there in order, so every time has a position of its own, and every
  position maps back to its time exactly: a mark's tooltip, a measure from it and its
  duration are right, though it is drawn on the break. Zoomed in to well under a second
  of a weekend, the sliver shows; nothing else does.
- **Marks in a skipped stretch are drawn at its break**, not hidden. A plot does not drop
  data the user did not filter out. A pile of marks on a break line shows that something
  happened there. A bar that crosses a break is drawn across it, shorter by the time
  skipped.
- **Break marks as the Order scale draws its gaps**: a dashed line across the lanes and
  zigzags on the axis line. Unlike the Order scale's gaps, they have **no label** of the
  time skipped: on the Time scale that row holds the dates, which matter more, and the
  tooltip and the cursor say the time on either side.
- **The axis has no ticks inside a skipped stretch.** The tick where shown time resumes
  (Monday 00:00 after a weekend) sits on the break.
- **A day (or month) that starts in a skipped stretch is labeled at its break**, where
  its shown time starts. With nights skipped, every midnight is skipped, and each day is
  labeled at its morning's break. Of the days that start in one stretch, the last is
  labeled: after a weekend, Monday.
- **Spans you zoom and pan by are shown time.** `zoom_min=`, `zoom_max=` and the range
  buttons count the time on the axis, so "1 h" is an hour of the axis, wherever its breaks
  are.
- **Durations read from marks are elapsed time** (stage 2). A measure from Friday 17:00 to
  Monday 09:00 says 2 d 16 h, not 16 h: the question is how long something took. So do a
  bar's duration (its tooltip and its label), a measure's `limit=`, `measure_gaps(min=,
  max=)`, the summary panel's span of events, the brushed range's label, `describe()`'s
  dates, `Axis(relative_to=)` and the Order scale's gaps (found from times, not
  positions). On the Order scale, skipping changes nothing.
- **Linked plots convert through times** (stage 2): each plot's breaks are its own, so a
  view moves from one plot's positions to times and on to the other's.
- **The overview strip cuts across at each break** (stage 2), as it does at the Order
  scale's gaps.

## Stages

1. **The mapping, the axis and the breaks**: `skip=`, positions in Python, the axis' ticks
   and labels in both renderers, break marks in the plot and in pictures, `plot.view` and
   `zoom_to` in times.
2. **Elapsed time and the rest**: measures' durations and limits, the summary panel,
   `describe()`, the Order scale's gaps, linked plots (they convert through times, since
   their breaks differ), and the overview strip's break marks.

## Not done

- **Hiding marks in a skipped stretch**, as Plotly's `rangebreaks` does: a filter on the
  data does that, and says so.
- **Skipping beyond the data**: the breaks are fixed by the data's extent, so live data
  does not shift the marks already drawn.
- **A compressed break**, a few pixels wide instead of none: the dashed line already
  shows where, and a gap of pixels would read as time. (The millionth kept is for exact
  times, not to be seen.)
