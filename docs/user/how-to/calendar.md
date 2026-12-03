# Weekends, nights, days and now

`shade=` tints stretches of time behind the marks: weekends, hours of every day, or ranges
such as maintenance windows. The tint is light, so the marks over it read as before.

```python
import anytimeline as atl

plot = atl.Timeline(shade="weekends", timezone="Europe/Amsterdam").events(df)
```

## Weekends and hours of the day

| `shade=` | What is tinted |
| --- | --- |
| `"weekends"` | Saturdays and Sundays, midnight to midnight |
| `"nights"` | 18:00 to 06:00, every day |
| `"22:00-06:00"` | those hours of every day; an end before the start runs past midnight |
| `"09:00-17:30"` | a working day; `"24:00"` is the end of the day |

`"nights"` is short for `"18:00-06:00"`. Write the hours out when your nights are other
hours. Between the two times, `-`, `–` and `" to "` all work.

Days and hours are in the plot's time zone: `timezone=`, else your data's. On a day when
summer time starts or ends, the tint follows the wall clock, so a night is an hour longer
or shorter.

Give a list to tint several at once. Where they overlap, the tint is no darker:

```python
atl.Timeline(shade=["weekends", "nights"])
```

Weekends and hours need a plot of datetimes. Zoomed out so far that a stripe would be
narrower than 4 px, they are left out: weekends while a day is 2 px or wider, nights while
a day is 8 px or wider.

## Ranges of time

A `(start, end)` tuple tints one range. The times are as
[`annotate`][anytimeline.Timeline.annotate] takes them, so ranges also work on a plot of
durations or numbers:

```python
atl.Timeline(shade=[("2026-10-12 14:00", "2026-10-12 15:30"), "weekends"])
```

A list is a list of stretches, so `["2026-10-12", "2026-10-13"]` is refused. Write a range
as a tuple.

A table with `start` and `end` columns tints one range per row. It can be any table the
layers take, including Polars, pandas, PyArrow, DuckDB, or a lazy table:

```python
maintenance = pl.read_parquet("maintenance.parquet")  # start, end, ...
plot = atl.Timeline(shade=maintenance).intervals(jobs, start="start", end="end", lane="tool")
```

Rename other column names first, for example
`df.rename({"down_from": "start", "down_to": "end"})`. Rows without a start or an end are
left out. Ranges are drawn however far you zoom out, at least 1 px wide.

## Skip weekends, nights or ranges

`skip=` takes the same stretches as `shade=` out of the axis, so the time left is laid end
to end. A dashed line and a break mark on the axis show each place where time was taken
out.

```python
atl.Timeline(skip=["weekends", "18:00-08:00"]).events(log)   # working hours only
atl.Timeline(skip=maintenance)                                  # a table of ranges
```

- Only the time between your data's first and last time is skipped. Before and after it,
  the axis is plain time.
- Marks in a skipped stretch are drawn at its break, not hidden. A bar across a break is
  drawn across it, shorter by the time skipped.
- The axis has no ticks in skipped time. A day that starts in a skipped stretch is labeled
  at its break, where its shown time starts (after a weekend, Monday).
- Tooltips, the cursor, `plot.view` and `zoom_to` speak in times, as without `skip=`.
- Durations are elapsed time: a measure, a bar's duration, the summary panel and
  `measure_gaps(min=)` count the skipped time in. A measure from Friday 17:00 to Monday
  09:00 says 2 d 16 h.
- Zooming, panning, `zoom_min=`, `zoom_max=` and the range buttons count shown time, so
  "1 h" is an hour of the axis.
- Linked plots line up by time, each with its own breaks.
- On the Order scale, skipping changes nothing: the order is the same.

Weekends and hours need a plot of datetimes. Ranges also work on durations and numbers.

## Fold by day

`fold="day"` lays each day over one 24-hour axis: a group of lanes per day, with the day's
header above them. Days compare hour by hour, so a job that runs late on Thursdays shows.

```python
atl.Timeline(fold="day", timezone="Europe/Amsterdam").events(log, lane="service")
```

- Days and hours are in the plot's time zone. On a day when daylight saving time changes,
  the times keep the local clock.
- The axis reads 00:00 to 24:00, and a tooltip says the time of day and the mark's day.
- A bar runs from its start's day: a backup from 22:00 to 02:00 ends at 26:00, past the
  day's end.
- Days fold, like other groups: click a day's header.
- `fold=` groups the rows by day, so layers take no `group=` with it, and it does not go
  with `align="start"` or `skip=`. It needs a plot of datetimes.

## A line at now

`now=True` draws a red line at the current time across the lanes, labeled "now". The
reader's clock moves it: in a notebook and in a saved page alike, it shows the time where
the plot is read.

```python
atl.Timeline(now=True).intervals(plan, start="start", end="end", lane="task")
```

For a fixed day instead, such as the day a report was written, use a note:
`plot.annotate(date, text="today")`, or `gantt(today=...)`. Pictures (`to_svg`,
`save_image`) draw the line at the time they are drawn.

## Follow now

`follow=True` keeps now in sight, for data that grows while you watch. It draws the line
at now too.

```python
plot = atl.Timeline(follow=True, ranges=["15min", "1 h", "all"]).events(log)
```

- The whole timeline reaches now: Home, the first view and the range buttons count up to
  now, so "15min" shows the last 15 minutes.
- While now is in view, the view moves with it, keeping its span and now's place in it.
  To look back, pan now out of view and the view stays put. Home follows again.
- New data keeps the view where it is, instead of going back to the whole timeline.
- `plot.view` and `on_view` get the followed view at most every 5 seconds.

`now=` and `follow=` need a plot of datetimes.

## Change it

`plot.shade`, `plot.skip`, `plot.fold`, `plot.now` and `plot.follow` read and set them,
and `None` takes the tint away:

```python
plot.shade = "nights"
plot.shade = None
plot.fold = "day"
plot.follow = True
```

The plot, saved pages and pictures (`to_svg`, `save_image`) all show it. It is not shown on
the Order scale, where time is not linear. To put a label on a range, use
[`annotate(start, end, text)`][anytimeline.Timeline.annotate] instead.
