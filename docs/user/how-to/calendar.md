# Weekends, nights and other stretches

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

## Change it

`plot.shade` reads and sets it, and `None` takes the tint away:

```python
plot.shade = "nights"
plot.shade = None
```

The plot, saved pages and pictures (`to_svg`, `save_image`) all show it. It is not shown on
the Order scale, where time is not linear. To put a label on a range, use
[`annotate(start, end, text)`][anytimeline.Timeline.annotate] instead.
