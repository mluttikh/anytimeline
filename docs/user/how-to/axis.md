# The time axis: labels, relative time and grid

`axis=` takes an [`Axis`][anytimeline.Axis]: how the ticks are labeled, a time to count
from, the day weeks start on, which ticks draw a line across the lanes, where the axis
is, and the language of its month and day names. The plot,
saved pages and pictures draw it alike.

## Times from a start: T+5 min

For an incident review or an experiment log, write times as durations from a moment that
matters:

```python exec="on" source="above" html="true"
import polars as pl
from anytimeline import Axis, Timeline
from anytimeline.synthetic import service_log

log = pl.DataFrame(service_log(150))
plot = Timeline(axis=Axis(relative_to="start"), height=260, title="From the first request")
plot.events(log, time="time", lane="service", color="level")
print(plot._embed_html())
```

`relative_to` is a time of the data's kind (a datetime, ISO text such as
`"2026-10-12 08:05"`, or for durations a duration), or `"start"` for the data's first time.
The axis pins that moment at its left ("T0 = …"), and the time cursor writes times
relative to it too. Tooltips, cards and measures keep the times themselves. Numbers and
the Order scale have no time to count from: their axis stays as it is.

## Your own tick labels

`format` writes the tick labels of a datetime axis as `strftime` does:

```python
Timeline(axis=Axis(format="%-H:%M"))                      # 8:05 rather than 08:05
Timeline(axis=Axis(format={"day": "%a %-d", "hour": "%-I %p"}))
```

One format applies to every tick, whatever the zoom: `"%-H:%M"` at a zoom of months
writes "0:00" at each one. A dict gives a format to the ticks of one unit (`"year"`,
`"month"`, `"week"`, `"day"`, `"hour"`, `"minute"`, `"second"`), and the others keep
theirs; that is usually what you want. Ticks under a second keep their decimals.

| Code | Means | Code | Means |
| --- | --- | --- | --- |
| `%Y` `%y` | 2026, 26 | `%H` `%-H` | 08, 8 |
| `%m` `%-m` | 03, 3 | `%I` `%-I` `%p` | 08, 8, AM |
| `%b` `%B` | Mar, March | `%M` `%S` | minutes, seconds |
| `%d` `%-d` | 05, 5 | `%f` | microseconds (000123) |
| `%a` `%A` | Thu, Thursday | `%j` | day of the year (064) |

`%%` is a percent sign. Names are in English.

## Below the lanes, or on both sides

```python exec="on" source="above" html="true"
import polars as pl
from anytimeline import Axis, Timeline
from anytimeline.synthetic import service_log

log = pl.DataFrame(service_log(150))
plot = Timeline(axis=Axis(position="both"), height=320, title="An axis above and below")
plot.events(log, time="time", lane="service", color="level")
print(plot._embed_html())
```

`position="bottom"` puts the axis under the lanes; `"both"` draws it above and below, so a
tall plot keeps a time scale in reach. Below the lanes the axis reads upward: the tick
labels next to the lanes, the dates under them. Dragging along either axis zooms to the
dragged time, and the time cursor writes its time on the first one. Measures in a band
below the lanes (`level="footer"`) sit between the lanes and the axis.

## Month and day names in another language

```python exec="on" source="above" html="true"
import polars as pl
from anytimeline import Axis, Timeline
from anytimeline.synthetic import service_log

log = pl.DataFrame(service_log(150))
plot = Timeline(axis=Axis(locale="nl-NL"), height=260, title="In het Nederlands")
plot.events(log, time="time", lane="service", color="level")
print(plot._embed_html())
```

`locale=` names a language, and optionally a region: `"de"`, `"fr-CA"`, `"ja"`. Month and
day names are that language's, and so is the order of a date's parts: "ma 12 okt 2026"
for "Mon Oct 12, 2026", "2026年10月12日(月)" in Japanese. A `format` writes its `%b`,
`%A` and `%p` in that language too; `%OB` is a month's name standing alone, which differs
from `%B` in languages such as Russian ("октябрь 2026", not "октября 2026").

The names come from [Babel](https://babel.pocoo.org), resolved in Python, so the notebook,
a saved page and a picture write the same labels on any machine:

```bash
pip install 'anytimeline[locale]'
```

Times stay 24-hour, as in the default axis. For 12-hour ticks give a format:
`Axis(locale="en-US", format={"hour": "%-I %p"})`.

## Weeks and grid lines

```python
Timeline(axis=Axis(week_start="sunday"))   # weekly ticks on Sundays (default: Monday)
Timeline(axis=Axis(grid="major"))           # lines only at midnights, the 1st, January
Timeline(axis=Axis(grid=False))             # no lines across the lanes
```

`grid="major"` keeps a line at the larger unit's starts: at midnight when the ticks are
hours, on the 1st when they are days. An axis without larger units (numbers, durations,
years) keeps a line at every tick. To keep the lines but in another color, or to hide them
for every plot of a theme, see [themes](themes.md).

Change the axis of a plot that is showing and it is relabeled in place, at the same zoom:

```python
plot.axis = plot.axis.replace(relative_to="2026-10-12 08:05")
```
