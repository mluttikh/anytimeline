# 0081: Calendar time, part 4: each day over one 24-hour axis

- Status: **proposed**, 3 December 2026. R13 of the experience report, part 4 of
  [0078](0078-shade-time.md)'s four: "`Timeline(fold="day")` overlays each day on a
  24-hour axis, one group per day. This is the 'temporal folding' strategy, and `group=`
  with `align="start"` is most of the machinery."

## Decision

- **`Timeline(fold="day")`** groups every layer's rows by their local day and makes their
  times durations since that day's midnight. It is `group=` and `align="start"` with two
  changes: the group is the day, and a group's times start at its midnight, not at its
  first time. So days line up by the clock: 09:00 is 09:00 in every group.
- **A group per day**, its header written as the axis writes a day ("Mon Oct 5, 2026"), in
  date order. Each day has the lanes it has rows on, in the plot's lane order, and folds
  like any group.
- **The local clock.** Days and hours are in the plot's time zone. On the day daylight
  saving time ends, 01:30 comes twice and both are at 01:30; a mark keeps the hour its
  clock showed.
- **The axis is a duration axis written as a clock** (`spec.time.fold`): ticks read
  "00:00", "06:00", "24:00", and a tooltip, the cursor and the card write a time of day
  ("13:30:00"). A tooltip also says the mark's day. The axis covers the whole day, 00:00
  to 24:00. Durations (measures, bar lengths) are unchanged: they are durations.
- **A bar runs from its start's day.** A backup from 22:00 to 02:00 is in the day it
  started and ends at 26:00, past the day's end, rather than being cut in two.
- **`describe()`** names the days: "on 2 lanes (a, b), each of 5 days (Mon Oct 5 to Fri
  Oct 9, 2026) over one 24-hour axis".
- **What it does not go with**, raising when asked: a layer's own `group=` (fold= is the
  grouping), `align="start"` (both move times), `skip=` (a folded day has no stretches),
  and `now=` (a duration axis has no now). It needs a plot of datetimes.

## Not done

- **`fold="week"`**: a week over one axis, Monday to Sunday. The machinery is the same;
  its clock needs a weekday ("Tue 13:30"). Later, if asked for.
- **Days and a layer's own groups together** ("Mon Oct 5 · host-a"): two levels of
  groups. Filter to one group first, or fold one plot per group and link them.
- **`shade=` hours on a folded day** (`"nights"` over the 24-hour axis): the axis is a
  duration axis, and hours of the day are of datetimes. Ranges of timedeltas work
  (`shade=[(dt.timedelta(0), dt.timedelta(hours=6))]`).
- **Overlaying the days in one group** (each day a line in the same lanes, as a
  "temporal overlay"): marks of different days would cover each other; groups keep them
  apart and still line up.
