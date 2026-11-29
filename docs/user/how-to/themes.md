# Colors and fonts: themes

`theme=` sets the plot's background, text, grid, lane bands, accent and font, the colors
of categories and numbers, and the bars' corners and height. One theme draws the plot in
the notebook, a saved page and a picture alike.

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

## Every theme

One plot in each built-in theme, light and dark, as `to_svg(theme=...)` draws it:

```python exec="on" html="true"
import base64

from anytimeline import Theme, Timeline
from anytimeline.synthetic import service_log

plot = Timeline(title="Requests", height=220)
plot.events(service_log(80, seed=2), lane="service", color="level")
cards = []
for name in ["light", "dark", "minimal", "minimal dark", "print", "high-contrast",
             "high-contrast dark"]:
    base, _, scheme = name.partition(" ")
    theme = Theme(base, scheme=scheme or None)
    svg = plot.to_svg(width=480, height=240, theme=theme)
    src = "data:image/svg+xml;base64," + base64.b64encode(svg.encode()).decode()
    label = f'theme="{base}"' + (" in dark" if scheme else "")
    cards.append(f'<figure><img src="{src}" alt="{label}"><figcaption><code>{label}</code>'
                 "</figcaption></figure>")
print('<div class="atl-themes">' + "".join(cards) + "</div>")
```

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

## Palettes

`palette=` and `colormap=` on a theme color every layer that gives none of its own:

```python
Timeline(theme=Theme(palette="okabe-ito"))                 # categories
Timeline(theme=Theme(palette=["#0b7285", "#e8590c", "#5c940d"]))
Timeline(theme=Theme(colormap="magma"))                    # numbers
```

- **`palette`**: a palette's name (`"anytimeline"`, the default, `"tab10"`, `"okabe-ito"`,
  `"petroff10"`, or `"status"`: states by what they mean, see
  [Status colors](encodings.md#status-colors)) or colors in order. Only anytimeline's own palette has a step of each
  color for a dark background, and gives the rarest categories past its eighth the gray of
  "other"; another palette repeats.
- **`colormap`**: a colormap's name (`"viridis"`, the default, `"magma"`, `"Blues"`, any
  matplotlib name with matplotlib installed) or colors, lowest first.
- A layer's own `palette=` or `colormap=` wins, also one from
  [`set_defaults`](defaults.md): the theme is for the plot as a whole, a layer's argument
  for its data. A dict (`palette={"error": "red"}`) belongs to a layer, since it names
  values.

Setting a theme with another palette on a showing plot colors its layers again.

## Bars

```python
Timeline(theme=Theme(radius=0))                  # square corners
Timeline(theme=Theme(radius=6, bar_height=14))   # rounder, and at most 14 px tall
```

- **`radius`**: the bars' corner radius in pixels (0 to 20, default 2.5), at most half a
  bar's height.
- **`bar_height`**: the tallest a bar gets, in pixels (4 to 200). By default 2.2 × the text
  size, at least 16. A layer's `height=` still says how much of its lane a bar fills;
  bars that fill their lane (`height=1`, states) are not capped.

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
