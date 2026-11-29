# Colors, symbols, sizes and patterns

## Colors

`color=` takes a column, or one color:

```python
plot.events(df, color="level")  # a color per category
plot.events(df, color="latency", colormap="magma")  # numbers through a colormap
plot.events(df, color="#d62728")  # one color
```

- **Categories** get anytimeline's palette, in the order of the values (sorted, or a
  Polars `Enum`'s / pandas `Categorical`'s order). See [The default palette](#the-default-palette).
  Choose other colors with `palette=`: a palette's name, a list of colors, or a dict of
  value → color.
- **Numbers** go through a colormap: `"viridis"` (default), `"magma"`, `"Blues"`, `"Reds"`,
  `"RdBu"`, any matplotlib name when matplotlib is installed, or a list of colors from low to
  high. `clim=(low, high)` fixes the limits; `clim="robust"` leaves out the extreme 0.5% at
  each end.
- `opacity=` (0 to 1) makes events see-through.
- Rows without a value are drawn gray, with "missing" in the legend.

```python exec="on" source="above" session="encodings" html="true"
import numpy as np
from anytimeline import Timeline

rng = np.random.default_rng(1)
n = 400
t = np.sort(rng.integers(0, 3_600, n)).astype("timedelta64[s]")
data = {
    "time": t,
    "job": rng.choice(["build", "test", "deploy"], n),
    "minutes": rng.gamma(2.0, 4.0, n),
}
plot = Timeline(height=200, title="Jobs colored by how long they took")
plot.events(data, lane="job", color="minutes", colormap="magma", clim="robust")
print(plot._embed_html())
```

## The default palette

Eight hues, in this order: blue, orange, aqua, yellow, magenta, green, violet and red. Each
has two steps, one for a light background and one for a dark background:

| | blue | orange | aqua | yellow | magenta | green | violet | red |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| light | `#2a78d6` | `#eb6834` | `#1baf7a` | `#eda100` | `#e87ba4` | `#008300` | `#6250d6` | `#e34948` |
| dark | `#3987e5` | `#d95926` | `#199e70` | `#c98500` | `#d55181` | `#0ca30c` | `#9085e9` | `#e66767` |

The order keeps neighbors apart for colorblind readers: under simulated protanopia and
deuteranopia, each color is at least 8 ΔE (OKLab) from the next. The tests measure this,
so the palette cannot get worse by accident. The plot picks the step itself. It follows the
notebook's theme (JupyterLab, VS Code, marimo, or the system's dark mode), and
`to_svg(theme="dark")` draws dark steps too. A color you give in `palette=` that is one of
these light steps also gets its dark step.

- **More than eight categories**: colors do not repeat, since two categories in one color
  would read as one. The seven most frequent keep their colors, in their order. The rest are
  drawn gray (`#4b525a`, `#6b737c` on dark), and the legend still lists each of them. For more categories, put
  them in lanes, or use `symbol=` as a second cue.
- **Not every pair is far apart**: on an event chart any two colors can meet, and no
  palette of eight separates all of them for every reader. A symbol per category
  (`symbol=` on the same column) helps, and so do labels and tooltips.
