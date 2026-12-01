# Zoom from Python

`zoom_to(start, end)` shows a time range. The times are of your data's kind: datetimes (or
ISO text), durations, or numbers.

```python
plot.zoom_to("2026-10-12T08:30", "2026-10-12T08:35")
plot.zoom_to(np.datetime64("2026-10-12T08:30"), np.datetime64("2026-10-12T08:31"))
```

On the Order scale the plot shows the events in that time range.

A `zoom_to` before the plot is shown applies when it is shown. **Previous view** in the toolbar's
⋯ menu (or Backspace) returns to the view before.

## What the plot shows

[`plot.view`][anytimeline.Timeline.view] is what the plot shows: a
[`View`][anytimeline.View] of the time range in sight (`start`, `end`, as your data's kind:
NumPy datetime64, timedelta64, or numbers) and the names of the lanes in sight (`lanes`, top
to bottom). It is updated a quarter of a second after the view stops moving; before the
plot is shown, it is what was set (`View()`: everything).

```python
view = plot.view
df.filter(pl.col("time").is_between(view.start, view.end))
```

Set it to show a time range and bring a lane to the top, unfolding the lanes it is under.
Another plot's view works too, and `None` shows the whole timeline from the top:

```python
from anytimeline import View

plot.view = View("2026-10-12T08:30", "2026-10-12T08:35", lanes=["db"])
other.view = plot.view
plot.view = None
```

`zoom_to` sets the time range only and keeps the lanes in sight as they are.

[`on_view`][anytimeline.Timeline.on_view] calls a function of yours with the new `View`
each time the view changes and settles, to filter a table or set another widget to what is
in sight:

```python
plot.on_view(lambda view: table.filter(view.start, view.end))
```

To keep two plots in step, [`link`][anytimeline.Timeline.link] them instead: the browser
moves them together, without a round trip through Python.

## The overview strip

Once you zoom in, a strip comes under the lanes. It shows how many marks there are over
the whole time range, and a window that is the part in view. Drag the window to move
through time, drag one of its edges to zoom in or out, and drag elsewhere on the strip to
show that range. A click goes there, keeping the zoom; a double-click shows everything,
and the strip goes until you zoom in again. Zoomed in far, the window keeps a size you can
grab: its middle moves it, the grips beside it move its edges, and an edge then zooms
gradually (16 px of drag zooms about 2.7 times) instead of by the whole view per pixel.
The mouse wheel over the strip zooms around the view's middle. Selected marks show as
ticks along its top, so a selection out of view is not lost. On the Order scale every
place holds one event, so the strip is an even band with a notch at each long gap in time.

`overview=` chooses when it shows: `"auto"` (once zoomed in, and in full screen), `True`
(always) or `False` (never).

```python
plot = Timeline(overview=True)
plot.overview = False
```

A plot without a set height grows by the strip; with `height=`, the lanes give it room.

## Type a range

Click the date on the time axis (its row of dates), or press ++g++, and type where to
go. Enter shows it, and **Back** (Backspace) goes back:

| Typed | Shows |
| --- | --- |
| `14:00 to 14:30` (also `14:00 – 14:30`, `2pm - 2:30 pm`) | that half hour, on the day in view; `23:00 to 01:00` goes past midnight |
| `last 2 h`, `first 30 min`, `last day` | the end or the start of the data |
| `Oct 12`, `12 October 2026`, `Mon Oct 12, 2026`, `2026-10-12` | that whole day; `Oct 12 to Oct 14` is three days |
| `2026-10`, `Oct 2026`, `2026` | that month, that year |
| `2026-10-12T09:00 to 10:30` | a date and time, then a time on that date |
| `14:30` | that time, in the middle of the view as zoomed as it is |
| `T+5min to T+10min` | with `Axis(relative_to=...)`: times from it |
| `all` | the whole timeline |

Dates and times are in the plot's time zone. A date can use the month names of the axis'
locale too. On a plot of durations type durations (`1 min to 2 min 30 s`, `last 30s`), and
on a plot of numbers type numbers (`100 to 250`, `last 50`). On the Order scale a range
shows the events in it. Text the box cannot read stays in it, with what it can read under
it. It works in saved pages too, without Python.

## Buttons for ranges

`ranges=` puts buttons for spans of time at the left of the toolbar, as in dashboards:

```python exec="on" source="above" session="zoom-ranges" html="true"
from anytimeline import Timeline
from anytimeline.synthetic import service_log

plot = Timeline(title="Service log", ranges=["5min", "15min", "1 h", "all"], height=300)
plot.events(service_log(), lane="service", color="level")
print(plot._embed_html())
```

- A button shows its span **ending where the view ends**, kept within the data. From the
  whole timeline, `"15min"` shows the data's last 15 minutes. Further in, it keeps the
  time at the right of the view and changes how much shows before it. **Back**
  (Backspace) goes to the view before it.
- `"all"` is the whole timeline, as **Home** is. The button whose span the view shows is
  pressed.
- A span is a duration, as measures and `zoom_min=` take it (`"200ms"`, `"15min"`,
  `"1.5 h"`, `"7d"`, a `timedelta`), or a number on a plot of numbers. The button reads
  as written; give labels with a dict: `ranges={"Shift": "8 h", "Week": "7d", "All": "all"}`.
- The buttons show with `toolbar=False` too, since you asked for them. On the Order scale
  the spans are grayed: a span is of time.

## How far the view zooms

`zoom_min=` and `zoom_max=` limit the time range the view shows. Zooming in stops at
`zoom_min`, and zooming out stops at `zoom_max`. Use them for a year of daily data that
should not be read at the second, or a long recording that is only legible an hour at a
time:

```python
plot = Timeline(zoom_min="1min", zoom_max="6 h")
plot.zoom_max = None  # zoom out as far as you like again
```

- A limit is a duration, as measures take it (`"200ms"`, `"15min"`, `"1.5 h"`, `"7d"`, a
  `timedelta` or `np.timedelta64`), or a number on a plot of numbers.
- When the range asked for is outside them (Home, a view set from Python, a range dragged
  on the overview strip), the view keeps its middle and grows or shrinks to the limit. With
  `zoom_max` shorter than the data, Home shows the middle of the data, `zoom_max` long.
- The limits hold on the Time scale. The Order scale has none: its places are events, not
  time.
- Pictures (`to_svg()`, `save_image()`) keep to them too.

## The scale

`plot.xscale = "order"` switches to the Order scale, `"time"` back; the toolbar's
Time and Order buttons change it too, and Python sees the change.
