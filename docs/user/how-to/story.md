# Tell a story with a timeline

For a few dozen events whose **text** matters (an incident, a release history, a project's
history), a story timeline puts each event on a line and its text in a box above or below
it, joined by a line (a stem) in the event's color. The boxes take as many levels as they
need so none overlap, and **no stem ever passes behind a box**, so every box is clearly
joined to its event. Where events crowd together and their boxes do not fit at this zoom, a
badge counts them ("+4"): click it to zoom in on them. Here the timeline of an incident, as a
postmortem would list it:

```python exec="on" source="above" session="story" html="true"
from anytimeline import story
from anytimeline.synthetic import incident

kinds = {"deploy": "#4c78a8", "alert": "#e45756", "page": "#f58518",
         "action": "#54a24b", "status": "#9d755d"}
plot = story(incident(), "{time:%H:%M}\n{title}", color="kind", palette=kinds,
             importance="importance", tooltip=["team"], title="Checkout incident")
print(plot._embed_html())
```

- `text=` is a column or a template; a line break makes a box of two lines, the first (here
  the time) smaller. `{time:%H:%M}` formats a datetime column.
- `importance=` decides who keeps a box when they do not all fit: the most important are
  placed first. The others are counted in badges; zoom in (or click a badge) for room.
- Long titles wrap onto two lines, then end in "…": a box is at most 16 × the text size
  wide (`stems=Stem(width=...)` sets it in pixels; `None` for no limit). The full text is in
  the tooltip.
- Hover a box for its event's details; with the **Select** tool, click a box to select its
  event.
- Switch to **Order** in the toolbar: every event gets the same width, which gives the boxes
  more room where much happened in little time.

## Straight or curved stems

By default each box sits over its event and its stem is straight. With
`stems="curved"`, a box may move aside when that gives it room, and its stem bends near the
line: more boxes fit where events crowd, at the cost of some bends.

```python
story(incident(), "{time:%H:%M}\n{title}", color="kind", stems="curved")
```

A [`Stem`][anytimeline.Stem] sets the shape and the boxes' width together:

```python
from anytimeline import Stem

story(incident(), "{title}", stems=Stem(shape="curved", width=240))
```

## A story line per lane

`lane=` gives each team, service or person a line of its own:

```python exec="on" source="above" session="story" html="true"
plot = story(incident(), "{time:%H:%M}\n{title}", lane="team", color="kind", palette=kinds,
             importance="importance", title="Checkout incident by team", height=640)
print(plot._embed_html())
```

## Images in the boxes

`image=` names a column of images: each box shows its event's image as a square at its
left, three lines of text high, cropped to fill it. Every box of the layer is that high, so
the levels stay even; an event without an image (a missing value) has only its text.

```python exec="on" source="above" session="story" html="true"
import numpy as np

def badge(color, letter):  # any PNG, JPEG, GIF, WebP or SVG: here small SVGs
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="64" height="48">'
            f'<rect width="64" height="48" fill="{color}"/><text x="32" y="33" '
            f'font-size="26" text-anchor="middle" fill="white" font-family="sans-serif">'
            f'{letter}</text></svg>').encode()

history = {
    "time": np.array(["2026-01-10", "2026-03-02", "2026-05-20", "2026-08-14", "2026-11-01"],
                     dtype="datetime64[D]"),
    "title": ["Founded in a garage", "First customer", "Series A", "Office in Lisbon",
              "1.0 released"],
    "picture": [badge("#2a78d6", "G"), None, badge("#008300", "A"), badge("#eb6834", "L"),
                badge("#6250d6", "1")],
}
plot = story(history, "{time:%b %Y}\n{title}", image="picture", title="Company history",
             height=320)
print(plot._embed_html())
```

An image is one of:

- **a file** (a path, as a string or a `Path`) or **bytes**: read and embedded in the plot,
  so a saved page or notebook shows it offline. Up to 2 MB each, and each distinct image is
  sent once; a thumbnail needs far less, so make large photos smaller first.
- **a link** (`http://`, `https://`): the browser loads it. The server has to allow other
  sites to show it (CORS), so that PNG snapshots of the plot still work; an image it does
  not allow shows as a tinted square.
- **a `data:image/` URL**, as it is.

Pictures (`to_svg()`, `save_svg()`) include the images too.

## In any plot

`story()` is a [`Timeline`][anytimeline.Timeline] with one events layer that has
`stems=True`. Any events layer can have it, next to other layers: a story of deploys and
incidents above the CPU of the services, say.

```python
plot.events(changes, time="time", lane="service", text="title", stems=True)
```

Story lines need room: a lane gets as many levels of boxes as its height holds, and a lane
too small for one level shows its text beside the events instead.
