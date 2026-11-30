# Arrange the lanes

`lane=` names the column whose values are the lanes. Without it, all events of a layer go in
one lane named after the layer.

## The order of the lanes

By default lanes are sorted by name, with numbers in names compared as numbers (`w9` before
`w10`). A Polars `Enum` or a pandas `Categorical` keeps its declared order. To choose:

```python
Timeline(lane_order=["gateway", "auth", "api"])  # these first, in this order
Timeline(sort="first")  # by the time of each lane's first event
Timeline(sort="last")  # by the time of each lane's last event
Timeline(sort="count")  # the busiest lanes first
```

`lane_order=` and `sort=` work together: the lanes you name come first, the rest follow
sorted.

```python exec="on" source="above" html="true"
import polars as pl
from anytimeline import Timeline
from anytimeline.synthetic import service_log

log = pl.DataFrame(service_log(200))
plot = Timeline(sort="count", height=240, title="Busiest service first")
plot.events(log, time="time", lane="service", color="level")
print(plot._embed_html())
```

## Many lanes

Lanes fill the plot's height. When they do not fit at their smallest (1.5 × the text size,
at least 18 px), they keep that height and the plot scrolls: **Shift + wheel**, the arrow
keys ↑ ↓, or drag up and down.

To give each lane more room, make the plot taller (`Timeline(height=800)`) or show it
[full screen](size.md).

## Pin lanes to the top

With many lanes, comparing two far apart means scrolling back and forth. Pin them instead:
**Pin to the top** in a lane's menu (a right-click on it) moves the lane to the top, and it
stays there while the other lanes scroll under it. Pin the second one too, and they sit
together. A pin shows by each pinned lane's name; a click on it unpins the lane, as does
**Unpin** in its menu.

```python
plot.pinned = ["db", "cache"]
```

- Pinned lanes are in the order they were pinned (the order of the list).
- A name pins every lane of that name; a lane in a folded group shows at the top all the
  same.
- The plot sets `pinned` when a lane is pinned or unpinned in it; pictures, saved pages and
  `code()` keep them at the top too.

## Filter lanes by name

In the find box (<kbd>/</kbd>), `lane:` and a part of names shows only the lanes whose
names hold it (ignoring case), as you type: `lane:db` leaves the lanes with "db" in their
names. The box says how many match ("3 of 40 lanes").

- In [groups](groups.md), a match shows with its group, opened, and a group's name shows
  the lanes in it.
- <kbd>Esc</kbd> (or closing the box) shows every lane again, folded as before.
- <kbd>Enter</kbd> keeps it: the other lanes are [hidden](#hide-lanes) (`hidden_lanes`), and
  the header's "hidden" shows them again.

## Hide lanes

A right-click on a lane (its name or its row; a long press on a touch screen) opens its
menu (with [Pin to the top](#pin-lanes-to-the-top)): **Hide** takes the lane out of the plot, and the others close up. The header then
says how many are hidden ("2 hidden"); a click there shows them again, as does the menu of
any lane. Among [the marks by keyboard](explore.md), <kbd>Shift</kbd> <kbd>F10</kbd> opens
the menu of the lane in focus.

From Python, `hidden_lanes` names them:

```python
plot.hidden_lanes = ["cache", "db"]
```

- A name hides every lane of that name (names repeat over [groups](groups.md)); a group's
  lane hides the lanes in it.
- The plot sets `hidden_lanes` when a lane is hidden or shown in it; pictures
  ([`to_svg`](images.md#save-an-image-from-python)), saved pages and
  [`code()`](share.md#as-code) leave them out too.
- Finding a lane or a mark in a hidden lane (<kbd>/</kbd>) shows that lane again.
- Hidden lanes are not selected by a box drawn across where they were;
  [`selected()`](explore.md) still has marks of a hidden lane selected before.

## Lane height, the names' column, long names

`lanes=` takes a [`Lanes`][anytimeline.Lanes]: every lane's height, the width of the
names' column, and whether long names wrap.

```python exec="on" source="above" html="true"
import polars as pl
from anytimeline import Lanes, Timeline
from anytimeline.synthetic import service_log

log = pl.DataFrame(service_log(200)).with_columns(
    pl.col("service").replace({"api": "public API behind the gateway", "db": "orders database"})
)
plot = Timeline(lanes=Lanes(height=36, width=130, wrap=True), title="Lanes of 36 px")
plot.events(log, time="time", lane="service", color="level")
print(plot._embed_html())
```

- `height=` gives every lane that many pixels, whatever the plot's height. A plot of its
  own height fits its lanes (up to 560 px of them); with `Timeline(height=...)` more lanes
  scroll. Pictures show every lane.
- `width=` makes the names' column that wide; a longer name ends in "…".
- `wrap=True` breaks a long name at spaces onto as many lines as its lane has room for.

Change them on a plot that is showing: `plot.lanes = plot.lanes.replace(height=24)`.

## Lanes of their own heights

`heights=` gives some lanes more room (or less) than the others: a weight by lane, 1 for
the lanes not named. A lane of values, or one where many events fall at once, often
deserves more than a lane of a few events:

```python exec="on" source="above" html="true"
import polars as pl
from anytimeline import Lanes, Timeline
from anytimeline.synthetic import service_log

log = pl.DataFrame(service_log(600))
plot = Timeline(lanes=Lanes(heights={"api": 3, "cache": 0.5}), title="api, three times as high")
plot.events(log, time="time", lane="service", color="level")
print(plot._embed_html())
```

- The plot's height is shared out by the weights: here api has three shares, cache half
  of one, every other lane one.
- With `height=`, a lane is its weight × that many pixels: `Lanes(height=20,
  heights={"api": 3})` makes api 60 px high.
- A name is a lane's value, as the `lane=` column has it. Every lane of that name takes
  the weight, in each group (`groups=`). A name no lane has is left out: a later layer may
  bring it.
- What is in a lane follows its height: overlapping marks spread over its room, and bars,
  values, stems and measures use it, in the plot, saved pages and pictures alike.

## Names from other columns

`label=` writes each lane's name from its columns, with the first row on the lane:

```python exec="on" source="above" html="true"
import polars as pl
from anytimeline import Lanes, Timeline
from anytimeline.synthetic import service_log

regions = {"gateway": "eu-west-1", "auth": "eu-west-1", "api": "us-east-1",
           "cache": "us-east-1", "db": "eu-central-1"}
log = pl.DataFrame(service_log(200)).with_columns(
    region=pl.col("service").replace(regions)
)
plot = Timeline(lanes=Lanes(label="{service}\n{region}", height=36), title="Service and region")
plot.events(log, time="time", lane="service", color="level")
print(plot._embed_html())
```

The template is Python's: `{hosts:,}` writes 1,200, `{start:%b %-d}` a date. `\n` starts a
second line, drawn when the lane has room for it (`height=`). Tooltips, find and the
lane menu write the name on one line. The lanes are still the `lane=` column's values,
so `lane_order=` takes those.
