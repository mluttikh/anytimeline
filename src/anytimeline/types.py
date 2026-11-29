"""The options of anytimeline's arguments as types, so an editor completes them and a type
checker catches a misspelled one (``tool="zom"``) before the cell runs. Arguments that also
take a column or a color are ``<Option> | str``: the plot checks those when it runs.

```python
from anytimeline.types import Tool

def plot_log(log, tool: Tool = "select"):
    return Timeline(tool=tool).events(log, lane="service")
```

A test checks each type against the values the code accepts (``tests/test_types.py``).
"""

from __future__ import annotations

from typing import Literal

__all__ = [
    "Align",
    "BarLabel",
    "BarOverlap",
    "Clim",
    "Display",
    "EventOverlap",
    "Expand",
    "LaneSort",
    "LegendPlace",
    "MeasureEnds",
    "MeasureExtend",
    "MeasureKind",
    "MeasureLabel",
    "MeasurePlace",
    "PaletteName",
    "Pattern",
    "Renderer",
    "SelectionMode",
    "SpanLayout",
    "StemShape",
    "Symbol",
    "Tool",
    "ToolbarButton",
    "ValuesKind",
    "ValuesScale",
    "XScale",
]

Renderer = Literal["auto", "webgpu", "webgl2", "canvas2d"]
"""How the plot is drawn: the first of WebGPU, WebGL2 and Canvas 2D that works, or one."""
Tool = Literal["pan", "zoom", "select", "measure"]
"""What a drag does in the plot."""
ToolbarButton = Literal[
    "pan", "zoom", "select", "measure", "scale", "home", "clear", "fullscreen", "menu"
]
"""A button of the toolbar (``toolbar=[...]``): a tool, ``"scale"`` (Time and Order),
``"home"`` (the whole timeline), ``"clear"`` (the selection), ``"fullscreen"`` or
``"menu"`` (⋯: previous view, legend, display, export, mouse and keys)."""
XScale = Literal["time", "order"]
"""The time axis: events at their time, or by the order they happened in (evenly spaced)."""
SelectionMode = Literal["multiple", "single"]
"""What a selection can hold; ``None``: nothing can be selected."""
Display = Literal["widget", "html"]
"""How a notebook shows a plot: as a widget, connected to Python, or as a page."""
LegendPlace = Literal["right", "top", "bottom"]
"""Where the legend goes: a column right of the plot, or a band above or below it."""
MeasurePlace = Literal["auto", "top", "middle", "bottom", "between", "header", "footer"]
MeasureLabel = Literal["auto", "on", "above", "below", "start", "end", "hover"]
MeasureEnds = Literal["arrows", "ticks", "dots", "none"]
MeasureExtend = Literal["mark", "lanes", "none"]
MeasureKind = Literal["time", "value", "both"]
"""Where a measure's line goes: ``"auto"`` (the top of its lane; levels the lane cannot hold
continue in the header), the top, middle or bottom of its lane, on the border under it
(``"between"``), or a band above the lanes (``"header"``) or below them (``"footer"``)."""
Align = Literal["time", "start"]
"""What lines up: the same times, or each group's (plot's) first time."""
LaneSort = Literal["name", "first", "last", "count", "table"]
"""The order of lanes: by name, by the time of their first or last event, by their number
of events, or as they first appear in the table."""
EventOverlap = Literal["dodge", "overlay"]
"""Events that would overlap: spread over the lane's height, or drawn on top of each
other."""
BarLabel = Literal["inside", "left", "right", "above", "auto"]
"""Where a bar's text goes: in it (cut with … when long), left or right of it, above it, or
``"auto"``: in it when it fits whole, else right of it when there is room before the next
bar."""
BarOverlap = Literal["pack", "overlay"]
"""Bars of a lane that overlap in time: stacked in sub-rows, or drawn on top of each
other."""
ValuesKind = Literal["line", "area", "step"]
"""How a values layer draws its samples: a line, a filled area, or steps (each value held
until the next)."""
ValuesScale = Literal["lane", "shared"]
"""The range of a values lane: its own lowest to highest value, or one for all lanes."""
SpanLayout = Literal["waterfall", "flame"]
"""The spans of traces: a lane per span, under its parent; or a lane per depth, each span
under its parent (a flame chart)."""
StemShape = Literal["straight", "curved"]
"""The stems of a story: each box over its event, or moved aside with a bending stem."""
Expand = int | Literal["auto", "all"]
"""The levels of a tree shown at first: a number (1: the top only), all of them, or as many
as keep about 200 lanes."""
PaletteName = Literal["anytimeline", "tab10", "okabe-ito", "petroff10", "status"]
"""Palettes by name: anytimeline's (the default: eight hues, with a step for light and one
for dark backgrounds), matplotlib's tab10 (the default before 0.7), Okabe and Ito's,
Petroff's ten, and ``"status"``: states by what they mean (up, degraded, down; done,
active, late; passed, failed), the worst bars hatched."""
Clim = tuple[float, float] | Literal["robust"]
"""Color limits for numbers: two numbers, or the 2nd to 98th percentile."""
Symbol = Literal[
    "circle",
    "square",
    "diamond",
    "triangle",
    "triangle-down",
    "cross",
    "x",
    "tick",
    "circle-open",
    "square-open",
    "diamond-open",
    "triangle-open",
    "triangle-down-open",
    "flag",
    "warning",
    "deploy",
    "person",
]
"""The shapes of events: geometric ones, their open versions, and icons (a flag, a warning
triangle, an arrow up for a deploy, a person)."""
Pattern = Literal["solid", "hatch", "dots", "crosshatch"]
"""A bar's fill: plain, diagonal lines, dots, or lines both ways (in the background's color
over the bar's)."""
