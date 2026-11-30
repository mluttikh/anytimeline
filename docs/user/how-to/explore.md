# Summarize, find, measure and annotate

What a plot tells you once you are in it: how much is selected, where a text occurs, how long
from one mark to another, and the notes you leave for the next reader.

## The time cursor

A hairline follows the pointer down the lanes, and the axis shows its time: as precise as
the view tells apart (whole seconds over an hour, milliseconds over a few seconds), with the
date only when the view spans more than a day. Line it up with a mark to read its time
without hovering it, or with two marks to see which came first. `Timeline(cursor=False)`
turns it off. A plot linked to others (`plot.link(...)`) shows their pointer as a dashed
line.

## Tooltips

Hover a mark for its tooltip. On top is the mark's text, or its lane; then its time, as
precise as the view tells apart (whole seconds over an hour, milliseconds over a few
seconds), a bar's start, end and duration, and what its color stands for, with a chip of
the color. Pass `tooltip=` the columns to add, or a template of them:

```python
plot.events(log, time="time", lane="service", color="level",
            tooltip=["request", "user", "bytes"])
plot.events(log, time="time", lane="service", color="level",
            tooltip="{request} · {bytes:,} B\n{user}")
```

A template takes Python's format fields: `{bytes:,}` groups digits, `{time:%H:%M}` writes a
time, `{latency:.1%}` a percentage; a field without a format is written as the tooltip
writes its columns. Numbers are grouped by thin spaces and set right, so their digits line
up; durations are written in the units measures use ("1.25 s").

The first tooltip comes after the pointer rests on a mark for a moment (0.2 s), so moving
across the plot raises none; from one mark to the next it follows at once.

## The card a click leaves

Click a mark and its card stays: every column of its row, its times to the last digit, as
text you can select, with **Copy** for all of it (a name and a value per line, a tab
between). Give the layer `href=` and the card links to the mark's page elsewhere, a trace
in your tracing tool, a run in your CI, a ticket:

```python
plot.spans(spans, color="service", href="https://tracing.example/trace/{trace_id}")
plot.events(log, time="time", lane="service", href="url")  # a column of links
```

The card stays beside its mark while you pan and zoom. Escape, its × or a click on empty
space closes it. A click still selects as before; `Timeline(card=False)` leaves no card. In
a saved page there is no Python to read the row, so the card has the tooltip's columns
(and the links, saved with the page). Links open in a new tab; only http, https and mailto
links are shown.

## Focus on one route, one span, one chain

Point at a mark that is joined to others and what it is joined to stays while the rest of
its layer fades:

- an event on a route (`route=`): every event of its route, and that route's line drawn
  stronger;
- a bar in a tree (`spans()`, or `parent=`): its ancestors up to the root and everything
  under it, not its siblings;
- a task with dependencies (`depends=`, as in `gantt()`): the tasks it waits for, and
  those waiting for it, all the way along; not the other branches of those.

A click keeps the focus while the pointer moves on, so you can follow one request through
1,800 others; Escape, or a click on empty space, lets it go. A mark joined to nothing fades
nothing. Large layers sent as [levels](large.md) focus once zoomed in, on the events
drawn there (bars sent as levels do not).

## The selection in numbers

While something is selected, a panel at the bottom right of the plot counts it: in total,
by color category and by lane, the most first. Bars (intervals, states, spans) add their
total and mean duration; events the time from the first to the last; values their mean,
least and greatest value. Its × hides it until the selection changes;
`Timeline(summary_panel=False)` shows none.

The same numbers as a table, of the type you plotted (Polars, PyArrow, pandas, or a dict of
arrays), a row per lane and color category:

```python
plot.summary()                 # the plot's one layer; else name it: plot.summary("jobs")
plot.summary(rows="all")       # every row drawn, not only the selected
```

| column | what |
| --- | --- |
| the lane column, the color column | what the row counts (and `group` with `group=`) |
| `count` | marks |
| `total`, `mean`, `open` | bars: their duration, and bars without an end (they count, without a duration) |
| `first`, `last` | events: the earliest and the latest time, in the plot's time zone |
| `mean`, `min`, `max` | values |

