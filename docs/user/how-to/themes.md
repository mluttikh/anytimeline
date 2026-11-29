# Colors and fonts: themes

`theme=` sets the plot's background, text, grid, lane bands, accent and font. One theme
draws the plot in the notebook, a saved page and a picture alike. The colors of your data
stay the layers' (`color=`, `palette=`); see [Colors, symbols and sizes](encodings.md).

## A built-in theme

```python exec="on" source="above" html="true"
import polars as pl
from anytimeline import Timeline
from anytimeline.synthetic import service_log

log = pl.DataFrame(service_log(150))
plot = Timeline(theme="print", height=260, title="For paper and slides")
plot.events(log, time="time", lane="service", color="level")
print(plot._embed_html())
```

| Name | What it is |
| --- | --- |
| `"auto"` | The default: light or dark as the notebook or page is. |
| `"light"`, `"dark"` | The default colors, kept light or dark whatever the notebook is. |
| `"minimal"` | No grid lines and no lane bands: the data and the axis. Light or dark. |
| `"print"` | Black text on white, a light grid, no bands. Always light. |
| `"high-contrast"` | Text at least 15:1 against the background, darker lines, no bands. Light or dark. |

Every built-in theme keeps text at 4.5:1 or more against the background and the lane bands,
and marks at 3:1 or more, in light and in dark.

## Your own theme

[`Theme`][anytimeline.Theme] starts from a built-in theme (`base`) and changes some of it:

```python
from anytimeline import Theme, Timeline

Timeline(theme=Theme(base="minimal", font="Inter", accent="#0b7285"))
Timeline(theme=Theme(grid=False, band="#f3f0ea", background="#fbfaf7"))
Timeline(theme=Theme(base="high-contrast", scheme="dark"))
```

- **Colors** are hex colors or basic names: `background`, `text`, `muted` (the axis and
  counts), `grid`, `band`, `accent` (marks without a color, focus rings, links) and
  `selection`. `grid=False` and `band=False` take the lines or bands away.
- **`scheme`**: `"auto"` follows the notebook or page; `"light"` or `"dark"` keeps one. A
  color you give applies in light and dark alike, so with `"auto"` change the background
  and the text together, or keep one scheme.
- **`font`**: a font family for all the plot's text, such as `"Inter"` or
  `"IBM Plex Sans"`. A reader without it sees their system font. Pictures name the same
  font; the app you paste them into picks it, or its own.

A theme is a frozen value: change one with `replace`, and set it on a plot that is showing
to see the change at once.

```python
plot.theme = plot.theme.replace(grid=False)
plot.theme = "dark"
```

For every plot of a session, set it as a default:

```python
import anytimeline as atl

atl.set_defaults(plot={"theme": "minimal"})
```

## Pictures

[`save_image`][anytimeline.Timeline.save_image] and
[`to_svg`][anytimeline.Timeline.to_svg] draw in the plot's theme. One that follows the
notebook (`"auto"`, `"minimal"`, `"high-contrast"`) is drawn light; `theme="dark"` draws it
dark, and another theme's name or a `Theme` draws in that one:

```python
plot.save_image("plan.svg")                  # the plot's theme
plot.save_image("plan-dark.svg", theme="dark")
plot.save_image("plan-print.png", theme="print")
```

The Export menu draws in the plot's theme as the screen shows it.

## Windows' high contrast

When Windows' high contrast (forced colors) is on, the plot takes the system's colors,
whatever its theme: the reader chose them.
