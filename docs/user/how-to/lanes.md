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