## The marks as a table

**Show as table** in the toolbar's ⋯ menu lists the marks as a table under the plot: the
selected ones when there is a selection, else those in the time range shown (on the Order
scale, those in view), without the categories hidden in the legend. It follows the view
and the selection as they change.

- Its columns are those of a tooltip, and in a notebook every column of each mark's row,
  as the card has them. In a saved page they are the tooltip's columns saved with it.
- A click on a column's name sorts by it (again: the other way); times, lengths and
  numbers sort as such.
- A click on a row shows its mark, with a ring around it.
- **Copy** copies the rows as tab-separated text, for a spreadsheet.
- At most 500 rows are listed; the count above says how many there are. A layer drawn as
  bins (many events) is listed once zoomed in far enough to draw its events.

For screen readers, the table is the plot's data to read; `plot.selected()` is the same
rows in Python.

## Undo a selection

<kbd>Ctrl</kbd>/<kbd>⌘</kbd> <kbd>Z</kbd> in the plot takes back the last change of the
selection, <kbd>Shift</kbd> <kbd>Ctrl</kbd>/<kbd>⌘</kbd> <kbd>Z</kbd> makes it again; Python
keeps the last 50 changes, whether made in the plot or by setting `plot.selection`. From
Python:

```python
plot.undo_selection()   # False when there is nothing to take back
plot.redo_selection()
```

## React to clicks and hovers

[`on_click`][anytimeline.Timeline.on_click] calls a function of yours on every click in
the plot, and [`on_hover`][anytimeline.Timeline.on_hover] when the pointer reaches a mark or
leaves it. Each gets a [`PointerEvent`][anytimeline.PointerEvent]: the mark's `layer`, its
`row` in your table and the row's values (`data`), the `time` and the `lane` under the
pointer, and the `keys` held. On empty space `layer` and `row` are `None`. Use them as
decorators or pass a function:

```python
@plot.on_click
def show(event):
    if event.row is not None:
        details.value = event.data      # e.g. a panel of the row next to the plot

plot.on_hover(lambda event: status.update(event.lane))
plot.on_click(show, remove=True)        # unregister
```

A click keeps doing what it does in the plot (selecting with the Select tool, or with Shift
in Pan); the callback is told of it besides. Clicks with the Zoom and Measure tools are not
told. A bin of many events (zoomed out on a [large layer](large.md)) or of merged bars has
no `row`: zoom in to reach one. Hovers arrive at most 20 times a second, the last one always.

