# 0078: Calendar time, part 1: shaded stretches of time

- Status: **proposed**, 2 December 2026. R13 of the experience report (stage 5, "Calendar
  and fields"): "`Timeline(shade="weekends")`, or nights, or a table of ranges: a background
  tint, cheap and never misleading. Start here."

## R13 in four parts

1. **`shade=`** (this record): a tint behind the marks for weekends, hours of the day, or
   ranges of time.
2. **`now=True` and `follow=True`**: a line at the current time that moves, and a view that
   keeps it in sight. `gantt(today=...)` stays as the fixed form.
3. **`skip=`**: the same stretches as `shade=` takes, removed from the axis, with a break
   mark. It is the hard part, because bars and measures can cross a break, so it comes
   after shading and reuses what shading reads.
4. **`fold="day"`**: each day over one 24-hour axis, one group per day.

## Decision

- **`Timeline(shade=...)`** takes one stretch or a list of them:
  - `"weekends"`: Saturdays and Sundays, midnight to midnight.
  - `"nights"`: 18:00 to 06:00. It is short for `"18:00-06:00"`, and the hours are a guess
    no single field agrees on, so the docs show the explicit form next to it.
  - `"HH:MM-HH:MM"`: those hours of every day. When the end comes before the start, the
    stretch runs past midnight. `"24:00"` is the end of the day. `"-"`, `"–"` and `" to "`
    all work between the two times.
  - `(start, end)`: one range, with times as `annotate()` takes them. A tuple is a range and
    a list is a list of stretches, so `["2026-10-12", "2026-10-13"]` is refused and the
    message says to use a tuple.
  - **A table with `start` and `end` columns** (any table the layers take, lazy ones read
    once): one range per row, such as maintenance windows or outages. A table whose columns
    have other names is renamed by its own library first, and the message says so.
- **Days and hours are local to the plot's time zone** (`timezone=`, else the data's), as
  the axis' days are. A day across a DST change is 23 or 25 hours long, and its shading
  follows the wall clock. Weekends and hours need a plot of datetimes. On durations or
  numbers they raise, and ranges work there too.
- **One tint**: the theme's `muted` color at 10% opacity, drawn once over the union of all
  stretches, so a Saturday night is no darker than a Saturday. It goes behind the grid
  lines, values and marks, over the lane bands, and across the plot only (not the lane
  names). It reads on every built-in theme, including print (`#3d3d3d` at 10% is a light
  gray) and both high-contrast themes. A new theme token was considered and left out for
  now (as in [0029](0029-red-line-across-lanes.md)): `Theme(shade=)` can come when someone
  needs another color.
- **Repeating stretches are drawn only while they are at least 4 px wide**: weekends while
  a day is 2 px or wider, `"nights"` while a day is 8 px or wider. Further out, the stripes
  would be noise (and thousands of rectangles). Ranges from pairs and tables are always
  drawn, at least 1 px wide.
- **The browser works out the repeating stretches** for the view, from the rule Python
  sends (`spec.time.shade`: weekends, hours in minutes of the day, ranges in ticks merged
  and sorted). Python works out the same for pictures (SVG, PNG), with the same rules and
  the same 4 px limit, so a picture shows what the plot shows.
- **Not on the Order scale**: there time is not linear, so a weekend has no width. The tint
  comes back when the Time scale does.

## Not done (yet)

- **A label or color per range** (a table's `label` column in the tooltip, a tint per
  kind): `annotate(start, end, text)` already draws a labeled range across the lanes, and
  one tint keeps the background quiet.
- **Shading in the overview strip**: the strip is 32 px high and drawn from bins. Weekends
  there would be stripes 1 px wide for most data.
- **Other days off** (`"fridays"`, holidays by country): a table of ranges covers holidays
  without a calendar dependency.