- **Other palettes by name**: `palette="tab10"` (matplotlib's, the default before 0.7),
  `"okabe-ito"` (Okabe and Ito's seven for colorblind readers) and `"petroff10"`
  (Petroff's, matplotlib's `petroff10`). These have one step, and repeat after their last
  color.

## Status colors

`palette="status"` colors states by what they mean, not by their order:

| kind | color | words |
| --- | --- | --- |
| good | green `#008300` | up, ok, healthy, done, complete, success, passed, resolved, online |
| in progress | blue `#2a78d6` | active, running, in progress, started, building, deploying |
| warning | yellow `#eda100` | degraded, warning, slow, flaky, at risk, partial, unstable |
| bad | red `#e34948` | down, error, failed, failure, late, overdue, crit, critical, outage, blocked |
| says nothing | gray `#a0a0a0` | unknown, idle, pending, queued, planned, skipped, cancelled, paused, maintenance |

Words are compared in lowercase, with `_` and `-` read as spaces (`IN_PROGRESS` is "in
progress"); the full lists are in `anytimeline.styling.STATUS`. The legend lists the
states best first, unless the column declares its own order (a Polars `Enum`, a pandas
`Categorical`). Values that are no known state get the default palette's other colors.

Green and red are the pair colorblind readers tell apart least, so **bars in a bad state
are also hatched** (`intervals()`, `spans()`, `states()`, `gantt()`): the plot never rests
on red against green. A `pattern=` of the layer's own replaces that.

```python exec="on" source="above" session="encodings" html="true"
checks = {
    "time": np.array([0, 9, 14, 31, 40, 0, 22, 27, 50], dtype="timedelta64[m]"),
    "service": ["api"] * 5 + ["db"] * 4,
    "state": ["up", "degraded", "down", "degraded", "up", "up", "maintenance", "up", "down"],
}
plot = Timeline(height=160, title="Health: down is red and hatched")
plot.states(checks, lane="service", palette="status", end=np.timedelta64(60, "m"))
print(plot._embed_html())
```

The colors are the default palette's green, blue, yellow and red, so they get its dark
steps on a dark background. `Theme(palette="status")` gives them to every layer.

To get the earlier look back for every plot:

```python
import anytimeline

anytimeline.set_defaults(**{m: {"palette": "tab10"} for m in ("events", "intervals", "states", "values")})
```

## Hide categories

Click a color's entry in the legend to hide its marks, and click again to show them.
Double-click (or Alt-click) an entry to show only that category; do it again to show them
all. With the keyboard, Tab to an entry and press Space, or Alt+Enter for "only this".
Point at an entry (or Tab to it) and the marks of the other categories fade, with their
text, lines and story boxes, so that one category's marks stand out without hiding any.

The plot keeps what is hidden in `plot.hidden`, a dict from the color column to its hidden
categories, as the legend names them. Set it from Python to the same effect:

```python
plot.hidden = {"level": ["info", "missing"]}   # "missing": rows without a value
plot.hidden = {}                               # show everything again
```

The browser hides them at once, without asking Python, so it works the same in a saved
HTML page (`save_html`, `to_html`), which opens with what was hidden when it was saved.
Every layer colored by that column hides them, trees of bars (traces, flame charts)
included. The time axis, the lanes and the order stay as they are, so nothing jumps: on
the Order scale, hidden marks leave their places empty. The header counts the marks drawn,
and `plot.describe()` says what is hidden. Searching, box selection and snapping a measure
pass over hidden marks; a hidden row stays in the selection but is not drawn, and a note on
it is not drawn while it is hidden. Pictures (`to_svg`, `save_image`) leave hidden
categories out too, and their legend shows them muted and struck through.

A layer large enough to be [sent as levels](large.md) is binned again from the rows
shown when a notebook is behind it. In a saved page, zoomed out, a bin is left out when
every category in it is hidden; one that mixes hidden and shown categories is still drawn
whole.

## Show a range of numbers

When a color is a column of numbers, its legend is a color bar. Drag across the bar to show
only the marks whose number is in that range: the others are hidden while you drag, the bar
frames the range and fades the rest, and the numbers under it name the range's ends. Click
or double-click the bar, or press Escape on it, to show them all again. With the keyboard,
Tab to the bar: the arrows move the low end and Shift with the arrows moves the high end, 5%
of the bar at a time.

The plot keeps the range in `plot.shown`, a dict from the color column to `(low, high)`.
Set it from Python to the same effect:

```python
plot.shown = {"latency": (100, 500)}   # only latencies from 100 to 500
plot.shown = {}                        # all of them again
```

It works as [hiding categories](#hide-categories) does: the browser does it at once, in
saved pages too, for every layer colored by that column. Marks without a number are hidden
while a range is shown. The axis and the lanes stay; the header counts the marks drawn;
`plot.describe()` names the range; find, box selection and snapping pass over the marks
outside it; and pictures leave them out, with the range framed on their color bar. A layer
[sent as levels](large.md) is binned again from the rows shown when a notebook is behind
it; in a saved page, zoomed out, a bin is left out when none of its numbers is in the
range.

## Place the legend

The legend goes right of the plot when that leaves the plot at least 360 px wide, and in a
band above it otherwise, so on a narrow plot it never covers marks. Choose its place with
`legend=`: `"right"`, `"top"` or `"bottom"` (a band under the plot), or `False` for none.
A band does not take the plot's height: the plot grows by it, as it does for a caption
(within `height=`, the lanes give it the room). The key `l` and the ⋯ menu hide the legend
and show it again in its place.

A color of more than 16 categories lists the first 16 and how many more there are, with a
search box under its title: type part of a name to list the categories that match, and
click one to hide it as any other. Escape empties the box. Pictures list the first 16.

`legend_counts=True` writes each category's count beside its entry:

```python
plot = Timeline(legend="bottom", legend_counts=True)
```

Pictures (`to_svg`, `save_image`) place the legend as the plot does.

## Symbols

`symbol=` takes a category column, or one symbol name. A column gets the symbols in this
order: circle, square, diamond, triangle, triangle-down, cross, x, tick, then the open
versions (circle-open, square-open, ...). Choose them with `symbols=`, a list or a dict of
value → symbol. The names are in `anytimeline.SYMBOLS`.

`"tick"` (a short vertical bar) suits dense events, like a rug plot.

### Icons

Four symbols are icons: `"flag"`, `"warning"` (a triangle with "!"), `"deploy"` (an arrow
up) and `"person"`. A column never gets them by itself, since an icon means something;
give them by name, one for all events or per value with `symbols=`. They read best a little
larger than the default 8 px:

```python exec="on" source="above" session="encodings" html="true"
ops = {
    "time": np.array([3, 12, 20, 26, 33, 41, 47], dtype="timedelta64[m]"),
    "service": ["api", "api", "db", "api", "db", "api", "db"],
    "kind": ["deploy", "alert", "alert", "page", "deploy", "release", "page"],
}
plot = Timeline(height=200, title="Deploys, alerts and pages")
plot.events(ops, lane="service", symbol="kind", color="kind", size=14,
            symbols={"deploy": "deploy", "alert": "warning", "page": "person", "release": "flag"})
print(plot._embed_html())
```

Colored and shaped by the same column, the legend shows each color with its symbol, in one
block.

## Patterns

Bars (`intervals()`, `spans()`, `states()`, `gantt()`) take `pattern=` as events take
`symbol=`: a category column, or one pattern for all. A pattern draws lines or dots in the
background's color over the bar's own, so the bars still tell their categories apart
printed in black and white, or for a reader who cannot tell the colors apart.

```python exec="on" source="above" session="encodings" html="true"
runs = {
    "start": np.array([0, 20, 50, 5, 30, 62, 12, 44], dtype="timedelta64[m]"),
    "end": np.array([18, 46, 70, 28, 58, 80, 40, 75], dtype="timedelta64[m]"),
    "runner": ["a", "a", "a", "b", "b", "b", "c", "c"],
    "result": ["passed", "failed", "passed", "passed", "flaky", "failed", "passed", "flaky"],
}
plot = Timeline(height=200, title="Test runs: failed and flaky ones patterned")
plot.intervals(runs, lane="runner", color="result", pattern="result",
               palette={"passed": "#2ca02c", "flaky": "#ff7f0e", "failed": "#d62728"},
               patterns={"failed": "crosshatch", "flaky": "hatch"})
print(plot._embed_html())
```

A column gets the patterns in this order: `"solid"`, `"hatch"` (diagonal lines), `"dots"`,
`"crosshatch"` (lines both ways). Choose them with `patterns=`, a list or a dict of value →
pattern (values it leaves out are solid). The names are in `anytimeline.PATTERNS`.
Patterned by the column the bars are colored by, the legend shows each color with its
pattern; by another column, the legend gets a block of the patterns.

## Sizes

`size=` is a diameter in pixels, or a numeric column: the area of each mark then follows the
value, between `size_range=(4, 16)` pixels.

```python exec="on" source="above" session="encodings" html="true"
data["kb"] = rng.lognormal(3, 1, n)
plot = Timeline(height=200, title="Symbols by job, sizes by data")
plot.events(data, lane="job", symbol="job", size="kb", color="#4c78a8", opacity=0.8)
print(plot._embed_html())
```