The browser tells Python only while a callback is registered, so a plot without them
sends nothing more. They need a plot connected to Python: a saved page has none. In marimo,
[`anytimeline.marimo.clicked`](marimo.md#react-to-clicks-and-the-view) gives the last click
as state that re-runs cells.

## Find text and lanes

<kbd>/</kbd> or <kbd>Ctrl</kbd>/<kbd>⌘</kbd> <kbd>F</kbd> (with the plot focused) opens a
search box. It finds the lanes whose names hold what you type and the marks whose text
(`text=`, a state) does, ignoring case, in time order. <kbd>Enter</kbd> goes to the next
match, <kbd>Shift</kbd> <kbd>Enter</kbd> to the previous: its lane comes into sight
(unfolded), the view moves to it if it is out of sight, and a ring marks it with its text
and time. <kbd>Esc</kbd> closes the box.

In a notebook Python answers, from every mark, also of layers sent as levels; a page
(`save_html`, `display="html"`) searches the marks it holds.

Start with `lane:` to [filter the lanes](lanes.md#filter-lanes-by-name) instead: only those
whose names hold the rest show while the box is open.

## Step through a lane

<kbd>.</kbd> goes to the next mark of a lane, <kbd>,</kbd> to the previous one: of the lane
of the mark found last, else of the lane at the top, from the view's edge. Events and bars of
every layer on the lane take turns in time order. <kbd>F</kbd> fits the view to the mark: a
bar fills the view, an event is zoomed in on.

## Measure

The time from one mark's start or end to another's: the gap between two marks, start to
start, a bar's own length, or from a time to a mark. A measure is drawn as a dimension line
with the time at its middle; on the Order scale it also counts the events between its ends.

```python
import anytimeline as atl

plot.measure(atl.end(12), atl.start(40))              # the gap between rows 12 and 40
plot.measure(atl.start(12), atl.end(12))              # row 12's own length
plot.measure(atl.start(3, "jobs"), atl.start(4, "jobs"))  # start to start, layer "jobs"
plot.measure("2026-10-12T08:20", atl.start(40))       # a time to a mark
plot.measure(t0, t1, "budget: {time}")                # two times, with its own text
plot.measure(atl.start(8, "cpu"), atl.start(20, "cpu"))   # two samples: the time and ΔY
```

[`atl.start`][anytimeline.start] and [`atl.end`][anytimeline.end] name a mark's edge by its
row in the table (and its layer, with several): the measure stays on the mark. An event's
start and end are its time, and so are a sample's.

Between two samples of one values layer a measure shows the change in value too, as an
oscilloscope's cursors do: "1.5 h · Δ −1.19", with a dot on each sample. Its tooltip has both
values and the rate of change ("−0.79 per h"), and `{change}` in its text is the change.

### A measure's text and look

Its text may have fields, each with a format after a colon:

```python
plot.measure(atl.end(3), atl.start(4), "{b.service} waited {time:ms}")
plot.measure(atl.start(8, "cpu"), atl.start(20, "cpu"), "{change:+.1f} % ({rate})")
plot.measure(atl.start(0), atl.end(9), "{a.start:%H:%M} to {b.end:%H:%M}: {time:min.2}")
```

| Field | Is | Formats |
| --- | --- | --- |
| `{time}` | the time between | a unit (`ns`, `us`, `ms`, `s`, `min`, `h`, `d`) and digits: `{time:ms}`, `{time:.2}`, `{time:s.4}` |
| `{events}` | the events between in the order | a number's: `{events:,}` |
| `{change}` | the change in value between two samples | a number's: `{change:+.2f}`, `{change:.1%}` |
| `{rate}` | that change per unit of time ("+8.2 per h") | a number's, for the number |
| `{a}`, `{b}` | the ends' times, exactly | none |
| `{a.col}`, `{b.col}` | a column of an end's row (an end that is a mark) | Python's: `{a.start:%H:%M}`, `{b.bytes:,}` |

A number's format is as Python's: a sign (`+`, or a space), `,` for thousands, the digits
after the point, and `f` (fixed), `e` (exponent), `%` (percent), or `g` or nothing (that many
digits, as the plot writes numbers). A field's format that is none of these raises when the
measure is made.

`label=`, `ends=` and `extend=` set its look:

| | Options |
| --- | --- |
| `label=` | `"auto"` (on the line where it fits, else beside it where there is room, else when hovered), `"on"`, `"above"`, `"below"`, `"start"` (before the earlier end), `"end"` (after the later end), `"hover"` |
| `ends=` | `"arrows"`, `"ticks"` (oblique strokes, as in a drawing), `"dots"`, `"none"` |
| `extend=` | `"mark"` (from each end's mark to the line), `"lanes"` (through every lane, like cursors), `"none"` |

A label above or below its line stays in sight: the header and footer bands make room for
it, and in the top or bottom lane, where it would be cut off at the plot's edge, it goes on
the other side of its line.

```python
plot.measure(atl.end(3), atl.start(4), label="above", ends="ticks", extend="lanes")
atl.set_defaults(measure={"ends": "ticks", "label": "above"})  # every measure from now on
```

In the plot, choose the **Measure** tool (in the toolbar, or `plot.tool =
"measure"`) and drag from one mark to another: each end takes the start or end of a mark (or
a sample) under the pointer (a tick shows which), or with <kbd>Shift</kbd> the time there. A
double-click on a bar measures its length. Without the tool, <kbd>m</kbd> with the pointer at
one end and <kbd>m</kbd> again at the other measures too, <kbd>M</kbd> measures the bar under
the pointer, and <kbd>&gt;</kbd> <kbd>&lt;</kbd> move the newest measure's second end to the
next or previous edge in its lane.

Data with an order and no times (`time=None, order=...`) has no time between marks, only
steps: there a measure goes from mark to mark (each end the nearest mark in sight, also with
<kbd>Shift</kbd>) and counts the events between ("2 events"). Annotations need times, so
<kbd>a</kbd> says so; <kbd>c</kbd> connects two marks. A note the plot cannot keep is not
dropped silently: the plot says why.

Hover a measure's time for both ends' times and the time between, exactly. Drag it to move the
measure at once (to another level, place or lane), or click (or right-click) it for its menu,
which opens beside it. A clicked measure is selected: drag its ends to other edges, or press
<kbd>Delete</kbd> to remove it. Only a measure's time grabs it; its line does once it is
selected, so a pan that starts near a measure pans.

### Where a measure goes

A measure's line goes in a lane: the one you give (`lane=`), else the upper of its ends'
lanes. `at=` says where in it, or in a band above or below the lanes:

```python
plot.measure(atl.end(12), atl.start(40))                     # "auto": the top of the lane
plot.measure(atl.end(12), atl.start(40), at="middle")        # through the marks, in the gap
plot.measure(atl.end(3), atl.start(9), lane="db", at="bottom")
plot.measure(atl.end(3), atl.start(9), at="between")         # on the border under the lane
plot.measure(t0, t1, "freeze", at="header")                   # a band above the lanes
plot.measure(atl.start(8, "cpu"), atl.start(20, "cpu"), at=atl.value(80))  # at 80 on cpu's scale
```

| `at=` | The line |
| --- | --- |
| `"auto"` | at the top of the lane; levels the lane has no room for continue in the header |
| `"top"`, `"bottom"` | at the top or bottom of the lane, stacking down or up from there |
| `"middle"` | through the middle of the lane, at the height of the marks |
| `"between"` | on the border under the lane |
| `"header"`, `"footer"` | in a band above or below the lanes; a band takes room only when used |
| `atl.value(v)` | at value `v` on a values layer's scale |

Measures that overlap in time stack, each on the first free level. `level=` keeps one on a
level (0: nearest the edge it stacks from), and the others go around it. The levels are laid
out in time, so zooming and panning never move a measure: a label that has no room beside
its line is shown when the measure is hovered or selected. A measure of two times, in no
lane, goes to the header. `nudge=` moves a line a few pixels after all that, for a picture.

### Move a measure in the plot

Click a measure's label to select it. Then:

- drag its line up or down: to another level, to the top, middle or bottom of its lane, to the
  border under it, into another lane, or above or below the lanes into the header or footer
  band (a measure at a value moves to the value under the pointer);
- or pick a place in its menu (**Place**: Top, Middle, Bottom, Between, Header, Footer), and
  where its text goes (**Label**: Auto, On, Above, Below, Start, End, Hover);
- **↑** and **↓** move it a level, **0** (or the menu's **Automatic**) puts it back where the
  layout would, and **Enter** (or **Edit text…**) edits its text (empty: the time);
- drag one of its ends to another edge, and **Delete** removes it.

Each change goes to Python, which replaces the measure in `plot.notes` with the same
`at=`, `lane=`, `level=` or text you would write; a measure dragged to a place keeps its
level there. In a page without Python the page changes its own measures. **Show measures** in
the Display panel hides them all, and the bands they take, without removing any.

Measures made in the plot come to Python, and `plot.measured` is a table of them all, of the
type you plotted, a row per measure: its index in `plot.notes`, its text, both ends' times,
the time between as a duration (`b - a`, so negative when `b` is earlier), the events
between, the values of ends that are samples and the change between them, and the mark and
side of each end, its kind, and where it goes. In a page without Python (`save_html`), measures
made in it are gone when the page is closed; each one's menu has **Copy as Python**, the line
that makes it again.

### Many measures at once

A rule makes many measures with one call. It is one note in `plot.notes`, worked out again
whenever the data changes (`plot.update(..., data=...)`), and `plot.measured` has a row for
each measure it makes (`part`: its place among them).

```python
plot.measure_each("jobs", limit="2h")                  # every bar's length; red when over
plot.measure_each("jobs", rows=plot.selection["jobs"])  # those selected
plot.measure_gaps("jobs")                              # the idle time on each machine
plot.measure_gaps("events", by="request", min="50ms")  # waits within each request
plot.measure_chain([atl.start(1), atl.end(1), atl.end(4), atl.end(9)])  # A to B to C
plot.measure_from(atl.start(0), [atl.end(3), atl.end(7), atl.end(12)])  # all from one origin
```

```python exec="on" source="above" session="explore-rules" html="true"
import numpy as np
import anytimeline as atl
from anytimeline import Timeline

t0 = np.datetime64("2026-10-12T08:00", "m")
work = {
    "job": ["j1", "j2", "j3", "j4", "j5", "j6", "j7", "j8", "j9"],
    "machine": ["press 1"] * 3 + ["press 2"] * 3 + ["press 3"] * 3,
    "start": t0 + np.array([0, 70, 150, 10, 70, 150, 20, 90, 170]).astype("timedelta64[m]"),
    "minutes": [50, 45, 40, 35, 55, 45, 50, 40, 30],
}
plot = Timeline(title="Measures by rule", height=420)
plot.intervals(work, end=None, duration="minutes", duration_unit="min", lane="machine",
               text="{job}")
plot.measure_gaps(at="middle", text="{time:min}")
plot.measure_each(rows=[3, 4, 5], at="bottom", limit="50min", text="{a.job} {time:min}")
plot.measure_chain([atl.start(0), atl.end(0), atl.end(1), atl.end(2)], at="header",
                   ends="ticks")
plot.measure_from(atl.start(6), [atl.end(6), atl.end(7), atl.end(8)], at="footer",
                  text="{time:min}")
print(plot._embed_html())
```

| Rule | Measures |
| --- | --- |
| [`measure_each`][anytimeline.Timeline.measure_each] | each bar of an intervals layer, start to end (`rows=`: only those rows); milestones are left out |
| [`measure_gaps`][anytimeline.Timeline.measure_gaps] | each gap between marks, in each lane or each group of `by=`: from the end of the marks so far to the next start, so marks that overlap have none; `min=`, `max=` leave out shorter or longer gaps |
| [`measure_chain`][anytimeline.Timeline.measure_chain] | from each end to the next, on one level (continued dimensions) |
| [`measure_from`][anytimeline.Timeline.measure_from] | from one origin to each end, a level apart, the shortest nearest the marks (baseline dimensions) |

Each takes `text=`, `at=`, `level=`, `label=`, `ends=`, `extend=`, `color=` and `limit=` as
`measure` does (a chain and a baseline `kind=` too, below), for each of its measures, and the defaults set for `measure`. A chain's and a
baseline's measures share a row (`lane=`, else the upper of their ends' lanes) and move as
one; a rule of marks' measures stay in their marks' lanes. A rule makes at most 20,000
measures: narrow it with `rows=`, `min=` or `by=`.

`limit=`, on any measure, is a budget: a measure longer than it is drawn red (the theme's
"over" color, `--atl-over`), and `plot.measured` says so in `over`. Durations are text
(`"200ms"`, `"1.5 h"`) or a timedelta; on a plot of numbers, numbers.

In the plot, a click selects one of a rule's measures; its menu changes the place, label or
text of them all, **↑** and **↓** move them all a level, and **Remove the rule** (or
**Delete**) removes the rule. Their ends follow the marks, so they are not dragged.

### Measure the change in value

Between two samples of one values layer, a measure measures the time, with the change in its
text. `kind=` draws the change itself, as a stock chart's x, y and xy measures do:

```python
plot.measure(atl.start(3, "temp"), atl.start(6, "temp"), kind="value")  # the change, up
plot.measure(atl.start(7, "temp"), atl.start(10, "temp"), kind="both")  # an L: time, change
plot.measure_chain([atl.start(i, "temp") for i in (0, 4, 8, 12)], kind="value")  # each step
```

```python exec="on" source="above" session="explore-change" html="true"
import numpy as np
import anytimeline as atl
from anytimeline import Timeline

t0 = np.datetime64("2026-10-12T06:00", "m")
temp = {
    "time": t0 + (np.arange(13) * 60).astype("timedelta64[m]"),
    "room": ["lab"] * 13,
    "celsius": [18.0, 18.4, 19.5, 21.0, 22.6, 23.4, 23.8, 23.1, 22.0, 20.4, 19.6, 19.2, 18.9],
}
plot = Timeline(title="Measures of a change", height=360)
plot.values(temp, lane="room", value="celsius", name="temp")
plot.measure(atl.start(0, "temp"), atl.start(3, "temp"), at="header")
plot.measure(atl.start(3, "temp"), atl.start(6, "temp"), "{change:+.1f} °C", kind="value")
plot.measure(atl.start(7, "temp"), atl.start(10, "temp"), kind="both", ends="ticks")
print(plot._embed_html())
```

| `kind=` | Draws |
| --- | --- |
| `"time"` | the time along a level, as any measure; `{change}` and the label have the change (the default) |
| `"value"` | the change: a vertical dimension line just right of the later sample, with an extension line from each sample; its text is "Δ" and the change |
| `"both"` | an L from the earlier sample: the time along at its height, then the change up or down to the later one, each with its own label |

A change is drawn at its values, on the later sample's lane's scale, so `at=` and `nudge=` are
for `"time"`; `level=` moves a `"value"` line a step further right, to keep two apart.
`label=`, `ends=`, `extend=` (`"lanes"`: across the plot, as cursors), `color=` and `limit=`
work as for any measure, and `plot.measured` has the kind of each. Both ends must be samples
of one layer with a value: anything else is an error. In the plot such a measure is selected
by its label, and its menu changes its label and text and removes it; it has no place to
move to, so it has no **Place**, and its line and ends are not dragged.

## Annotate

Notes on a time range or a time, over one lane or all, and arrows from one mark's edge to
another's. They show in the plot, in pages (`save_html`) and in pictures (`save_image`), and
stay with the plot when it is copied.

```python
plot.annotate("2026-10-12T08:20", "2026-10-12T08:35", "incident", lane="db")
plot.annotate("2026-10-12T09:00", text="deploy")   # a line across all lanes
plot.annotate(atl.start(12), atl.end(12), "slow", lane="db")  # on a mark
plot.connect(12, 40, "retried")                     # row 12's end to row 40's start
plot.connect(atl.start(12), atl.start(40))          # start to start
plot.connect(("requests", 12), ("jobs", 3))         # (layer, row) with several
```

`plot.notes` is one list of them all, [`Annotation`][anytimeline.Annotation]s,
[`Connection`][anytimeline.Connection]s and [`Measure`][anytimeline.Measure]s, in the order
they were made; set it to change them, `[]` to remove them all.

In the plot: <kbd>a</kbd>, then a drag over a time range (or a click at a time), then type
the text and press <kbd>Enter</kbd>. A drag within one lane makes a note on that lane, a
drag over more lanes a note across all. <kbd>c</kbd> with the pointer on a mark, then
<kbd>c</kbd> on another, draws an arrow between them. Both come to Python, into
`plot.notes`; in a page without Python, make them in Python.

## Motion

Jumps of the view glide for a fifth of a second: zooming to a range (a box, the time axis,
`plot.zoom_to`), **Whole timeline**, **Previous view**, a lane's name, find and step, and
<kbd>+</kbd> <kbd>−</kbd>. The eye keeps its place: when a part of the view stays in sight,
it stays at its place on screen while the rest zooms around it. The wheel, a drag and the
arrow keys stay direct, and a wheel or a click during a glide stops it where it is.

Switching between **Time** and **Order** moves each mark and bar from its place on one scale
to its place on the other, in under half a second, so you can follow an event across the
switch. Plots with more than 200,000 marks switch at once.

`Timeline(animate=False)` cuts instead, and so does a plot whose reader asked their system
for less motion (`prefers-reduced-motion`), whatever `animate` says.

## On a phone or tablet

A plot waits for a tap before it takes your fingers, so a finger on it scrolls the page.
After the tap, one finger pans and two pinch to zoom; a tap outside the plot gives the page
its scrolling back.
