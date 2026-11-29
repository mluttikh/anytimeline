# Share a plot

A plot in a notebook needs the notebook's Python to draw. To show it to someone who does not
run the notebook, show it as HTML in the notebook, or save it as a page or as a picture.

## In a notebook that others open

`Timeline(display="html")` shows the plot as HTML with all its data in the notebook's output,
so the saved notebook shows it without a kernel: in an export (nbconvert, Quarto), on
nbviewer, or reopened later. Zoom, pan, hover, Time / Order, folding, full screen and linked
plots work there.

```python
plot = Timeline(display="html").events(df, time="time", lane="service")
plot
```

Set it on a plot already made with `plot.display = "html"`. Two things differ from the widget:
selecting does nothing (it needs Python), and a change made in Python shows when the plot is
shown again. The notebook file holds the plot's data; above 20 MB a warning says so.

JupyterLab runs the output's script only in a trusted notebook: a notebook you ran yourself
is, one you received is after **Trust Notebook** (command palette). Where scripts do not run
at all, such as on GitHub, the output says what the plot is and that it needs JavaScript.

## As a page

[`save_html`][anytimeline.Timeline.save_html] writes one HTML file with everything in it: the
data, the code that draws it and the styles. It opens in any browser, also without a network,
and stays interactive: pan, zoom, hover (with the `tooltip=` columns), Time / Order, folding
traces and full screen. The plot fills the browser window.

```python
plot.save_html("checkout-trace.html")
```

[`to_html`][anytimeline.Timeline.to_html] gives the same page as text, for a web app or a
report: `components.html(plot.to_html(), height=500)` in Streamlit, say. With
`to_html(full_html=False)` it is an element for a page of your own (a template's
`{{ plot | safe }}`); a page can hold any number of them.

Each such element carries the drawing code and styles (about 250 KB), which a page runs
once. A page with many plots (a report, a site) can carry them once instead: put
[`anytimeline.html_script()`][anytimeline.html_script] in the page, in its `<head>` or
anywhere in its `<body>`, and make the plots with `script=False`:

```python
import anytimeline

head = anytimeline.html_script()
body = "".join(p.to_html(full_html=False, script=False) for p in plots)  # data only
page = f"<!doctype html><html><head>{head}</head><body>{body}</body></html>"
```

A plot in a report often reads better without its toolbar: `Timeline(toolbar=False)`, or
`toolbar="hover"` to show it only while the pointer is over the plot. Set it for every plot
of a report with `anytimeline.set_defaults(plot={"toolbar": False})`.

A plot your app puts in the page later, after it was read, draws after
`window.anytimelineEmbed.add()` in the page's JavaScript.

Several plots go in one page with [`anytimeline.save_html`][anytimeline.save_html]
(`save_html("page.html", plot_a, plot_b)`); linked plots stay linked there.

Attach the file to a ticket, mail it, or put it on a web server. Selecting is the one thing
it cannot do: that needs Python, which turns a selection into rows of your table.

The file holds all the data of the plot, so it grows with it: about 30 bytes per event plus
the tooltip columns (tooltips are left out for layers of more than a million values).

## As a picture

**Export image…** in the toolbar's ⋯ menu (or the key ++e++) copies the plot as you see it, as a PNG
or an SVG, downloads it, or saves it next to the notebook.
[`save_image`][anytimeline.Timeline.save_image] draws it from Python, without a browser:

```python
plot.save_image("checkout-trace.svg")  # shapes and text, for slides
```

See [how to make images for slides](images.md).

## As code

[`plot.code()`][anytimeline.Timeline.code] gives the Python that makes the plot as it is
now. That covers its settings, each layer's call and what you did in the plot: the view you
zoomed to, the categories you hid in the legend, the ranges you brushed on a color bar, the
selection, the measures and notes, and the tool and text size. Paste it into a script, and
the plot comes back the same:

```python exec="on" source="above" result="python" session="share-code"
from anytimeline import Timeline, View
from anytimeline.synthetic import service_log

log = service_log()
plot = Timeline(title="Service log", tool="select")
plot.events(log, lane="service", color="level")
plot.view = View("2026-10-12T08:10", "2026-10-12T08:20", lanes=("db",))  # as if zoomed
plot.hidden = {"level": ["debug"]}  # as if clicked in the legend
print(plot.code(data="log"))
```

- **Tables are not code**: each layer's call takes its table by a name. `data=` sets it,
  one name for all or one per layer (`{"events": "log", "intervals": "jobs"}`).
  Otherwise it is `data`, or each layer's own name when the layers have tables of their own.
- **A view from the plot is rounded** as far as it stays where it is (to a thousandth of
  its span), so its ends read as `"08:07:26"` rather than to the microsecond.
- A preset such as `story()` comes back as the plot and layer it makes.
- Not in it: folded lanes, links between plots and callbacks. A value without Python source
  (a function) is `...`, with a comment above the code.
