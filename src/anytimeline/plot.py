"""The plot: ``Timeline``, its layers and settings. A plain Python object; the widget that
shows it in a notebook (``plot.widget``, ``widget.py``) is made only when it is shown, and
pages and images need none (``page.py``)."""

from __future__ import annotations

import copy
import dataclasses
import datetime as dt
import logging
import math
import string
import sys
import uuid
import warnings
import weakref
from collections.abc import Callable, Iterable, Mapping, Sequence
from os import PathLike
from pathlib import Path
from typing import TYPE_CHECKING, Any, Literal, Self, TypeVar, get_args

import numpy as np

from anytimeline import (
    clock,
    code,
    describe,
    find,
    grouping,
    image,
    locales,
    measuring,
    page,
    scene,
    styling,
    tooltips,
)
from anytimeline import data as tables
from anytimeline import notes as notelist
from anytimeline import shade as shading
from anytimeline import summary as summaries
from anytimeline.data import NotFoundError
from anytimeline.defaults import changed, remembered, takes_defaults
from anytimeline.lanes import LANE_SORTS
from anytimeline.layers import common
from anytimeline.layers import events as ev
from anytimeline.layers import intervals as iv
from anytimeline.layers import states as st
from anytimeline.layers import values as vl
from anytimeline.parts import (
    Annotation,
    Axis,
    Connection,
    Edge,
    Lanes,
    Measure,
    MeasureChain,
    MeasureEach,
    MeasureFrom,
    MeasureGaps,
    MeasureRule,
    Note,
    Route,
    Stem,
    ValueAt,
)
from anytimeline.renamed import gone, gone_method
from anytimeline.settings import (
    at_least,
    between,
    flag,
    hooks,
    mapping,
    observes,
    one_of,
    same,
    setting,
    text,
    text_or_none,
    validates,
    values_or_none,
    whole,
)
from anytimeline.themes import Theme, ThemeName, theme_of
from anytimeline.timebase import UNITS, TimeBase
from anytimeline.types import (
    Align,
    BarLabel,
    BarOverlap,
    Clim,
    Display,
    EventOverlap,
    Expand,
    LaneSort,
    LegendPlace,
    MeasureEnds,
    MeasureExtend,
    MeasureKind,
    MeasureLabel,
    MeasurePlace,
    PaletteName,
    Renderer,
    SelectionMode,
    SpanLayout,
    StemShape,
    Tool,
    ToolbarButton,
    ValuesKind,
    ValuesScale,
    XScale,
)
from anytimeline.view import PointerEvent, View

if TYPE_CHECKING:
    from anytimeline.widget import TimelineWidget

RENDERERS = get_args(Renderer)
TOOLBAR_BUTTONS = get_args(ToolbarButton)
SELECTION_MODES = (*get_args(SelectionMode), None)
XSCALES = get_args(XScale)
TOOLS = get_args(Tool)
DISPLAYS = get_args(Display)
ALIGNS = get_args(Align)
FONT_SIZES = (8, 24)
WINDOW_KEEP = 8
TABLE_ROWS = 500
"""The most rows the browser's table lists ("Show as table"; table.ts's twin)."""
UNDO_STEPS = 50
"""How many changes of the selection ``undo_selection`` can take back."""
MARKED = 100_000
"""Of an events layer sent as levels, the browser shows at most this many selected events over
its bins (all of them once zoomed in to its events)."""
"""How many windows' buffers a plot keeps for the browser to ask for (layers sent as levels)."""
"""The smallest and largest text size, in pixels."""

_LAYOUT = (
    "timezone", "lane_order", "sort", "group_order", "align", "lane_names", "skip", "fold"
)  # fmt: skip
"""Settings that change how the layers are laid out: the plot is laid out again."""
_F = TypeVar("_F", bound=Callable[..., Any])
"""A callback (on_select, on_click, on_hover, on_view return it: decorators)."""

_NOT_COPIED = ("_widget", "_watchers", "_handlers", "_snapshot_paths")
"""What a pickled or copied plot leaves out (``__getstate__``)."""


def _toolbar(value: Any, name: str) -> bool | str | list[str]:
    """True, False, "hover", or a list of the buttons to show."""
    if isinstance(value, bool | np.bool_):
        return bool(value)
    if isinstance(value, str):
        if value != "hover":
            raise ValueError(
                f'{name} must be True, False, "hover" or a list of buttons, got {value!r}'
            )
        return value
    if not isinstance(value, Sequence):
        raise TypeError(f'{name} must be True, False, "hover" or a list of buttons, got {value!r}')
    for b in value:
        if b not in TOOLBAR_BUTTONS:
            listed = ", ".join(repr(o) for o in TOOLBAR_BUTTONS)
            raise ValueError(f"{name}'s buttons must be among {listed}, got {b!r}")
    return list(value)


def _legend(value: Any, name: str) -> bool | str:
    """True (where it fits), False, or a place: "right", "top" or "bottom"."""
    if isinstance(value, bool | np.bool_):
        return bool(value)
    if isinstance(value, str) and value in ("right", "top", "bottom"):
        return value
    raise ValueError(f'{name} must be True, False, "right", "top" or "bottom", got {value!r}')


def _overview(value: Any, name: str) -> bool | str:
    """True, False or "auto"."""
    if isinstance(value, bool | np.bool_):
        return bool(value)
    if value == "auto":
        return "auto"
    raise ValueError(f'{name} must be True, False or "auto", got {value!r}')


def _zoom_limit(value: Any, name: str) -> Any:
    """A span the view may show at least or at most: a duration ("15min", a timedelta), a
    positive number (a plot of numbers), or None (no limit)."""
    if value is None:
        return None
    if isinstance(value, str):
        if not measuring.DURATION.match(value):
            raise ValueError(
                f"{name} is a duration such as '15min', '1 h', '7d' (ns, us, ms, s, min, h, d), "
                f"got {value!r}"
            )
        return value
    if isinstance(value, bool) or not isinstance(
        value, int | float | dt.timedelta | np.timedelta64 | np.integer | np.floating
    ):
        raise TypeError(
            f"{name} is a duration ('15min', a timedelta), a number or None, got {value!r}"
        )
    ns = measuring.duration_ns(value)
    size = ns if ns is not None else float(value)
    if not (math.isfinite(size) and size > 0):
        raise ValueError(f"{name} is a span longer than 0, got {value!r}")
    return value


def _span_ticks(value: Any, base: TimeBase, name: str) -> float:
    """A span (zoom_min, a range button) in the plot's ticks: a duration on a plot of times,
    a number on a plot of numbers."""
    ns = measuring.duration_ns(value)
    if base.kind == "number":
        if ns is not None:
            raise TypeError(
                f"{name}: a plot of numbers takes a number (in its units), got {value!r}"
            )
        return float(value)
    if ns is None:
        raise TypeError(
            f"{name}: a plot of {base.kind}s takes a duration such as '15min' or a timedelta, "
            f"got {value!r}"
        )
    return ns / UNITS[base.unit]


RANGE_UNITS = (("d", 86_400e9), ("h", 3_600e9), ("min", 60e9), ("s", 1e9), ("ms", 1e6), ("us", 1e3))
"""The units a range button's label takes, for a timedelta: the largest that divides it."""


def _ranges(value: Any, name: str) -> list[Any] | dict[str, Any] | None:
    """Range buttons: a list of spans (``"15min"``, a timedelta, a number; ``"all"``: the whole
    timeline), or labels → spans; None: none."""
    if value is None:
        return None
    if isinstance(value, Mapping):
        items = list(value.items())
        for label, _ in items:
            if not isinstance(label, str) or not label.strip():
                raise TypeError(f"{name}' labels are text, got {label!r}")
    elif isinstance(value, str | bytes) or not isinstance(value, Iterable):
        raise TypeError(f'{name} is a list such as ["15min", "1 h", "all"], got {value!r}')
    else:
        items = [(None, v) for v in value]
    for _, span in items:
        if span is None:
            raise ValueError(f'{name}\' spans are durations, numbers or "all", got None')
        if not (isinstance(span, str) and span == "all"):
            _zoom_limit(span, f"{name}' span")
    if isinstance(value, Mapping):
        return {str(label): span for label, span in items} or None
    return [span for _, span in items] or None


def _range_label(span: Any) -> str:
    """A range button's text: its span as written, or a timedelta in its largest unit."""
    if isinstance(span, str):
        return "All" if span == "all" else span.strip()
    ns = measuring.duration_ns(span)
    if ns is None:
        return f"{float(span):g}"
    for unit, per in RANGE_UNITS:
        if ns >= per and ns % per == 0:
            return f"{int(ns // per)}{unit}"
    return f"{ns:g}ns"


def _hidden(value: Any, name: str) -> dict[str, list[str]]:
    """Hidden categories: a color column's name → the categories to hide (as the legend names
    them; ``"missing"``: rows without a value)."""
    out: dict[str, list[str]] = {}
    for key, values in mapping(value, name).items():
        if isinstance(values, str | bytes) or not isinstance(values, Iterable):
            raise TypeError(f"{name}[{key!r}] must be a list of categories, got {values!r}")
        labels = list(dict.fromkeys(styling.label(v) for v in values))
        if labels:
            out[str(key)] = labels
    return out


def _lane_names(value: Any, name: str) -> list[str]:
    """Lanes by name: a list of them (each once, as text); unknown names are kept (the
    layers that have them may come later) and hide nothing."""
    if isinstance(value, str | bytes) or not isinstance(value, Iterable):
        raise TypeError(f"{name} must be a list of lane names, got {value!r}")
    return list(dict.fromkeys(str(v) for v in value))


def _shown(value: Any, name: str) -> dict[str, tuple[float, float]]:
    """Ranges shown: a continuous color column's name → (low, high), the numbers drawn."""
    out: dict[str, tuple[float, float]] = {}
    for key, pair in mapping(value, name).items():
        if isinstance(pair, str | bytes) or not isinstance(pair, Iterable):
            raise TypeError(f"{name}[{key!r}] must be (low, high), got {pair!r}")
        ends = list(pair)
        if len(ends) != 2:
            raise TypeError(f"{name}[{key!r}] must be (low, high), got {pair!r}")
        try:
            lo, hi = float(ends[0]), float(ends[1])
        except (TypeError, ValueError):
            raise TypeError(f"{name}[{key!r}] must be two numbers, got {pair!r}") from None
        if math.isnan(lo) or math.isnan(hi) or lo > hi:
            raise ValueError(f"{name}[{key!r}] must be (low, high) with low ≤ high, got {pair!r}")
        out[str(key)] = (lo, hi)
    return out


def _notes(value: Any, name: str) -> list[Note]:
    kinds = (Annotation, Connection, Measure, MeasureRule)
    if isinstance(value, kinds) or not isinstance(value, Sequence | tuple):
        raise TypeError(
            f"{name} must be a list of Annotations, Connections, Measures and rules of "
            f"measures, got {value!r}"
        )
    for n in value:
        if not isinstance(n, kinds):
            raise TypeError(
                f"{name} must be a list of Annotations, Connections, Measures and rules of "
                f"measures, got {n!r} among them"
            )
    return list(value)


class Timeline:
    """An interactive timeline: layers of events on lanes, drawn on the GPU.

    Add layers with [`events`][anytimeline.Timeline.events]; show the plot by making it the
    last expression of a notebook cell. Click into the plot, then scroll to zoom time; drag
    to pan; double-click to reset.

    Every argument is also a setting of the same name (``plot.tool = "select"``), except
    ``time_unit``. A setting is checked when it is set: a value of the wrong kind raises a
    ``TypeError``, a wrong value a ``ValueError``.

    A plot is a Python object; the widget that shows it in a notebook
    ([`widget`][anytimeline.Timeline.widget]) is made when it is first shown, and pages and
    images ([`save_html`][anytimeline.Timeline.save_html]) need none. ``copy.copy``,
    ``copy.deepcopy`` and pickling give a plot of its own, with the layers, settings and
    view, and without the widget, links and ``on_select`` callbacks.

    Args:
        height: Height in pixels; 0 sizes the plot to its lanes (at most 640 px).
        title: Shown above the plot.
        subtitle: A line under the title: what the plot shows, for whom, from when.
        caption: A line under the plot: its source, a note, how to read it.
        alt: What screen readers read for the plot, and an exported SVG's description,
            instead of the one the plot writes itself
            ([`describe`][anytimeline.Timeline.describe]).
        xscale: ``"time"`` (events at their time) or ``"order"`` (events by the order in
            which they happened, evenly spaced).
        timezone: Time zone to show datetimes in (an IANA name such as
            ``"Europe/Amsterdam"``). Default: the time column's own, else UTC.
        time_unit: For numeric time columns: what one unit is (``"s"``, ``"ms"``, ``"us"``,
            ``"ns"``); the numbers are then durations. Without it they are plain numbers.
        lane_order: Lanes to show first, top to bottom.
        sort: Lane order: ``"name"`` (natural sort), ``"first"`` / ``"last"`` (time of a
            lane's first / last event), ``"count"`` (most events first) or ``"table"`` (as
            they first appear). Default: ``"name"``, or the table's order for a tree.
        lane_names: Show the lanes' names left of the plot (False: a plot of one lane, a
            story, without the column of names).
        group_order: Groups (layers' ``group=``) to show first, top to bottom; the others
            follow in natural order.
        align: ``"time"``: all at their time; ``"start"``: each group's times from its first
            time (durations since then), so groups of different periods (days, runs,
            traces) compare from their start.
        renderer: ``"auto"`` (WebGPU, then WebGL2, then Canvas 2D), or one of them.
        tool: The tool the plot starts with: ``"pan"``, ``"zoom"``, ``"select"`` or
            ``"measure"``.
        font_size: The size of the plot's text in pixels (8 to 24).
        mark_scale: The size of event marks, as a factor of the layers' own (0.25 to 4).
        dodge: Spread events that would overlap over the lane's height (default), or draw
            them on the lane's line.
        hover: Show a tooltip for the mark under the pointer.
        card: A click on a mark leaves its card: every column of its row, and its link
            (``href=``).
        cursor: A hairline follows the pointer down the lanes, with its time on the axis.
        zoom_min: The shortest time range the view may show, so zooming in stops there: a
            duration (``"1s"``, ``"15min"``, a timedelta), or a number on a plot of numbers.
            On the Time scale (not Order). None: as far as the data's unit allows.
        zoom_max: The longest time range the view may show, so zooming out stops there (and
            the whole timeline shows its middle that long). None: 50 × the data's range.
        ranges: Buttons that show a span of time, at the left of the toolbar:
            ``["15min", "1 h", "1d", "all"]`` (``"all"``: the whole timeline), or labels →
            spans (``{"Shift": "8 h", "Week": "7d"}``). A span ends where the view ends, within
            the data: from the whole timeline, the data's last ``"15min"``.
        shade: Stretches of time tinted behind the marks: ``"weekends"``, ``"nights"``
            (18:00 to 06:00), hours of every day (``"22:00-06:00"``), a ``(start, end)``
            tuple, or a table with ``start`` and ``end`` columns; or a list of them. Days and
            hours are in the plot's time zone.
        skip: Stretches of time taken out of the axis, between the data's first and last
            time: what ``shade`` takes. A break mark shows each; marks in one are drawn at
            its break.
        fold: ``"day"``: each day over one 24-hour axis, a group of lanes per day (the
            day's header above its lanes), its times on the local clock: days compare
            hour by hour. On a plot of datetimes; layers take no ``group=`` then.
        now: A red line at the current time across the lanes, moved by the reader's clock (a
            saved page shows the reader's now). On a plot of datetimes.
        follow: Keep now in sight: the whole timeline reaches now, and while now is in
            view the view moves with it. Pan it out of view to look back; Home follows
            again. Draws the line at now too.
        axis: The time axis' labels, where its time starts and its grid lines: an
            [`Axis`][anytimeline.Axis].
        lanes: The lanes' height (or each lane's own), the width of their names and whether
            long names wrap: a [`Lanes`][anytimeline.Lanes].
        theme: The plot's colors and font: a built-in theme's name (``"auto"``,
            ``"light"``, ``"dark"``, ``"minimal"``, ``"print"``, ``"high-contrast"``) or a
            [`Theme`][anytimeline.Theme].
        animate: Jumps of the view (zoom to a range, Home, Back, a lane, find) glide for
            200 ms, and between Time and Order the marks move to their new places, so the
            eye keeps its place; ``False``: they cut. Readers who ask their
            system for less motion get cuts either way; wheel and drags are always direct.
        legend: Show the legend: ``True`` (right of the plot when that leaves the plot
            360 px wide, else in a band above it), ``"right"``, ``"top"`` or ``"bottom"``
            (a band under the plot), or ``False``.
        legend_counts: Show each category's count beside its entry in the legend.
        overview: The overview strip under the lanes: the density of all marks with a window
            that is the view, to drag. ``"auto"`` (once zoomed in, and in full screen),
            ``True`` (always) or ``False``.
        toolbar: The toolbar: ``True`` (shown), ``"hover"`` (shown while the pointer is over
            the plot or it has the focus), ``False`` (none: a plot in a report or a page), or
            a list of the buttons to show (``["pan", "zoom", "home"]``; see
            [`ToolbarButton`][anytimeline.types.ToolbarButton]). Keys work in every case.
        summary_panel: Show the selection in numbers (count, and for bars total and mean
            duration, by color category and lane) in a panel while something is selected;
            [`summary`][anytimeline.Timeline.summary] gives them as a table.
        selection_mode: ``"multiple"``: boxes, and Shift/Ctrl/Cmd-clicks that add;
            ``"single"``: one mark; ``None``: nothing can be selected (no Select tool).
        display: How a notebook shows the plot: ``"widget"`` (default; connected to Python)
            or ``"html"`` (the page [`save_html`][anytimeline.Timeline.save_html] writes,
            which a saved or exported notebook shows without a kernel).
    """

    height: int = setting(0, at_least(0, unit=" pixels"))
    """Height in pixels; 0 sizes the plot to its lanes."""
    title: str = setting("", text)
    """Shown above the plot."""
    subtitle: str = setting("", text)
    """A line under the title (in images too)."""
    caption: str = setting("", text)
    """A line under the plot: its source, a note (in images too)."""
    alt: str = setting("", text, sync=False)
    """What screen readers read for the plot (and an SVG's ``<desc>``); empty: the
    description the plot writes itself ([`describe`][anytimeline.Timeline.describe])."""
    xscale: XScale = setting("time", one_of(XSCALES))
    """``"time"`` or ``"order"``; also the Time / Order switch in the plot."""
    renderer: Renderer = setting("auto", one_of(RENDERERS))
    """The drawing backend; ``"auto"`` picks the first that works."""
    tool: Tool = setting("pan", one_of(TOOLS))
    """The plot's tool: ``"pan"`` (drag pans; Shift-drag zooms to a range; a plain click does
    nothing), ``"zoom"`` (drag zooms to a time range; click zooms in, Alt-click out),
    ``"select"`` (drag selects a box; click selects an event) or ``"measure"`` (drag from a
    mark's start or end to another's measures the time between: a
    [`Measure`][anytimeline.Measure] in ``notes``). Also the toolbar and keys ``p``, ``z``,
    ``s``."""
    font_size: int = setting(12, between(*FONT_SIZES, kind=whole, unit=" pixels"))
    """The size of the plot's text in pixels (8 to 24): lane names, the time axis, labels,
    legend, tooltips. Also in the toolbar's Display panel, whose steps go down to 11 (smaller
    text is hard to read; below 11 is for small multiples)."""
    mark_scale: float = setting(1.0, between(0.25, 4))
    """The size of event marks, as a factor of the sizes the layers give them (0.25 to 4):
    smaller marks overlap less in dense data. Also in the toolbar's Display panel."""
    dodge: bool = setting(True, flag)
    """Spread events that would overlap over the lane's height (sub-rows), so ties and bursts
    stay countable; False draws every event on its lane's line. Layers with
    ``overlap="overlay"`` never spread. Also in the Display panel, and the key ``d``."""
    hover: bool = setting(True, flag)
    """Show a tooltip for the mark under the pointer."""
    card: bool = setting(True, flag)
    """A click on a mark leaves its card: every column of its row, as text that can be
    selected and copied, and a link when its layer has ``href=``. It stays beside its mark
    while the view moves; Escape, its × or a click on empty space close it."""
    cursor: bool = setting(True, flag)
    """A hairline follows the pointer down the lanes, with its time in a label on the axis,
    as precise as the view tells apart (the date only when the view spans more than a
    day). Not on touch screens, and not in pictures."""
    zoom_min: Any = setting(None, _zoom_limit, sync=False)
    """The shortest time range the view may show (``"1s"``, ``"15min"``, a timedelta; a number
    on a plot of numbers); None: no limit but the data's unit. On the Time scale only."""
    zoom_max: Any = setting(None, _zoom_limit, sync=False)
    """The longest time range the view may show; None: 50 × the data's range."""
    ranges: list[Any] | dict[str, Any] | None = setting(None, _ranges, sync=False)
    """Buttons that show a span of time (``["15min", "1 h", "all"]``, or labels → spans),
    at the left of the toolbar; shown also with ``toolbar=False``. None: none."""
    shade: Any = setting(None, shading.check, sync=False)
    """Stretches of time tinted behind the marks: ``"weekends"``, ``"nights"`` (18:00 to
    06:00), hours of every day (``"22:00-06:00"``), a ``(start, end)`` tuple, a table with
    ``start`` and ``end`` columns, or a list of them. None: none."""
    skip: Any = setting(None, shading.check, sync=False)
    """Stretches of time taken out of the axis between the data's first and last time:
    ``"weekends"``, ``"nights"``, hours of every day, ``(start, end)`` tuples, a table with
    ``start`` and ``end`` columns, or a list of them. None: none."""
    fold: Literal["day"] | None = setting(None, one_of((None, *grouping.FOLDS)), sync=False)
    """``"day"``: each day over one 24-hour axis, a group of lanes per day. None: none."""
    now: bool = setting(False, flag, sync=False)
    """A red line at the current time across the lanes, moved by the reader's clock."""
    follow: bool = setting(False, flag, sync=False)
    """Keep now in sight: the whole timeline reaches now, and while now is in view the view
    moves with it. Draws the line at now too."""
    axis: Axis = setting(Axis(), Axis.of, sync=False)
    """The time axis: an [`Axis`][anytimeline.Axis] (its tick labels' format, a time the axis
    counts from, the day weeks start on, its grid lines). None: the default. It draws the
    plot, saved pages and pictures alike: ``plot.axis = plot.axis.replace(grid="major")``."""
    lanes: Lanes = setting(Lanes(), Lanes.of, sync=False)
    """The lanes: a [`Lanes`][anytimeline.Lanes] (their height or each lane's own, the width
    of their names, whether long names wrap). None: the default.
    ``plot.lanes = Lanes(height=24)``."""
    theme: Theme = setting(Theme(), theme_of, sync=False)
    """The plot's colors and font: a [`Theme`][anytimeline.Theme], or a built-in one's name:
    ``"auto"`` (light or dark as the notebook or page is; the default), ``"light"``,
    ``"dark"``, ``"minimal"`` (no grid lines, no lane bands), ``"print"`` (black on white)
    or ``"high-contrast"``. It draws the plot, saved pages and pictures alike. A setting
    is kept as a Theme: ``plot.theme = plot.theme.replace(grid=False)``."""
    animate: bool = setting(True, flag)
    """Jumps of the view glide for 200 ms and the marks move between Time and Order (unless
    the reader's system asks for less motion); ``False``: they cut."""
    legend: bool | LegendPlace = setting(True, _legend)
    """Show the legend: ``True`` (right of the plot when that leaves the plot 360 px, else in
    a band above it), ``"right"``, ``"top"``, ``"bottom"``, or ``False`` (none). Also in the
    ⋯ menu and the key ``l``."""
    legend_counts: bool = setting(False, flag)
    """Show each category's count beside its entry in the legend."""
    overview: bool | Literal["auto"] = setting("auto", _overview)
    """The overview strip under the lanes: the density of all marks over the whole time
    range, with a window that is the view. Drag the window to pan, an edge of it to zoom,
    elsewhere on the strip to show that range; a click centers the view there and a
    double-click shows everything. Selected marks show as ticks on it. ``"auto"``: it shows
    once the view leaves marks out (zoomed in) and in full screen; ``True``: always;
    ``False``: never. A plot of its own height grows by it; within ``height=``, the lanes
    give it room."""
    toolbar: bool | Literal["hover"] | list[ToolbarButton] = setting(True, _toolbar)
    """The toolbar: ``True``, ``"hover"`` (shown while the pointer is over the plot or it has
    the focus), ``False`` (none), or a list of the buttons to show. Keys work in every case."""
    summary_panel: bool = setting(True, flag)
    """Show the selection in numbers in a panel while something is selected; see
    [`summary`][anytimeline.Timeline.summary]."""
    selection_mode: SelectionMode | None = setting("multiple", one_of(SELECTION_MODES))
    """``"multiple"``: boxes, and Shift/Ctrl/Cmd-clicks that add; ``"single"``: one mark;
    ``None``: no selection (the Select tool is not offered)."""
    selection: dict[str, list[int]] = setting({}, mapping)
    """The selected marks: layer name → sorted table rows. Set it to select rows;
    [`selected`][anytimeline.Timeline.selected] gives them as a table."""
    hidden: dict[str, list[Any]] = setting({}, _hidden)
    """Categories not drawn: a color column's name → its categories to hide, as the legend
    names them (``"missing"``: rows without a value), e.g. ``{"level": ["info"]}``. Every
    layer colored by that column hides them; the axis and the lanes stay as they are. A click
    on a legend entry hides it, a double-click (or Alt-click) shows only it; the plot sets
    this then, and the legend shows hidden entries struck through."""
    hidden_lanes: list[str] = setting([], _lane_names)
    """Lanes not drawn, by name (every lane of a name: names repeat over groups), e.g.
    ``["cache"]``; a group's lane hides the lanes in it. A lane's menu (a right-click on it)
    hides it; the plot sets this then, and the header's "2 hidden" shows them again. Finding
    a lane or a mark in one shows it."""
    pinned: list[str] = setting([], _lane_names)
    """Lanes pinned to the top, by name, in that order (every lane of a name), e.g.
    ``["db"]``: their rows come first and stay at the top while the others scroll under
    them, whether or not the lanes they are under are folded. A lane's menu (a right-click on
    it) pins and unpins it, as does a click on its pin; the plot sets this then."""
    shown: dict[str, tuple[float, float]] = setting({}, _shown)
    """Ranges shown of colors by numbers: a color column's name → (low, high), e.g.
    ``{"latency": (100, 500)}``; marks outside the range (and without a number) are not
    drawn. Every layer colored by that column shows only them; the axis and the lanes stay
    as they are. A drag across the legend's color bar sets it, a double-click on the bar (or
    Escape) clears it."""
    display: Display = setting("widget", one_of(DISPLAYS), sync=False)
    """How a notebook shows the plot. ``"widget"``: connected to Python, so selections reach
    it and changes made in Python after it is shown reach the plot. ``"html"``: as the page
    [`save_html`][anytimeline.Timeline.save_html] writes, with its data in the output, so a
    saved, exported (nbconvert, Quarto) or shared notebook shows it without a kernel or
    saved widget state. Zoom, pan, hover, Time / Order, folding, full screen and linking
    work there; selecting does not, and a change made in Python shows when the plot is
    shown again."""
    notes: list[Note] = setting([], _notes, sync=False)
    """The plot's notes, in drawing order: [`Annotation`][anytimeline.Annotation]s (a time
    range or a time, over a lane or all), [`Connection`][anytimeline.Connection]s (arrows
    between marks), [`Measure`][anytimeline.Measure]s (the time between two ends) and rules
    that make many measures ([`MeasureRule`][anytimeline.MeasureRule]s).
    [`annotate`][anytimeline.Timeline.annotate], [`connect`][anytimeline.Timeline.connect],
    [`measure`][anytimeline.Timeline.measure] and ``measure_each``, ``measure_gaps``,
    ``measure_chain``, ``measure_from`` add one, as do the keys ``a``, ``c`` and ``m`` and
    the Measure tool in the plot; ``plot.notes = []`` removes them all. They show in the
    plot, in pages and in images."""
    timezone: str | None = setting(None, text_or_none, sync=False)
    """The time zone datetimes are shown in; None: the time column's own, else UTC."""
    lane_order: list[Any] | None = setting(None, values_or_none, sync=False)
    """Lanes to show first, top to bottom."""
    sort: LaneSort | None = setting(None, one_of((*LANE_SORTS, None)), sync=False)
    """The order of the other lanes; None: by name (a tree: as in the table)."""
    group_order: list[Any] | None = setting(None, values_or_none, sync=False)
    """Groups to show first, top to bottom."""
    align: Align = setting("time", one_of(ALIGNS), sync=False)
    """``"time"`` or ``"start"``: groups compared from their first time."""
    lane_names: bool = setting(True, flag, sync=False)
    """Show the lanes' names left of the plot."""

    _spec: dict[str, Any] = setting({})
    _pick: dict[str, Any] = setting({})
    _marks: dict[str, bytes] = setting({})
    _marked: dict[str, bytes] = setting({})
    """Per events layer sent as levels: where its selected events are (time, order and lane,
    float64), so that they show over its bins; at most MARKED of them."""
    _notes: dict[str, Any] = setting({})
    """The notes as the browser draws them (ticks, places in the order, lane indices)."""
    _theme: dict[str, Any] = setting({})
    """The theme as the browser applies it: its scheme, both sets of colors and the font."""
    _description: str = setting("")
    """What screen readers read for the plot: ``alt``, else ``describe()``."""
    _summary: list[dict[str, Any]] = setting([])
    """What the summary panel shows: per layer with something selected, its numbers as text."""
    _zoom: dict[str, Any] = setting({})
    _link: dict[str, Any] = setting({})
    """The group of linked plots: ``{"group": id, "align": "time" | "start"}``, or empty."""
    _listen: list[str] = setting([])
    """What the browser tells Python of: ``"click"`` and ``"hover"`` (on_click, on_hover)."""

    # removed in 0.5.0: one list of notes; a marker is an annotation across all lanes
    markers = gone("Timeline.markers", "plot.notes (a marker: an Annotation at one time)")
    annotations = gone("Timeline.annotations", "plot.notes")
    connections = gone("Timeline.connections", "plot.notes")
    marker = gone_method("Timeline.marker", "plot.annotate(time, text=label)")

    @takes_defaults("plot")
    def __init__(
        self,
        *,
        height: int = 0,
        title: str = "",
        subtitle: str = "",
        caption: str = "",
        alt: str = "",
        xscale: XScale = "time",
        timezone: str | None = None,
        time_unit: str | None = None,
        lane_order: Sequence[Any] | None = None,
        sort: LaneSort | None = None,
        group_order: Sequence[Any] | None = None,
        align: Align = "time",
        lane_names: bool = True,
        renderer: Renderer = "auto",
        tool: Tool = "pan",
        font_size: int = 12,
        mark_scale: float = 1.0,
        dodge: bool = True,
        hover: bool = True,
        card: bool = True,
        cursor: bool = True,
        zoom_min: Any = None,
        zoom_max: Any = None,
        ranges: Sequence[Any] | Mapping[str, Any] | None = None,
        shade: Any = None,
        skip: Any = None,
        fold: Literal["day"] | None = None,
        now: bool = False,
        follow: bool = False,
        axis: Axis | None = None,
        lanes: Lanes | None = None,
        theme: ThemeName | Theme = "auto",
        animate: bool = True,
        legend: bool | LegendPlace = True,
        legend_counts: bool = False,
        overview: bool | Literal["auto"] = "auto",
        toolbar: bool | Literal["hover"] | Sequence[ToolbarButton] = True,
        summary_panel: bool = True,
        selection_mode: SelectionMode | None = "multiple",
        display: Display = "widget",
    ) -> None:
        self._settings: dict[str, Any] = hooks(type(self)).defaults()
        given = {
            "height": height,
            "title": title,
            "subtitle": subtitle,
            "caption": caption,
            "alt": alt,
            "xscale": xscale,
            "timezone": timezone,
            "lane_order": lane_order,
            "sort": sort,
            "group_order": group_order,
            "align": align,
            "lane_names": lane_names,
            "renderer": renderer,
            "tool": tool,
            "font_size": font_size,
            "mark_scale": mark_scale,
            "dodge": dodge,
            "hover": hover,
            "card": card,
            "cursor": cursor,
            "zoom_min": zoom_min,
            "zoom_max": zoom_max,
            "ranges": ranges,
            "shade": shade,
            "skip": skip,
            "fold": fold,
            "now": now,
            "follow": follow,
            "axis": axis,
            "lanes": lanes,
            "theme": theme,
            "animate": animate,
            "legend": legend,
            "legend_counts": legend_counts,
            "overview": overview,
            "toolbar": toolbar,
            "summary_panel": summary_panel,
            "selection_mode": selection_mode,
            "display": display,
        }
        self._time_unit = time_unit
        self._layers: dict[str, scene.Record] = {}
        self._calls: dict[str, tuple[str, dict[str, Any]]] = {}
        """Each layer's call, by its name: the method and its arguments (``update``)."""
        self._calling = 0
        self._tables: dict[str, Any] = {}
        """Each layer's table as read (a lazy table read once), for ``selected``."""
        self._laid: dict[str, scene.Layout] = {}
        self._ranks: dict[str, np.ndarray] = {}
        self._buffers: dict[str, bytes] = {}
        self._scene: scene.Scene | None = None
        self._page: tuple[dict[str, Any], dict[str, bytes]] | None = None
        """The spec and buffers of a page of the plot (with layers sent as levels: of its own)."""
        self._window_buffers: dict[str, bytes] = {}
        """The buffers of the windows sent last (layers sent as levels)."""
        self._windows: list[list[str]] = []  # each of those windows' buffer ids, oldest first
        self._base: TimeBase | None = None
        self._view = View()
        """The view set last (``plot.view``)."""
        self._view_shown: dict[str, Any] | None = None
        """What the browser reported it shows: ``{"range": (t0, t1), "lanes": [...]}``."""
        self._folds_shown: list[bool] | None = None
        """Per lane of the tree, whether the browser shows it open (pictures fold as shown)."""
        self._perf: dict[str, Any] = {}
        self._tooltip_cache: dict[tuple[str, int], list[list[str]]] = {}
        self._findable: list[find.Marks] | None = None
        self._snappable: list[find.Marks] | None = None
        """What search and stepping see (made when first asked; again after a change)."""
        self._undo: list[dict[str, list[int]]] = []
        """The selections before the last changes, the latest last (``undo_selection``)."""
        self._redo: list[dict[str, list[int]]] = []
        self._undoing = False
        self._snapshots = 0
        self._snapshot_paths: dict[str, Path] = {}
        self._widget: TimelineWidget | None = None
        self._watchers: dict[str, list[Callable[[dict[str, Any]], None]]] = {}
        self._handlers: dict[str, list[Callable[[Any], Any]]] = _no_handlers()
        """The callbacks: on_select, on_click, on_hover and on_view's."""
        for name, value in given.items():
            self._settings[name] = self._checked(name, value)
        self._settings["_theme"] = self.theme.to_spec()
        self._update_spec()

    # ------------------------------------------------------------------ settings & widget

    def _checked(self, name: str, value: Any) -> Any:
        """A setting's value as kept: of its kind, and passed by its validators."""
        h = hooks(type(self))
        check = h.settings[name].check
        if check is not None:
            value = check(value, name)
        for fn in h.validators.get(name, []):
            value = fn(self, value, name)
        return value

    def _set(self, name: str, value: Any, *, shown: bool = False) -> None:
        """Set a setting: checked, kept, sent to the widget, and observed when it changed.
        ``shown``: the browser changed it, through the widget, which then gets it back only
        as checked (e.g. a selection sorted) or, when refused, as it was."""
        h = hooks(type(self))
        synced = self._widget is not None and h.settings[name].sync
        try:
            kept = self._checked(name, value)
        except (TypeError, ValueError):
            if shown and synced:
                self._show(name, self._settings[name])
            raise
        old = self._settings[name]
        self._settings[name] = kept
        if synced and not (shown and same(kept, value)):
            self._show(name, kept)
        if same(old, kept):
            return
        change = {"name": name, "old": old, "new": kept, "owner": self}
        for fn in h.observers.get(name, []):
            fn(self, change)
        for watcher in list(self._watchers.get(name, [])):
            watcher(change)

    def _show(self, name: str, value: Any) -> None:
        """Send a setting to the widget."""
        assert self._widget is not None
        self._widget.show(name, value)

    def _watch(self, name: str, fn: Callable[[dict[str, Any]], None]) -> None:
        """Call ``fn(change)`` after each change of a setting (``anytimeline.marimo``)."""
        self._watchers.setdefault(name, []).append(fn)

    def _unwatch(self, name: str, fn: Callable[[dict[str, Any]], None]) -> None:
        self._watchers[name] = [f for f in self._watchers.get(name, []) if f != fn]

    @property
    def widget(self) -> TimelineWidget:
        """The widget that shows the plot in a notebook: an
        [anywidget](https://anywidget.dev), made the first time the plot is shown or this is
        read, then the same one. Showing ``plot`` shows it; take it where a widget itself
        is needed:

        ```python
        ipywidgets.VBox([trace_plot.widget, metrics_plot.widget])  # Jupyter
        mo.ui.anywidget(plot.widget)  # marimo, bound to a name
        ```

        Its synced traits are the plot's settings: ``plot.widget.observe(fn, "tool")`` sees
        each change. A plot that is only saved or shown as HTML
        ([`to_html`][anytimeline.Timeline.to_html], ``display="html"``) never makes one.
        """
        if self._widget is None:
            try:
                from anytimeline.widget import TimelineWidget
            except ImportError as err:
                raise ImportError(
                    "showing a plot as a widget needs anywidget: pip install anywidget (then "
                    'restart the kernel); or show it as a page with plot.display = "html", or '
                    f"save it with save_image or save_html ({err})"
                ) from err

            synced = hooks(type(self)).synced
            self._widget = TimelineWidget(self, {n: self._settings[n] for n in synced})
        return self._widget

    def _send(self, content: dict[str, Any], buffers: list[Any] | None = None) -> None:
        """A message to the plot in the browser (none without a widget)."""
        if self._widget is not None:
            self._widget.send(content, buffers=buffers)

    # a pickled or copied plot: its layers, settings and view, without its widget, its links
    # and its callbacks (on_select); shown, a copy makes a widget of its own
    def __getstate__(self) -> dict[str, Any]:
        state = {k: v for k, v in self.__dict__.items() if k not in _NOT_COPIED}
        state["_settings"] = {**self._settings, "_link": {}, "_pick": {}, "_listen": []}
        state["_view_shown"] = None
        state["_folds_shown"] = None
        state["_window_buffers"], state["_windows"], state["_page"] = {}, [], None
        return state

    def __setstate__(self, state: dict[str, Any]) -> None:
        self.__dict__.update(state)
        self._widget = None
        self._watchers = {}
        self._handlers = _no_handlers()
        self._snapshot_paths = {}
        self.__dict__.setdefault("_calls", {})  # pickled by 0.5
        self._calling = 0

    # a copy of its own (as copy.deepcopy): a plot to change without changing this one
    def __copy__(self) -> Self:
        return copy.deepcopy(self)

    @property
    def time_unit(self) -> str | None:
        """For numeric time columns: what one unit is (set when the plot is made)."""
        return self._time_unit

    @observes(*_LAYOUT)
    def _layout_changed(self, change: dict[str, Any]) -> None:
        try:
            self._update_spec()
        except Exception:
            self._settings[change["name"]] = change["old"]
            self._update_spec()
            raise

    # ------------------------------------------------------------------ layers

    @takes_defaults("events")
    @remembered
    def events(
        self,
        data: Any,
        time: str | None = "time",
        *,
        lane: str | None = None,
        order: str | None = None,
        color: str | None = None,
        colormap: str | Sequence[str] | None = None,
        clim: Clim | None = None,
        palette: PaletteName | Mapping[Any, str] | Sequence[str] | None = None,
        opacity: float = 1.0,
        symbol: str | None = None,
        symbols: Mapping[Any, str] | Sequence[str] | None = None,
        size: float | str | None = None,
        size_range: tuple[float, float] = (4.0, 16.0),
        text: str | None = None,
        stems: Stem | StemShape | bool | None = None,
        image: str | None = None,
        importance: str | None = None,
        tooltip: str | Sequence[str] | None = None,
        href: str | None = None,
        route: Route | str | None = None,
        overlap: EventOverlap = "dodge",
        group: str | None = None,
        hover: bool = True,
        select: bool = True,
        name: str = "events",
    ) -> Self:
        """Add an event chart layer: one mark per event, at the moment it happened.

        Args:
            data: A table (Polars, pandas, PyArrow, DuckDB, ...) or a dict of arrays, one
                row per event.
            time: The column of times: datetimes, durations, or numbers. ``None`` with
                ``order=``: events with an order but no clock time.
            lane: The column whose values are the lanes (rows) of the plot.
            order: A column that orders events with equal times (a sequence number), or
                that is the only order there is (with ``time=None``).
            color: A column (categories, or numbers through ``colormap``) or one color.
            colormap: For numbers: a colormap name (``"viridis"``, any matplotlib name) or a
                list of colors, lowest first.
            clim: For numbers: color limits ``(low, high)``, or ``"robust"``.
            palette: For categories: a palette's name, colors in order, or a dict of
                value → color.
            opacity: 0 to 1.
            symbol: A column of categories, or one of ``SYMBOLS`` (default ``"circle"``).
            symbols: For a symbol column: symbol names in order, or a dict value → name.
            size: A diameter in pixels, or a column of numbers (area over ``size_range``).
            size_range: Smallest and largest diameter in pixels for a size column.
            text: A column, or a template such as ``"{event}"``: each event's text, right of
                its mark where there is room (left out where it would overlap another).
            stems: Put the text in boxes above and below the lane's line instead, at as many
                levels as needed so no two overlap, each joined to its event by a line (a
                story timeline: few events, the text matters). ``True``, a shape
                (``"curved"``) or a [`Stem`][anytimeline.Stem]; ``None``: beside the marks.
                A line break (``"{time:%H:%M}\\n{title}"``) gives a box two lines.
            image: With ``stems``: a column of images shown in the events' boxes, left of
                their text: links (http, https; the server must allow other sites to show
                them, CORS), ``data:image/`` URLs, files or bytes (PNG, JPEG, GIF, WebP,
                SVG; embedded, so the plot shows them offline). Missing values: no image.
            importance: A numeric column; where text would overlap, the more important
                events keep theirs. In a layer sent as levels (many events), each bin is
                shown by its most important event.
            tooltip: Columns shown when hovering an event, or
                a template of them such as ``"{request} · {bytes:,} B\\n{user}"``
                (Python's format fields; a line break starts a line). Its lane (or text), time and
                color always show.
            href: A column of links, or a template of one such as
                ``"https://tracing.example/trace/{trace_id}"``: the card a click leaves on a
                event links to it (http, https and mailto links; others are not shown).
            route: A column (or a [`Route`][anytimeline.Route]) whose groups are joined by
                lines in the order their events happened.
            overlap: ``"dodge"``: events that would overlap are spread over sub-rows of the
                lane; ``"overlay"``: drawn on top of each other.
            group: A column of groups (a host, a region, a day): each group gets a header
                lane with its own lanes under it, in the plot's lane order; groups fold.
            hover: Show tooltips for this layer.
            select: Whether its events can be selected.
            name: The layer's name; adding a layer with an existing name replaces it.
        """
        stem = Stem.of(stems)
        tooltip, template = tooltips.split(tooltip)
        data = tables.read_once(data, *_arguments(locals()))
        record = ev.build(
            data,
            name=name,
            time=time,
            lane=lane,
            order=order,
            color=color,
            colormap=self._colormap(colormap),
            clim=clim,
            palette=self._palette(palette),
            opacity=opacity,
            symbol=symbol,
            symbols=symbols,
            size=size,
            size_range=size_range,
            text=text,
            tooltip=tooltip,
            route=route,
            overlap=overlap,
            labels="stems" if stem is not None else "beside",
            stem_shape=stem.shape if stem is not None else "straight",
            # the browser's label_width: None, 16 × the text size; 0, no limit
            label_width=None
            if stem is None or stem.width == "auto"
            else 0.0
            if stem.width is None
            else float(stem.width),
            importance=importance,
            time_unit=self._time_unit,
            hover=hover,
            select=select,
            image=image,
        )
        return self._add(record, data, group, template, href)

    @takes_defaults("intervals")
    @remembered
    def intervals(
        self,
        data: Any,
        start: str = "start",
        end: str | None = "end",
        *,
        duration: str | None = None,
        duration_unit: str | None = None,
        lane: str | None = None,
        id: str | None = None,
        parent: str | None = None,
        depends: str | None = None,
        color: str | None = None,
        colormap: str | Sequence[str] | None = None,
        clim: Clim | None = None,
        palette: PaletteName | Mapping[Any, str] | Sequence[str] | None = None,
        opacity: float = 1.0,
        text: str | None = None,
        label: BarLabel = "inside",
        tooltip: str | Sequence[str] | None = None,
        href: str | None = None,
        progress: str | None = None,
        baseline_start: str | None = None,
        baseline_end: str | None = None,
        deadline: str | None = None,
        status: str | None = None,
        as_of: Any = None,
        pattern: str | None = None,
        patterns: Mapping[Any, str] | Sequence[str] | None = None,
        overlap: BarOverlap = "pack",
        height: float = 0.7,
        expand: Expand = "auto",
        critical_path: bool = False,
        summary: bool = False,
        durations: bool = False,
        group: str | None = None,
        hover: bool = True,
        select: bool = True,
        name: str = "intervals",
    ) -> Self:
        """Add a layer of intervals: a bar per row from its start to its end, on lanes (a
        Gantt chart, a schedule, spans). For a Gantt chart in one call, see
        [`gantt`][anytimeline.gantt].

        A row whose start equals its end is a milestone, drawn as a diamond. A row without an
        end is open: its bar runs to the plot's last time and fades out.

        Args:
            data: A table (Polars, pandas, PyArrow, DuckDB, ...) or a dict of arrays, one row
                per interval.
            start: The column of start times: datetimes, durations or numbers.
            end: The column of end times, of the same kind. Pass ``end=None`` with
                ``duration=``.
            duration: Instead of ``end``: a column of durations (timedelta), or of numbers in
                ``duration_unit``.
            duration_unit: What one unit of a numeric ``duration`` is: ``"d"``, ``"h"``,
                ``"min"``, ``"s"``, ``"ms"``, ``"us"`` or ``"ns"``. Not needed when the times
                are plain numbers (the durations are then in the same numbers).
            lane: The column whose values are the lanes (a task, a machine, a person). With
                ``parent``: the column that names each bar's own lane (by default its id).
            id: The column that names each bar, for ``depends`` and ``parent``; by default
                the lane.
            parent: A column with each bar's parent (its id; missing for a top bar): the bars
                form a tree, each bar on its own lane under its parent, which you can fold.
                Needs ``id=``. Bars whose parent is not in the table are shown at the top.
            depends: A column with, per bar, the bars it follows (their ids): one id, a list of
                ids, or ids separated by commas. An arrow runs from the end of each of them to
                the start of this bar.
            color: A column (categories, or numbers through ``colormap``) or one color.
            colormap: For numbers: a colormap name or a list of colors, lowest first.
            clim: For numbers: color limits ``(low, high)``, or ``"robust"``.
            palette: For categories: a palette's name, colors in order, or a dict of
                value → color.
            opacity: 0 to 1.
            text: A column, or a template such as ``"{task}"``, written in each bar where it
                fits (milestones: next to the diamond).
            label: Where each bar's text goes: ``"inside"`` (cut with … when long),
                ``"left"`` or ``"right"`` of the bar, ``"above"`` it (where the lane has room
                over the bar), or ``"auto"``: inside when it fits whole, else right of the bar
                when there is room before the next one. Milestones' text goes beside them.
            tooltip: Columns shown when hovering a bar, or
                a template of them such as ``"{request} · {bytes:,} B\\n{user}"``
                (Python's format fields; a line break starts a line). Its text (or lane),
                start, end, duration and color always show.
            href: A column of links, or a template of one such as
                ``"https://tracing.example/trace/{trace_id}"``: the card a click leaves on a
                bar links to it (http, https and mailto links; others are not shown).
            progress: A column of how far each bar is done, 0 to 1: that part of the bar is
                filled, the rest drawn lighter.
            baseline_start: With ``baseline_end``: columns of when each bar was planned to
                start and end (its baseline), drawn as a thin bar under it, so planned and
                actual compare at a glance. A missing plan draws none.
            baseline_end: The planned ends (see ``baseline_start``).
            deadline: A column of when each bar must end: a tick across its row, red when
                the bar ends after it.
            status: Color the bars by their state, in the status palette: a column of words
                such as ``"done"``, ``"active"``, ``"late"`` or Mermaid's ``"crit"`` (those
                in a bad state hatched too), or ``"auto"``: each bar's state at ``as_of``,
                read from ``progress``, ``deadline`` and ``baseline_end`` (done, active, at
                risk, late or planned). Instead of ``color=`` and ``palette=``.
            as_of: For ``status="auto"``: the time the states are read at (a "status date");
                by default now. Durations and plain numbers have no now: give one.
            pattern: Fill the bars with a pattern as well as a color, for print and for
                readers who cannot tell the colors apart: a column (each category gets
                ``"solid"``, ``"hatch"``, ``"dots"``, ``"crosshatch"`` in turn) or one
                pattern for all.
            patterns: For a ``pattern`` column: a dict of value → pattern (the others
                solid), or patterns in order.
            overlap: ``"pack"``: bars of a lane that overlap in time are stacked in sub-rows;
                ``"overlay"``: drawn on top of each other.
            height: The bars' height, as a fraction of the lane (above 0, at most 1).
            expand: With ``parent``: the levels shown at first (1: the top bars only),
                ``"all"``, or ``"auto"``: as many as keep about 200 lanes. Click a lane's name
                to fold or unfold it.
            critical_path: With ``parent``: mark the critical path of each top bar, the parts
                of bars its end waited for.
            summary: With ``parent``: each bar with bars under it is a summary, drawn as a
                bracket from the first start under it to the last end (its own times, which
                may be missing, are not used), and as far done as they are (``progress``,
                weighted by length, unless it has its own).
            durations: Write each bar's duration right of it.
            group: A column of groups (a host, a region, a day): each group gets a header
                lane with its own lanes under it, in the plot's lane order; groups fold.
            hover: Show tooltips for this layer.
            select: Whether its bars can be selected.
            name: The layer's name; adding a layer with an existing name replaces it.
        """
        return self._intervals(**{k: v for k, v in locals().items() if k != "self"})

    def _intervals(
        self,
        data: Any,
        *,
        lane: str | None,
        parent: str | None,
        tooltip: str | Sequence[str] | None,
        expand: Expand,
        group: str | None,
        flame: bool = False,
        href: str | None = None,
        **options: Any,
    ) -> Self:
        """intervals(), and spans() with ``flame``: a lane per depth of the tree."""
        options["text_at"] = options.pop("label", "inside")  # (iv.build's label: the lanes')
        _status(options)
        tooltip, template = tooltips.split(tooltip)
        data = tables.read_once(data, lane, parent, tooltip, group, href, *options.values())
        options["palette"] = self._palette(options.get("palette"))
        options["colormap"] = self._colormap(options.get("colormap"))
        record = iv.build(
            data,
            lane=None if parent is not None else lane,
            label=lane if parent is not None else None,
            parent=parent,
            tooltip=tooltip,
            expand=_expand(expand),
            flame=flame,
            time_unit=self._time_unit,
            **options,
        )
        return self._add(record, data, group, template, href)

    @takes_defaults("states")
    @remembered
    def states(
        self,
        data: Any,
        time: str = "time",
        state: str = "state",
        *,
        lane: str | None = None,
        end: Any = None,
        color: str | None = None,
        palette: PaletteName | Mapping[Any, str] | Sequence[str] | None = None,
        opacity: float = 1.0,
        text: str | Literal[True] | None = True,
        tooltip: str | Sequence[str] | None = None,
        href: str | None = None,
        pattern: str | None = None,
        patterns: Mapping[Any, str] | Sequence[str] | None = None,
        height: float = 0.8,
        group: str | None = None,
        hover: bool = True,
        select: bool = True,
        name: str = "states",
    ) -> Self:
        """Add states: each lane is in one state at a time (a service up, degraded or down; a
        feature flag on or off; a phase), drawn as a band of colors.

        The table has a row per change: from its ``time`` on, its lane is in its ``state``,
        until the lane's next change. A row that repeats the state its lane is in changes
        nothing; a missing state is a gap (nothing known). A lane's last state runs to ``end``,
        or to the plot's last time. Hovering a state shows every lane's state at the
        pointer's time.

        Args:
            data: A table (Polars, pandas, PyArrow, ...) or a dict of arrays: a row per change.
            time: The column of times the states start.
            state: The column of states.
            lane: The column of lanes (a service, a host); without it, one lane.
            end: When the lanes' last states end (one time); by default they run to the plot's
                last time.
            color: Color by another column, or one color; by default by the state.
            palette: Colors for the states: a palette's name, in order, or a dict of state →
                color (which also sets their order in the legend).
            opacity: 0 to 1.
            text: What to write in each band where it fits: ``True`` (the state), a column or
                a template such as ``"{state} ({reason})"``, or ``None``.
            tooltip: More columns shown when hovering a state, or
                a template of them such as ``"{request} · {bytes:,} B\\n{user}"``
                (Python's format fields; a line break starts a line). Its state, start, end and
                duration always show.
            href: A column of links, or a template of one such as
                ``"https://tracing.example/trace/{trace_id}"``: the card a click leaves on a
                state links to it (http, https and mailto links; others are not shown).
            pattern: Fill the bands with a pattern as well as a color, for print and for
                readers who cannot tell the colors apart: a column (each category gets
                ``"solid"``, ``"hatch"``, ``"dots"``, ``"crosshatch"`` in turn) or one
                pattern for all.
            patterns: For a ``pattern`` column: a dict of value → pattern (the others
                solid), or patterns in order.
            height: The band's height, as a fraction of the lane.
            group: A column of groups (a host, a region, a day): each group gets a header
                lane with its own lanes under it, in the plot's lane order; groups fold.
            hover: Show tooltips for this layer.
            select: Whether its states can be selected (as the rows that start them).
            name: The layer's name; adding a layer with an existing name replaces it.
        """
        tooltip, template = tooltips.split(tooltip)
        data = tables.read_once(data, *_arguments(locals()))
        record = st.build(
            data,
            name=name,
            time=time,
            state=state,
            lane=lane,
            end=end,
            color=color,
            palette=self._palette(palette),
            opacity=opacity,
            text=text if text is not None else False,
            tooltip=tooltip,
            height=height,
            time_unit=self._time_unit,
            hover=hover,
            select=select,
            pattern=pattern,
            patterns=patterns,
        )
        return self._add(record, data, group, template, href)

    @takes_defaults("values")
    @remembered
    def values(
        self,
        data: Any,
        time: str = "time",
        value: str = "value",
        *,
        lane: str | None = None,
        series: str | None = None,
        color: str | None = None,
        palette: PaletteName | Mapping[Any, str] | Sequence[str] | None = None,
        kind: ValuesKind = "line",
        scale: ValuesScale = "lane",
        ylim: tuple[float, float] | Mapping[Any, tuple[float, float]] | None = None,
        width: float = 1.5,
        tooltip: str | Sequence[str] | None = None,
        group: str | None = None,
        hover: bool = True,
        name: str = "values",
    ) -> Self:
        """Add values: a number over time in each lane (CPU, queue length, an error rate),
        drawn as a small chart in the lane's band, behind its events and bars.

        Samples are not events: on the Order scale they take no places of their own, and
        are drawn between the events they fall between. Many samples are fine: each pixel
        column of a line shows the lowest and highest value in it.

        Args:
            data: A table (Polars, pandas, PyArrow, ...) or a dict of arrays: a row per sample.
            time: The column of sample times.
            value: The column of numbers; a missing value is a gap in the line.
            lane: The column of lanes, the same as other layers' to draw the values behind
                their events; without it, a lane named after ``value``.
            series: A column that splits a lane into several lines (p50 and p99, a host).
            color: One color, or a column to color the lines by; by default by ``series``
                (one color per series), else the theme's.
            palette: Colors for the series: a palette's name, in order, or a dict of series →
                color.
            kind: ``"line"``, ``"area"`` (filled below the line) or ``"step"`` (each value
                holds until the next sample: gauges, counters).
            scale: ``"lane"``: each lane from its own lowest to highest value; ``"shared"``:
                all lanes on one range.
            ylim: The range ``(low, high)`` for every lane, e.g. ``(0, 100)`` for percentages,
                or a dict of lane → range.
            width: The line's width in pixels.
            tooltip: Columns shown when hovering a sample, or
                a template of them such as ``"{request} · {bytes:,} B\\n{user}"``
                (Python's format fields; a line break starts a line). Its time and value always
                show.
            group: A column of groups (a host, a region, a day): each group gets a header
                lane with its own lanes under it, in the plot's lane order; groups fold.
            hover: Show the value under the pointer.
            name: The layer's name; adding a layer with an existing name replaces it.
        """
        tooltip, template = tooltips.split(tooltip)
        data = tables.read_once(data, *_arguments(locals()))
        record = vl.build(
            data,
            name=name,
            time=time,
            value=value,
            lane=lane,
            series=series,
            color=color,
            palette=self._palette(palette),
            kind=kind,
            scale=scale,
            ylim=ylim,
            width=width,
            tooltip=tooltip,
            time_unit=self._time_unit,
            hover=hover,
        )
        return self._add(record, data, group, template)

    @takes_defaults("spans")
    @remembered
    def spans(
        self,
        data: Any,
        start: str = "start",
        end: str | None = "end",
        *,
        duration: str | None = None,
        duration_unit: str | None = None,
        id: str = "span_id",
        parent: str = "parent_id",
        lane: str = "name",
        layout: SpanLayout = "waterfall",
        depends: str | None = None,
        color: str | None = None,
        colormap: str | Sequence[str] | None = None,
        clim: Clim | None = None,
        palette: PaletteName | Mapping[Any, str] | Sequence[str] | None = None,
        opacity: float = 1.0,
        text: str | None = None,
        label: BarLabel = "inside",
        tooltip: str | Sequence[str] | None = None,
        href: str | None = None,
        pattern: str | None = None,
        patterns: Mapping[Any, str] | Sequence[str] | None = None,
        expand: Expand = "auto",
        critical_path: bool | None = None,
        durations: bool | None = None,
        height: float | None = None,
        group: str | None = None,
        hover: bool = True,
        select: bool = True,
        name: str = "spans",
    ) -> Self:
        """Add the spans of traces: a waterfall with a lane per span, under its parent span,
        its duration beside it and the critical path of each trace marked. Lanes fold: click
        a span's name. Or, with ``layout="flame"``, a flame chart: a lane per depth, each
        span under its parent and named in its bar, so a deep trace stays compact.

        This is [`intervals`][anytimeline.Timeline.intervals] set up for traces (OpenTelemetry,
        Jaeger, Chrome's trace format): read them with
        [`read_otlp`][anytimeline.otel.read_otlp],
        [`read_jaeger`][anytimeline.jaeger.read_jaeger] or
        [`read_chrome`][anytimeline.chrome.read_chrome], or pass any table with a row per
        span. Events (logs, errors) of the spans go on their lanes with
        ``events(..., lane="span_id")`` (in a waterfall).

        Args:
            data: A table with a row per span.
            start: The column of start times.
            end: The column of end times; or ``end=None`` with ``duration=``.
            duration: A column of durations, or of numbers in ``duration_unit``.
            duration_unit: What one unit of a numeric duration is (``"ms"``, ``"us"``, ...).
            id: The column of span ids, unique in the table.
            parent: The column of parent span ids (missing for the root of a trace).
            lane: The column that names each span: its lane in a waterfall, the text in its
                bar in a flame chart.
            layout: ``"waterfall"``: a lane per span; ``"flame"``: a lane per depth (with
                ``group=``, per group: ``group="trace_id"`` gives each trace its own).
                Spans of a depth that overlap (parallel calls) go to sub-rows.
            depends: A column with, per span, the spans it follows (their ids; a flow in
                Chrome's format): an arrow runs from the end of each to its start.
            color: A column (the service, the status) or one color.
            colormap: For numbers: a colormap name or a list of colors.
            clim: For numbers: color limits ``(low, high)``, or ``"robust"``.
            palette: For categories: a palette's name, colors in order, or a dict of
                value → color.
            opacity: 0 to 1.
            text: Written in each bar where it fits (a column or a template).
            label: Where each bar's text goes: ``"inside"`` (cut with … when long),
                ``"left"`` or ``"right"`` of the bar, ``"above"`` it (where the lane has room
                over the bar), or ``"auto"``: inside when it fits whole, else right of the bar
                when there is room before the next one. Milestones' text goes beside them.
            tooltip: Columns shown when hovering a span, or a template of them such as
                ``"{name} ({status})"`` (Python's format fields).
            href: A column of links, or a template of one such as
                ``"https://tracing.example/trace/{trace_id}"``: the card a click leaves on a
                span links to it (http, https and mailto links; others are not shown).
            pattern: Fill the bars with a pattern as well as a color: a column (each
                category gets ``"solid"``, ``"hatch"``, ``"dots"``, ``"crosshatch"`` in turn)
                or one pattern for all.
            patterns: For a ``pattern`` column: a dict of value → pattern (the others
                solid), or patterns in order.
            expand: The levels shown at first (1: the roots only), ``"all"``, or ``"auto"``:
                as many as keep about 200 lanes.
            critical_path: Mark the critical path of each trace (default: in a waterfall).
            durations: Write each span's duration right of it (default: in a waterfall).
            height: The bars' height, as a fraction of the lane (default 0.6 in a waterfall,
                0.9 in a flame chart).
            group: A column of groups (a host, a region, a day): each group gets a header
                lane with its own lanes under it, in the plot's lane order; groups fold.
            hover: Show tooltips for this layer.
            select: Whether its spans can be selected.
            name: The layer's name.
        """
        if layout not in get_args(SpanLayout):
            raise ValueError(f"layout must be one of {get_args(SpanLayout)}, got {layout!r}")
        flame = layout == "flame"
        if flame:
            # the lanes are depths: the span's name goes in its bar and its tooltip
            text = text if text is not None else lane
            if not (isinstance(tooltip, str) and "{" in tooltip):  # a template: as written
                tips = _columns(tooltip, "tooltip") or []
                tooltip = tips if lane in tips else [lane, *tips]
        return self._intervals(
            data,
            flame=flame,
            start=start,
            end=end,
            duration=duration,
            duration_unit=duration_unit,
            id=id,
            parent=parent,
            lane=lane,
            depends=depends,
            color=color,
            colormap=colormap,
            clim=clim,
            palette=palette,
            opacity=opacity,
            text=text,
            label=label,
            tooltip=tooltip,
            href=href,
            pattern=pattern,
            patterns=patterns,
            progress=None,
            expand=expand,
            critical_path=not flame if critical_path is None else critical_path,
            durations=not flame if durations is None else durations,
            overlap="pack" if flame else "overlay",
            height=height if height is not None else 0.9 if flame else 0.6,
            group=group,
            hover=hover,
            select=select,
            name=name,
        )

    def _palette(self, given: Any) -> Any:
        """A layer's palette: its own, else the theme's."""
        return given if given is not None else self.theme.layer_palette

    def _colormap(self, given: Any) -> Any:
        """A layer's colormap: its own, else the theme's."""
        return given if given is not None else self.theme.layer_colormap

    def _add(
        self,
        record: Any,
        data: Any,
        group: str | None,
        template: str | None = None,
        href: str | None = None,
    ) -> Self:
        """Add (or replace) a layer, its rows' groups read from ``data``, its tooltip's
        template and its link; the plot keeps the old layers when the new one does not
        fit."""
        record.tooltip_template = template
        if href is not None:
            if not isinstance(href, str):
                raise TypeError(f"href takes a column or a template, got {href!r}")
            if len(record.rows):  # a column or template that names no column fails here
                common.texts(data, href, record.rows[:1])
        record.href = href
        if group is not None:
            table = tables.frame(data)
            tables.check(table, [group])
            groups = tables.column(table, group)[record.rows].astype(object)
            groups[tables.is_missing(groups)] = grouping.MISSING
            record.lane_groups = groups
            record.lane_group_declared = tables.categories(table, group)
        old, old_tables = dict(self._layers), dict(self._tables)
        self._layers[record.name] = record
        self._tables[record.name] = data
        try:
            self._update_spec()
        except Exception:
            self._layers, self._tables = old, old_tables
            raise
        return self

    def annotate(
        self,
        start: Any,
        end: Any = None,
        text: str = "",
        *,
        lane: Any = None,
        color: str | None = None,
    ) -> Self:
        """Add an [`Annotation`][anytimeline.Annotation] to [`notes`][anytimeline.Timeline.notes]:
        a note on a time range (or, without ``end``, at a time), over one lane or all of
        them. A note at one time across all lanes is a line from top to bottom, such as now
        or a deadline. In the plot, the key ``a`` and then a drag over a range (or a click
        at a time) adds one too.

        Args:
            start: Where it starts: a time of the data's kind (datetime, ISO text, duration
                or number), or an [`Edge`][anytimeline.Edge]: then it stays on that mark.
            end: Where it ends (a time or an edge); ``None``: a note at one time.
            text: Written at its top.
            lane: The lane it is in (a lane's name); ``None``: across all lanes.
            color: Its color (default: the accent color; a line across all lanes: red,
                the theme's color for a limit passed).
        """
        return self._add_note(Annotation(start, end, text, lane, color))

    def connect(
        self,
        a: int | tuple[str, int] | Edge,
        b: int | tuple[str, int] | Edge,
        text: str = "",
        *,
        color: str | None = None,
    ) -> Self:
        """Add a [`Connection`][anytimeline.Connection] to [`notes`][anytimeline.Timeline.notes]:
        an arrow from ``a`` to ``b``, with ``text`` at its middle. In the plot, the key
        ``c`` on one mark and then on another adds one too.

        ```python
        plot.connect(3, 4)                         # from row 3's end to row 4's start
        plot.connect(atl.start(3), atl.start(4))   # start to start
        ```

        Args:
            a: Where it starts: an [`Edge`][anytimeline.Edge], or a mark (a row of the
                plot's one layer, or ``(layer, row)``): its end.
            b: Where it points to: an edge, or a mark: its start.
            text: Written at its middle.
            color: Its color (default: the accent color).
        """
        ends = [
            e if isinstance(e, Edge | tuple) else Edge(e, side)
            for e, side in ((a, "end"), (b, "start"))
        ]
        return self._add_note(Connection(ends[0], ends[1], text, color))

    @takes_defaults("measure")
    def measure(
        self,
        a: Any,
        b: Any,
        text: str | None = None,
        *,
        lane: Any = None,
        color: str | None = None,
        at: MeasurePlace | ValueAt = "auto",
        level: int | None = None,
        nudge: float = 0.0,
        label: MeasureLabel = "auto",
        ends: MeasureEnds = "arrows",
        extend: MeasureExtend = "mark",
        limit: Any = None,
        kind: MeasureKind = "time",
    ) -> Self:
        """Add a [`Measure`][anytimeline.Measure] to [`notes`][anytimeline.Timeline.notes]:
        the time from ``a`` to ``b``, drawn as a dimension line with the time at its middle.
        An end is a mark's start or end (an [`Edge`][anytimeline.Edge], made by
        [`start`][anytimeline.start] or [`end`][anytimeline.end]) or a time. Between two
        samples of a values layer it shows the change in value too (ΔY).
        [`measured`][anytimeline.Timeline.measured] gives the times as a table. In the plot,
        the Measure tool, or the key ``m`` on one mark and then on another, adds one too.

        ```python
        import anytimeline as atl

        plot.measure(atl.end(12), atl.start(40))     # the gap between two marks
        plot.measure(atl.start(12), atl.end(12))     # one bar's own length
        plot.measure(atl.start(3, "db"), atl.start(4, "db"))  # start to start, layer "db"
        plot.measure("2026-10-28T10:00:00.250", atl.start(40))  # a time to a mark
        plot.measure(t0, t1, "budget: {time}")       # two times, with its own text
        plot.measure(atl.start(8, "cpu"), atl.start(20, "cpu"))  # two samples: time and ΔY
        plot.measure(atl.end(12), atl.start(40), at="middle")  # through the lane's middle
        plot.measure(t0, t1, "freeze", at="header")  # in a band above the lanes
        plot.measure(atl.end(3), atl.start(9), level=0)  # always nearest the marks
        plot.measure(a, b, "{b.service} waited {time:ms}")  # a column of b's row, in ms
        plot.measure(a, b, label="above", ends="ticks", extend="lanes")
        ```

        Measures that overlap in time stack in levels. The levels are laid out in time, so
        zooming and panning never move a measure; a label that has no room is shown when the
        measure is hovered or selected.

        Args:
            a: Where it starts: an edge, or a time of the data's kind (datetime, ISO text,
                duration or number). A plain number is a time, never a row.
            b: Where it ends: an edge or a time.
            text: Written at its middle; ``None``: the time between (and the change in
                value between two samples). Fields in it: ``{time}`` the time between,
                ``{events}`` the number of events between in the order, ``{change}`` the
                change in value, ``{rate}`` that change per unit of time, ``{a}`` and
                ``{b}`` the ends' times, and ``{a.col}``, ``{b.col}`` a column of the row of
                an end that is a mark. A field takes a format after a colon: ``{time:ms}``
                a unit (``ns``, ``us``, ``ms``, ``s``, ``min``, ``h``, ``d``), ``{time:.2}``
                the digits (3 by default), ``{change:+.2f}`` a number's format as in Python
                (a sign, ``,``, digits, ``f``, ``e``, ``%`` or ``g``); a column takes
                Python's own (``{a.start:%H:%M}``).
            lane: The lane it is drawn in (a lane's name); ``None``: the upper of its ends'
                lanes, or (two times) the header.
            color: Its color (default: the accent color).
            at: Where its line goes: ``"auto"`` (the top of its lane; levels the lane cannot
                hold continue in the header), ``"top"``, ``"middle"``, ``"bottom"``,
                ``"between"`` (the border under its lane), ``"header"`` or ``"footer"`` (a
                band above or below the lanes, which takes room only when used), or
                [`atl.value(v)`][anytimeline.value]: at value ``v`` on a values layer.
            level: Its level, 0 nearest the edge its place stacks from (the top of the lane
                for ``"top"``, the bottom for ``"bottom"``); ``None``: the first free one.
                Measures without a level are laid out around those with one.
            nudge: Pixels to move its line down (up when negative) after the layout, to
                fine-tune a picture.
            label: Where its text goes: ``"auto"`` (on the line where it fits, else beside
                it where there is room, else only when hovered), ``"on"`` (on the line
                always), ``"above"``, ``"below"`` (on the other side where it would be cut
                off at the plot's edge), ``"start"`` (before its earlier end), ``"end"`` (after
                its later end), ``"hover"`` (only when hovered or selected).
            ends: What its line ends in: ``"arrows"``, ``"ticks"`` (oblique strokes, as in
                a drawing), ``"dots"`` or ``"none"``.
            extend: Its extension lines: ``"mark"`` (from each end's mark up or down to the
                line), ``"lanes"`` (through every lane, like an oscilloscope's cursors) or
                ``"none"``.
            limit: A budget: longer than this, the measure is drawn in the "over" color
                (red), and ``measured`` has ``over`` true. A duration (``"200ms"``,
                ``"1.5 h"``, a timedelta); on a plot of numbers, a number.
            kind: Between two samples of one values layer: ``"time"`` (the time, with the
                change in its text), ``"value"`` (the change: a vertical dimension line
                beside the later sample; ``level=`` moves it a step further right) or
                ``"both"`` (an L: the time along, the change up), as a stock chart's x, y
                and xy measures. ``at=`` and ``nudge=`` are for ``"time"``.

        Defaults for these (all but ``a``, ``b`` and ``kind``) can be set once with
        [`set_defaults`][anytimeline.set_defaults]``(measure={...})``. Many measures at
        once: [`measure_each`][anytimeline.Timeline.measure_each],
        [`measure_gaps`][anytimeline.Timeline.measure_gaps],
        [`measure_chain`][anytimeline.Timeline.measure_chain] and
        [`measure_from`][anytimeline.Timeline.measure_from].
        """
        return self._add_note(
            Measure(
                a, b, text, lane, color, at=at, level=level, nudge=nudge,
                label=label, ends=ends, extend=extend, limit=limit, kind=kind,
            )
        )  # fmt: skip

    @takes_defaults("measure", also=True)
    def measure_each(
        self,
        layer: str | None = None,
        *,
        rows: Any = None,
        text: str | None = None,
        color: str | None = None,
        at: MeasurePlace | ValueAt = "auto",
        level: int | None = None,
        nudge: float = 0.0,
        label: MeasureLabel = "auto",
        ends: MeasureEnds = "arrows",
        extend: MeasureExtend = "mark",
        limit: Any = None,
    ) -> Self:
        """Measure each bar of an intervals layer, from its start to its end: one note, a
        [`MeasureEach`][anytimeline.MeasureEach], worked out again when the data changes
        ([`update`][anytimeline.Timeline.update]). It is the key ``m`` on many bars at once.

        ```python
        plot.measure_each("jobs", limit="2h")              # every job; red when over 2 h
        plot.measure_each("jobs", rows=plot.selection["jobs"], text="{a.job}: {time:min}")
        ```

        Args:
            layer: The intervals layer; may be left out when the plot has one layer.
            rows: Rows of its table to measure (``plot.selection["jobs"]``, a list of
                ints, or a mask of booleans); ``None``: all. Milestones have no length and
                are left out.

        The others are those of [`measure`][anytimeline.Timeline.measure], for each of its
        measures: ``{a.col}`` is a column of the bar's row. Its measures go in their bars'
        lanes; [`measured`][anytimeline.Timeline.measured] has a row for each (``part``).
        """
        return self._add_note(
            MeasureEach(
                layer, rows, text=text, color=color, at=at, level=level, nudge=nudge,
                label=label, ends=ends, extend=extend, limit=limit,
            )
        )  # fmt: skip

    @takes_defaults("measure", also=True)
    def measure_gaps(
        self,
        layer: str | None = None,
        *,
        by: str | None = None,
        min: Any = None,
        max: Any = None,
        text: str | None = None,
        color: str | None = None,
        at: MeasurePlace | ValueAt = "auto",
        level: int | None = None,
        nudge: float = 0.0,
        label: MeasureLabel = "auto",
        ends: MeasureEnds = "arrows",
        extend: MeasureExtend = "mark",
        limit: Any = None,
    ) -> Self:
        """Measure each gap between the marks of a layer: from the end of the marks so far
        to the start of the next one, in each lane or in each group of ``by``. Marks that
        overlap have no gap between them. One note, a
        [`MeasureGaps`][anytimeline.MeasureGaps], worked out again when the data changes.

        ```python
        plot.measure_gaps("jobs")                          # idle time on each machine
        plot.measure_gaps("events", by="request", min="50ms")  # waits within a request
        plot.measure_gaps(max="5min", limit="1min")        # short gaps; red over a minute
        ```

        Args:
            layer: The events or intervals layer; may be left out when the plot has one.
            by: A column of its table: the gaps within each of its values; ``None``: within
                each lane.
            min: Gaps shorter than this are left out: a duration (``"50ms"``, a
                timedelta; on a plot of numbers, a number). ``None``: only gaps of no time.
            max: Gaps longer than this are left out.

        The others are those of [`measure`][anytimeline.Timeline.measure], for each gap:
        ``{a.col}`` is a column of the row before it, ``{b.col}`` of the one after.
        """
        return self._add_note(
            MeasureGaps(
                layer, by, min, max, text=text, color=color, at=at, level=level,
                nudge=nudge, label=label, ends=ends, extend=extend, limit=limit,
            )
        )  # fmt: skip

    @takes_defaults("measure", also=True)
    def measure_chain(
        self,
        through: Sequence[Any],
        *,
        text: str | None = None,
        lane: Any = None,
        color: str | None = None,
        at: MeasurePlace | ValueAt = "auto",
        level: int | None = None,
        nudge: float = 0.0,
        label: MeasureLabel = "auto",
        ends: MeasureEnds = "arrows",
        extend: MeasureExtend = "mark",
        limit: Any = None,
        kind: MeasureKind = "time",
    ) -> Self:
        """Measure from each end to the next, all on one level: continued dimensions, as a
        drawing gives A to B to C. One note, a [`MeasureChain`][anytimeline.MeasureChain].

        ```python
        plot.measure_chain([atl.start(1), atl.end(1), atl.end(4), atl.end(9)])
        plot.measure_chain([t0, t1, t2], text="{time:ms}", at="header")
        ```

        Args:
            through: Its ends in turn, two or more: edges ([`atl.start`][anytimeline.start],
                [`atl.end`][anytimeline.end]) or times.
            lane: The lane its measures are drawn in; ``None``: the upper of all its ends'
                lanes, so they share a row.

        The others are those of [`measure`][anytimeline.Timeline.measure], for each of its
        measures. ``limit`` is for each one, not for the whole chain; with samples as its
        ends, ``kind="value"`` measures each step's change.
        """
        return self._add_note(
            MeasureChain(
                tuple(through), text=text, lane=lane, color=color, at=at, level=level,
                nudge=nudge, label=label, ends=ends, extend=extend, limit=limit,
                kind=kind,
            )
        )  # fmt: skip

    @takes_defaults("measure", also=True)
    def measure_from(
        self,
        origin: Any,
        to: Sequence[Any],
        *,
        text: str | None = None,
        lane: Any = None,
        color: str | None = None,
        at: MeasurePlace | ValueAt = "auto",
        level: int | None = None,
        nudge: float = 0.0,
        label: MeasureLabel = "auto",
        ends: MeasureEnds = "arrows",
        extend: MeasureExtend = "mark",
        limit: Any = None,
        kind: MeasureKind = "time",
    ) -> Self:
        """Measure from one origin to each of several ends, stacked a level apart with the
        shortest nearest the marks: baseline dimensions, as a drawing gives them. One note, a
        [`MeasureFrom`][anytimeline.MeasureFrom].

        ```python
        plot.measure_from(atl.start(0), [atl.end(3), atl.end(7), atl.end(12)])
        plot.measure_from(deploy_time, [atl.start(5), atl.start(9)], limit="10min")
        ```

        Args:
            origin: Where each measure starts: an edge or a time.
            to: Where each ends, one or more: edges or times.
            lane: The lane its measures are drawn in; ``None``: the upper of all its ends'
                lanes, so they share a row.

        The others are those of [`measure`][anytimeline.Timeline.measure], for each of its
        measures; ``level`` is the shortest one's, the others above it.
        """
        return self._add_note(
            MeasureFrom(
                origin, tuple(to), text=text, lane=lane, color=color, at=at, level=level,
                nudge=nudge, label=label, ends=ends, extend=extend, limit=limit,
                kind=kind,
            )
        )  # fmt: skip

    def _add_note(self, note: Note) -> Self:
        if self._layers:
            notelist.check(self._note_context(), note)  # an unknown row or lane raises here
        self.notes = [*self.notes, note]
        return self

    @property
    def measured(self) -> Any:
        """The [`Measure`][anytimeline.Measure]s in [`notes`][anytimeline.Timeline.notes] as a
        table of the type plotted (Polars, PyArrow, pandas, or a dict of arrays), a row per
        measure, also those made in the plot:

        - ``note``: its index in ``plot.notes``; ``text``: its own text (None: the time);
        - ``a``, ``b``: its ends' times, of the data's kind (in the plot's time zone);
        - ``time``: ``b - a``, a duration (numbers on a plot of numbers); negative when ``b``
          is before ``a``;
        - ``events``: how many events (and bars' starts and ends) lie between the ends in the
          order;
        - ``a_value``, ``b_value``: the value of an end that is a sample of a values layer
          (NaN for others); ``change``: ``b_value - a_value`` when both ends are samples of
          one layer;
        - ``a_layer``, ``a_row``, ``a_side`` and the same for ``b``: the mark of an end that
          is an edge (``None``, -1 and ``None`` for a time);
        - ``kind``: what it measures (``"time"``, ``"value"`` or ``"both"``);
        - ``at``: where its line goes (``"value"`` for [`atl.value`][anytimeline.value]);
          ``lane``: the lane it was given (``None``: its ends'); ``level``: the level it was
          given (-1: the first free one).

        Measures whose marks the plot no longer has are left out. Of a plot of several
        layers, the table is of the type of the first layer's table.
        """
        like = next(iter(self._tables.values()), {})
        return notelist.table(self._note_context(), self.notes, like)

    def update(self, name: str, /, **changes: Any) -> Self:
        """Change a layer: call its method again with its last arguments and ``changes``.

        ```python
        plot.events(log, lane="service", color="status")
        plot.update("events", color="latency", colormap="viridis")
        plot.update("events", data=newer_log)  # the same layer of other rows
        ```

        Every rule of a call holds: the layer keeps its place and name, and an argument it
        does not take raises (the layer stays as it was). Without ``data=`` it draws the
        table it has, as read the first time (a lazy query does not run again).

        Args:
            name: The layer's name.
            **changes: Arguments of the layer's method, and ``data`` for another table.
        """
        if name not in self._calls:
            raise NotFoundError(f"no layer {name!r}; layers: {self.layers}")
        if "name" in changes:
            raise TypeError("a layer keeps its name: remove it and add it again to rename it")
        method, given = self._calls[name]
        data = changes.pop("data", self._tables[name])
        getattr(self, method)(data, **{**given, **changes, "name": name})
        return self

    def arguments(self, name: str) -> dict[str, Any]:
        """The arguments a layer was made with that differ from its method's own defaults
        (also those taken from [`set_defaults`][anytimeline.set_defaults]), without the
        table: ``{"lane": "service", "color": "status"}``."""
        if name not in self._calls:
            raise NotFoundError(f"no layer {name!r}; layers: {self.layers}")
        method, given = self._calls[name]
        return changed(method, given)

    @property
    def layers(self) -> list[str]:
        """The layers' names, in drawing order."""
        return list(self._layers)

    def remove(self, name: str) -> Self:
        """Remove a layer."""
        if name not in self._layers:
            raise NotFoundError(f"no layer {name!r}; layers: {self.layers}")
        del self._layers[name]
        del self._tables[name]
        self._calls.pop(name, None)
        self.selection = {k: v for k, v in self.selection.items() if k != name}
        self._update_spec()
        return self

    def clear(self) -> Self:
        """Remove every layer."""
        self._layers.clear()
        self._tables.clear()
        self._calls.clear()
        self.selection = {}
        self._update_spec()
        return self

    # ------------------------------------------------------------------ the view

    @property
    def view(self) -> View:
        """What the plot shows: a [`View`][anytimeline.View] with its ``start`` and ``end``
        (the time range in sight, as the data's kind: datetime64, timedelta64 or numbers)
        and its ``lanes`` (the lanes in sight, top to bottom). It follows zooming, panning
        and scrolling in the plot.

        Set it to show that view: ``plot.view = View("2026-10-12T08:30", "2026-10-12T08:45")``
        zooms to a quarter of an hour; ``View(lanes=["db"])`` scrolls the lane ``db`` to the
        top; ``plot.view = None`` shows the whole timeline from the top. A view read from one
        plot shows the same in another: ``plot_b.view = plot_a.view``.

        Before the plot is shown, or with ``display="html"``, it is the view set last.
        """
        shown = self._view_shown
        if shown is None:
            return self._view
        t0, t1 = shown["range"]
        if self._base is not None:
            t0, t1 = self._base.to_value(t0), self._base.to_value(t1)
        return View(t0, t1, tuple(shown["lanes"]) if shown.get("lanes") is not None else None)

    @view.setter
    def view(self, value: View | None) -> None:
        if value is None:
            value = View()
        if not isinstance(value, View):
            raise TypeError(f"view must be a View or None, got {type(value).__name__}")
        names = [str(n) for n in self._spec.get("lanes", {}).get("names", [])]
        missing = [n for n in value.lanes or () if n not in names]
        if missing:
            raise ValueError(f"no lane {missing[0]!r} in the plot; lanes: {names}")
        rng = None
        if value.start is not None or value.end is not None:
            lo, hi = self._spec["time"]["extent"]
            t0 = self._ticks(value.start) if value.start is not None else float(lo)
            t1 = self._ticks(value.end) if value.end is not None else float(hi)
            if not t1 > t0:
                raise ValueError("the view's end must be after its start")
            rng = [t0, t1]
        self._view = value
        self._view_shown = None
        # the lane at the top: the first not pinned (pinned lanes stay above it)
        seen = [n for n in value.lanes or () if n not in self.pinned]
        lanes = seen[0] if seen else None
        self._zoom = {"n": int(self._zoom.get("n", 0)) + 1, "range": rng, "lanes": lanes}

    def zoom_to(self, start: Any, end: Any) -> Self:
        """Show the time range from ``start`` to ``end`` (datetimes, ISO strings, durations or
        numbers, as the data); the lanes in sight stay. Setting
        [`view`][anytimeline.Timeline.view] does this and more."""
        t0, t1 = self._ticks(start), self._ticks(end)
        if not t1 > t0:
            raise ValueError("end must be after start")
        self._view = View(start, end, self._view.lanes)
        self._view_shown = None
        self._zoom = {"n": int(self._zoom.get("n", 0)) + 1, "range": [t0, t1]}
        return self

    def _ticks(self, value: Any) -> float:
        if self._base is None:
            if not self._layers:
                raise ValueError("the view needs layers")
            if isinstance(value, int | float) and not isinstance(value, bool):
                return float(value)  # a plot of order only: positions
            raise TypeError(f"a plot without times takes positions (numbers), got {value!r}")
        return self._base.to_ticks(value)

    def _shown(self, content: Mapping[str, Any]) -> None:
        """What the browser reports it shows (``{"type": "view"}``)."""
        r = content.get("range")
        if not (isinstance(r, list) and len(r) == 2):
            return
        lanes = content.get("lanes")
        was = self._view_shown
        self._view_shown = {
            "range": (float(r[0]), float(r[1])),
            "lanes": [str(n) for n in lanes] if isinstance(lanes, list) else None,
        }
        folds = content.get("open")
        if isinstance(folds, list):
            self._folds_shown = [bool(o) for o in folds]
        if self._handlers["view"] and self._view_shown != was:
            _call_each(self._handlers["view"], self.view)

    @property
    def dev(self) -> Dev:
        """For developers of anytimeline: what the browser measured, and a benchmark; see
        [`Dev`][anytimeline.plot.Dev]."""
        return Dev(self)

    # ------------------------------------------------------------------ spec

    def _make(self, *, levels: bool = True, windows: bool = True) -> scene.Scene:
        if self.lanes.label and self._tables:
            have = {c for t in self._tables.values() for c in tables.column_names(tables.frame(t))}
            missing = [
                f
                for _, f, _, _ in string.Formatter().parse(self.lanes.label)
                if f and f not in have
            ]
            if missing:
                raise ValueError(
                    f"Lanes' label names columns no layer has: {missing}; they have {sorted(have)}"
                )
        return scene.make(
            self._layers,
            align=self.align,
            timezone=self.timezone,
            lane_order=self.lane_order,
            sort=self.sort,
            group_order=self.group_order,
            lane_names=self.lane_names,
            hidden=self.hidden,
            shown=self.shown,
            levels=levels,
            windows=windows,
            lane_label=self._lane_label if self.lanes.label else None,
            skip=self.skip,
            fold=self.fold,
        )

    def _lane_label(self, layer: str, row: int) -> str:
        """A lane's name by Lanes.label, from a row of a layer's table."""
        template = self.lanes.label or ""
        values = tables.row_values(self._tables[layer], row)
        return tooltips.fill(template, values)

    def _update_spec(self) -> None:
        made = self._make()
        self._page = None
        self._base, self._laid, self._ranks = made.base, made.laid, made.ranks
        self._scene = made
        self._buffers = made.buffers
        self._window_buffers.clear()
        self._tooltip_cache.clear()
        self._marks = self._marks_of(self.selection)
        self._marked = self._marked_of(self._marks)
        self._summary = self._panel(self.selection)
        self._findable = None
        self._snappable = None
        self._notes = self._notes_of()
        made.spec["time"]["axis"] = self._axis_spec(made.base, made.spec["time"])
        made.spec["time"]["zoom"] = self._zoom_spec(made.base)
        made.spec["time"]["ranges"] = self._ranges_spec(made.base)
        made.spec["time"]["shade"] = shading.spec(self.shade, made.base)
        made.spec["time"]["now"] = clock.spec(self.now, self.follow, made.base)
        made.spec["lanes"]["layout"] = self.lanes.to_spec(made.spec["lanes"]["names"])
        self._spec = made.spec
        self._description = self.alt or describe.describe(self)  # of the new spec

    # ------------------------------------------------------------------ pages

    def save_html(self, path: str | PathLike[str], *, title: str | None = None) -> Path:
        """Write the plot to one HTML file that opens in any browser, without Python or a
        network: its data, the drawing code and the styles are all in the file. Pan, zoom,
        hover (with the ``tooltip`` columns), Time / Order, folding and full screen work;
        selecting does not (it needs Python). For the HTML as text, see
        [`to_html`][anytimeline.Timeline.to_html].

        Args:
            path: The file to write (``.html``).
            title: The page's title; by default the plot's title.

        Returns:
            The path written.
        """
        return page.save_html(path, self, title=title)

    def to_html(
        self, *, title: str | None = None, full_html: bool = True, script: bool = True
    ) -> str:
        """The plot as interactive HTML that works without Python: the page
        [`save_html`][anytimeline.Timeline.save_html] writes, as text.

        Return it from a web app, put it in a report, or hand it to a component that shows
        HTML, such as Streamlit's ``components.html(plot.to_html(), height=500)``. With
        ``full_html=False`` it is an element for a page of your own (a template's
        ``{{ plot | safe }}``): the plot's styles, data and drawing code. A page can hold any
        number of them, and runs the drawing code once. With ``script=False`` as well it is
        the plot alone (its data, about 250 KB less): put
        [`html_script()`][anytimeline.html_script] in the page once, for all its plots.

        Args:
            title: The page's title (``full_html`` only); by default the plot's title.
            full_html: ``True``: a whole page, from ``<!doctype html>``. ``False``: an element
                to put in a page's ``<body>``; the plot takes the width of the element it is
                in.
            script: With ``full_html=False``: ``False`` leaves out the styles and the drawing
                code, which [`html_script()`][anytimeline.html_script] then brings once.

        Returns:
            The HTML.
        """
        if not full_html:
            if title is not None:
                raise ValueError("title is the page's title: it needs full_html=True")
            if not script:
                note = "put anytimeline.html_script() in the page once to draw this plot."
                return page.fragment(self, note, script=False)
            return page.fragment(self, "this plot is drawn by JavaScript, which did not run here.")
        if not script:
            raise ValueError(
                "a whole page needs its drawing code: script=False needs full_html=False"
            )
        return page.page([self], title)

    def _repr_mimebundle_(self, **kwargs: Any) -> Any:
        if self.display == "html":
            self._warn_if_large()
            return {"text/plain": repr(self), "text/html": self._notebook_html()}
        bundle = self.widget._repr_mimebundle_(**kwargs)
        if bundle is None:
            return None
        data = bundle[0] if isinstance(bundle, tuple) else bundle  # anywidget: (data, metadata)
        # what a notebook shows where the widget cannot be drawn (exported, or opened without
        # its kernel): say how to get the plot there
        data["text/plain"] = (
            f"{self!r}: an interactive plot. An exported or reopened notebook shows it when "
            'it is shown with display="html".'
        )
        return bundle

    def _display_(self) -> Any:
        """What marimo shows: the widget, or with ``display="html"`` the page, in a frame (its
        script runs only there), as high as ``height`` (else 480 px)."""
        import marimo as mo

        if self.display == "html":
            self._warn_if_large()
            return mo.iframe(self.to_html(), height=f"{self.height or 480}px")
        return mo.ui.anywidget(self.widget)

    def __repr__(self) -> str:
        parts = []
        for name, rec in self._layers.items():
            kind = {"EventsRecord": "events", "ValuesRecord": "samples"}.get(
                type(rec).__name__, "bars"
            )
            parts.append(f"{name}: {len(rec.rows):,} {kind}")
        return f"Timeline({'; '.join(parts) or 'no layers'})"

    def _page_data(self) -> tuple[dict[str, Any], dict[str, bytes]]:
        """The spec and buffers a page holds: those the widget gets; for a plot with layers
        sent as levels, every event when they come to at most ``page.FULL_BYTES``, else the
        levels alone (a page has no Python to send windows)."""
        if self._page is None:
            if self._scene is None or not self._scene.detail:
                spec, buffers = self._spec, self._buffers
            else:
                # (a page's layout sets the layers' order of rows: the widget's is put back)
                perms = {name: rec.perm for name, rec in self._layers.items()}
                full = self._scene.full_bytes() <= page.FULL_BYTES
                made = self._make(levels=False) if full else self._make(windows=False)
                self._page = scene.with_table_rows(made.spec, made.buffers, self._layers)
                for name, perm in perms.items():
                    self._layers[name].perm = perm
                return self._page
            self._page = scene.with_table_rows(spec, buffers, self._layers)
        return self._page

    def _warn_if_large(self) -> None:
        size = sum(len(b) for b in self._page_data()[1].values())
        if size > page.HTML_WARN_BYTES:
            warnings.warn(
                f"this plot's data is {size / 1e6:.0f} MB, and with display='html' the "
                "notebook file holds all of it; show it as a widget (display='widget') or "
                "save it with save_html",
                stacklevel=3,
            )

    def _notebook_html(self) -> str:
        """The plot as a notebook output (``display="html"``): a fragment whose note says how
        to let its script run."""
        return page.fragment(
            self,
            "this plot is drawn by JavaScript, which did not run here. In JupyterLab, trust "
            "the notebook: Trust Notebook in the command palette.",
        )

    def _embed_html(self) -> str:
        """The plot for a page that loads ``standalone.js`` once (the documentation)."""
        return page.embed(self)

    # ------------------------------------------------------------------ linking

    def link(self, *others: Timeline, align: Align = "time") -> Self:
        """Link this plot with others: zooming or panning one moves the others to the same
        time, the pointer's time shows as a line in all of them, and their lane names and
        legends take the same width, so their time axes line up when they are shown one
        above the other.

        Linking happens in the browser: it works between plots in a notebook, in a page from
        [`save_html`][anytimeline.save_html], and in documentation.

        Args:
            others: The plots to link with; plots linked with them already stay linked.
            align: ``"time"``: the same times line up; ``"start"``: each plot's first time
                lines up, so plots of different periods (two traces, this week and last)
                compare from their start.
        """
        one_of(ALIGNS)(align, "align")
        for other in others:
            if not isinstance(other, Timeline):
                raise TypeError(f"link takes plots, got {type(other).__name__}")
        members = {id(p): p for p in (self, *others)}
        for plot in list(members.values()):
            for other in plot.linked:
                members.setdefault(id(other), other)
        group = next((p._link["group"] for p in members.values() if p._link), None)
        group = group or f"atl-{uuid.uuid4().hex[:12]}"
        for plot in members.values():
            old = plot._link.get("group")
            if old and old != group:
                _LINKS.get(old, weakref.WeakSet()).discard(plot)
            _LINKS.setdefault(group, weakref.WeakSet()).add(plot)
            plot._link = {"group": group, "align": align}
        return self

    def unlink(self) -> Self:
        """Leave the group of linked plots (the others stay linked)."""
        group = self._link.get("group")
        if group:
            _LINKS.get(group, weakref.WeakSet()).discard(self)
        self._link = {}
        return self

    @property
    def linked(self) -> list[Timeline]:
        """The other plots this one is linked with."""
        group = self._link.get("group")
        return [p for p in _LINKS.get(group, ()) if p is not self] if group else []

    # ------------------------------------------------------------------ pictures

    def save_image(
        self,
        path: str | PathLike[str],
        *,
        width: int = 960,
        height: int | None = None,
        view: View | None = None,
        theme: ThemeName | Theme | None = None,
        scale: float = 2,
    ) -> Path:
        """Save a picture of the plot, drawn in Python: no browser, notebook or widget is
        needed, so it works in scripts, tests and CI. ``.svg`` gives an SVG that slides
        (PowerPoint, Keynote, Google Slides) import as shapes and text; ``.png`` needs the
        optional ``resvg-py`` (``pip install 'anytimeline[png]'``).

        The picture is the plot as the browser draws it at that size and view: the lanes,
        axis, marks, text, markers, annotations, legend and title, and the selection. Layers
        sent as levels show their bins, or their marks when the view is narrow enough.
        Folded lanes are folded as the plot starts; story timelines' text goes beside the
        marks.

        Args:
            path: The file to write: ``.svg`` or ``.png``.
            width: Its width in pixels.
            height: Its height in pixels; None: the plot's ``height`` (0: tall enough for
                every lane).
            view: What to show (a [`View`][anytimeline.View]); None: the plot's
                [`view`][anytimeline.Timeline.view], as shown or set last.
            theme: None: the plot's [`theme`][anytimeline.Timeline.theme] (light when it
                follows the notebook); ``"light"`` or ``"dark"``: the plot's theme in that
                scheme; another theme's name or a [`Theme`][anytimeline.Theme]: that one.
            scale: For a PNG, pixels per pixel of the plot (2: sharp on a high-resolution
                screen or a slide).

        Returns:
            The path written.
        """
        target = Path(path)
        image.save(self, target, width=width, height=height, view=view, theme=theme, scale=scale)
        return target

    def to_svg(
        self,
        *,
        width: int = 960,
        height: int | None = None,
        view: View | None = None,
        theme: ThemeName | Theme | None = None,
    ) -> str:
        """The picture [`save_image`][anytimeline.Timeline.save_image] saves, as SVG text."""
        return image.svg(self, width=width, height=height, view=view, theme=theme)

    def save_png(self, path: str | PathLike[str]) -> None:
        """Save the plot as a PNG, as it is shown in the notebook (its view, zoom and folded
        lanes; title and legend; at twice the screen's resolution). To draw it without a
        browser, see [`save_image`][anytimeline.Timeline.save_image].

        The picture is drawn in the browser, so the plot must be on screen, and the file is
        written when the browser sends it: in Jupyter right after the cell has run, not
        during it. The toolbar's Export menu (key ``e``) copies, downloads or saves the same
        picture.

        Args:
            path: The file to write (``.png``).
        """
        if self._widget is None:
            raise RuntimeError("save_png draws the plot in the browser: show the plot first")
        self._snapshots += 1
        self._snapshot_paths[str(self._snapshots)] = Path(path)
        self._send({"type": "snapshot", "request": str(self._snapshots)})

    def _figure(self, content: Mapping[str, Any]) -> str:
        """The SVG of what a view of the plot shows (``{"type": "figure"}``, the Export menu):
        its size, time range, lanes in sight, folded lanes and theme."""
        r = content.get("range")
        view = None
        if isinstance(r, list) and len(r) == 2:
            t0, t1 = float(r[0]), float(r[1])
            if self._base is not None:
                t0, t1 = self._base.to_value(t0), self._base.to_value(t1)
            lanes = content.get("lanes")
            view = View(t0, t1, tuple(str(n) for n in lanes) if lanes else None)
        folds = content.get("open")
        theme = "dark" if content.get("theme") == "dark" else "light"
        return image.svg(
            self,
            width=max(120, int(content.get("width") or 960)),
            height=max(0, int(content.get("height") or 0)) or None,
            view=view,
            theme=theme,
            folds=[bool(o) for o in folds] if isinstance(folds, list) else None,
        )

    def _save_export(self, content: Mapping[str, Any], buffers: Any) -> Path:
        """Write a picture from the Export menu next to the notebook (``{"type":
        "save-image"}``): the PNG sent, or the SVG drawn here. Never overwrites."""
        name = Path(str(content.get("name") or "timeline.png")).name or "timeline.png"
        path = Path(name)
        if path.suffix.lower() not in (".png", ".svg"):
            path = path.with_suffix(".png")
        if path.suffix.lower() == ".svg":
            data = self._figure(content).encode("utf-8")
        elif buffers:
            first = buffers[0]
            data = bytes(first.tobytes() if hasattr(first, "tobytes") else first)
        else:
            raise ValueError("no image data")
        return _write_new(path, data)

    def _receive_image(self, content: Mapping[str, Any], buffers: Any) -> None:
        path = self._snapshot_paths.pop(str(content.get("request")), None)
        if path is None:  # another view answered first
            return
        if content.get("error") or not buffers:
            raise RuntimeError(f"the plot could not be drawn as a PNG: {content.get('error')}")
        data = buffers[0]
        path.write_bytes(bytes(data.tobytes() if hasattr(data, "tobytes") else data))

    # ------------------------------------------------------------------ levels

    def _window(self, content: Mapping[str, Any]) -> dict[str, Any]:
        """A window of a layer sent as levels (``{"type": "window"}``): its marks in a range,
        or its bins of a finer level there. Its buffers are kept for the browser to ask for,
        those of the last WINDOW_KEEP windows."""
        if self._scene is None:
            raise ValueError("the plot has no layers")
        name = str(content.get("layer"))
        if name not in self._scene.detail:
            raise ValueError(f"layer {name!r} has no levels")
        scale = "order" if content.get("scale") == "order" else "time"
        a, b = (float(v) for v in content["range"])
        k = content.get("k")
        answer, buffers = self._scene.window(name, scale, a, b, int(k) if k is not None else None)
        for enc in buffers:
            self._window_buffers[enc.id] = enc.data
        self._windows.append([enc.id for enc in buffers])
        while len(self._windows) > WINDOW_KEEP:
            oldest = self._windows.pop(0)
            kept = {i for ids in self._windows for i in ids}
            for i in oldest:
                if i not in kept:
                    self._window_buffers.pop(i, None)
        return answer

    def _bin_tooltip(self, content: Mapping[str, Any]) -> list[list[str]]:
        """What a bin of a layer sent as levels holds (``{"type": "tooltip", "bin"}``): its
        marks per color category, the most first."""
        if self._scene is None:
            return []
        name = str(content.get("layer"))
        d = self._scene.detail.get(name)
        if not isinstance(d, scene.Detail) or d.look.codes is None:
            return []
        scale = "order" if content.get("scale") == "order" else "time"
        lane = int(content["lane"])
        a, b = (float(v) for v in content["range"])
        x = d.x[scale]
        marks = d.layout.marks
        i0 = int(np.searchsorted(marks.lane, lane, "left"))
        i1 = int(np.searchsorted(marks.lane, lane, "right"))
        j0 = i0 + int(np.searchsorted(x[i0:i1], a, "left"))
        j1 = i0 + int(np.searchsorted(x[i0:i1], b, "right"))
        counts = np.bincount(d.look.codes[j0:j1], minlength=d.look.n_codes)
        names = d.record.color.extra["names"]
        rows = [[names[c], f"{int(counts[c]):,}"] for c in np.argsort(-counts, kind="stable")]
        return [r for r in rows if r[1] != "0"][:8]

    # ------------------------------------------------------------------ notes

    def _note_context(self) -> notelist.Context:
        if self._scene is None:
            self._update_spec()
        lanes = self._spec.get("lanes") or {}
        return notelist.Context(
            self._base,
            [str(n) for n in lanes.get("names", [])],
            self._scene.order if self._scene is not None else None,
            self._mark_at,
            self._layer_named,
            [n for n, r in self._layers.items() if isinstance(r, vl.ValuesRecord)],
            self._row_texts,
            self._marks_in,
            lambda layer, name: tables.column(self._tables[layer], name),
            self._kind_of,
        )

    def _row_texts(self, layer: str, rows: np.ndarray, template: str) -> list[str]:
        """A template of a layer's columns filled in with rows of its table."""
        return common.texts(self._tables[layer], template, rows)

    def _kind_of(self, layer: str) -> str:
        rec = self._layers[layer]
        if isinstance(rec, ev.EventsRecord):
            return "events"
        if isinstance(rec, iv.IntervalsRecord):
            return "intervals"
        if isinstance(rec, vl.ValuesRecord):
            return "values"
        return "states"

    def _marks_in(self, layer: str, rows: np.ndarray | None) -> dict[str, np.ndarray]:
        """The marks of an events or intervals layer (``rows``: those of these table rows;
        None: all), by their index in the browser: ``index``, start and end (``x``, ``x2``,
        ticks), their places in the order (``r``, ``r2``), ``lane`` and table ``row``."""
        if self._scene is None:
            self._update_spec()
        rec = self._layers[layer]
        if not isinstance(rec, ev.EventsRecord | iv.IntervalsRecord):
            raise ValueError(f"layer {layer!r} has no marks with a start and an end")
        lay = self._laid[layer]
        row = rec.rows[rec.perm].astype(np.int64)
        index = np.arange(len(row)) if rows is None else np.flatnonzero(np.isin(row, rows))
        x, x2 = lay.lo[index].astype(np.float64), lay.hi[index].astype(np.float64)
        ranks = self._ranks.get(layer)
        if ranks is not None and len(ranks):
            r, r2 = ranks[index, 0].astype(np.float64), ranks[index, -1].astype(np.float64)
        else:
            r, r2 = x, x2
        return {
            "index": index,
            "x": x,
            "x2": x2,
            "r": r,
            "r2": r2,
            "lane": lay.lanes[index].astype(np.int64),
            "row": row[index],
        }

    def _mark_at(self, layer: str, row: int) -> dict[str, Any]:
        """Where the mark of table row ``row`` is: its index in the browser, its start and
        end (ticks), its place in the order, and its lane; a sample's start and end are its
        time, and it has a value (its place in the order: None, found from its time)."""
        layer = self._layer_named(layer)
        if self._scene is None:
            self._update_spec()
        rec = self._layers[layer]
        if not isinstance(rec, ev.EventsRecord | iv.IntervalsRecord | vl.ValuesRecord):
            raise ValueError(f"layer {layer!r} has no marks with a start and an end")
        pos = summaries.positions(rec, [row])
        if not len(pos):
            raise NotFoundError(f"layer {layer!r} draws no row {row}")
        i = int(common.mark_index(rec)[pos[0]])
        if i < 0:
            raise NotFoundError(f"layer {layer!r} hides row {row} (plot.hidden)")
        lay = self._laid[layer]
        if isinstance(rec, vl.ValuesRecord):
            value = float(rec.values[pos[0]])
            x = float(lay.lo[i])
            return {
                "layer": layer,
                "index": i,
                "x": x,
                "x2": x,
                "r": None,
                "r2": None,
                "lane": int(lay.lanes[i]),
                "value": value if math.isfinite(value) else None,
            }
        ranks = self._ranks.get(layer)
        r = (
            (float(ranks[i, 0]), float(ranks[i, -1]))
            if ranks is not None and len(ranks)
            else (float(lay.lo[i]), float(lay.hi[i]))
        )
        return {
            "layer": layer,
            "index": i,
            "x": float(lay.lo[i]),
            "x2": float(lay.hi[i]),
            "r": r[0],
            "r2": r[1],
            "lane": int(lay.lanes[i]),
        }

    def _notes_of(self) -> dict[str, Any]:
        """``_notes``: the notes that can be drawn (those of lanes and rows the plot no longer
        has are left out)."""
        if not self._layers or not self.notes:
            return {}
        return notelist.payload(self._note_context(), self.notes)

    def _edge_from(self, end: Mapping[str, Any], side: str) -> Edge:
        """A mark's edge from the browser: its layer, its index there, and a side."""
        layer = str(end["layer"])
        if layer not in self._layers:
            raise NotFoundError(f"no layer {layer!r}; layers: {self.layers}")
        rec = self._layers[layer]
        row = int(rec.rows[rec.perm[int(end["index"])]])
        return Edge(row, end.get("side") or side, layer)  # ty: ignore[invalid-argument-type]

    def _end_from(self, end: Mapping[str, Any], side: str) -> Any:
        """A note's end from the browser: an edge (a mark), or a time in ticks."""
        if end.get("layer") is not None:
            return self._edge_from(end, side)
        if self._base is None:
            raise ValueError("this data has an order only: a note goes from mark to mark")
        return self._base.to_value(float(end["x"]))

    def _annotate_from(self, content: Mapping[str, Any]) -> None:
        """An annotation made in the plot (``{"type": "annotate"}``): ticks, a lane index."""
        if self._base is None:
            raise ValueError("annotations need times: this data has an order only")
        x0 = float(content["x0"])
        x1 = content.get("x1")
        lane = content.get("lane")
        names = self._spec["lanes"]["names"]
        name = names[int(lane)] if lane is not None and 0 <= int(lane) < len(names) else None
        end = None if x1 is None else self._base.to_value(float(x1))
        self.annotate(self._base.to_value(x0), end, str(content.get("text", "")), lane=name)

    def _connect_from(self, content: Mapping[str, Any]) -> None:
        """A connection made in the plot (``{"type": "connect"}``): marks by their index."""
        a = self._edge_from(content["a"], "end")
        b = self._edge_from(content["b"], "start")
        self.connect(a, b, str(content.get("text", "")))

    def _measure_from(self, content: Mapping[str, Any]) -> None:
        """A measure made in the plot (``{"type": "measure"}``): each end a mark's edge
        (layer, index, side) or a time (ticks); without times (data with an order only), each
        end must be a mark."""
        a = self._end_from(content["a"], "start")
        b = self._end_from(content["b"], "start")
        text = content.get("text")
        lane = content.get("lane")
        names = self._spec["lanes"]["names"]
        name = names[int(lane)] if lane is not None and 0 <= int(lane) < len(names) else None
        self.measure(a, b, None if text is None else str(text), lane=name)

    def _note_end_from(self, content: Mapping[str, Any]) -> None:
        """An end of a note moved in the plot (``{"type": "note_end"}``): the note's index,
        which end (``"a"``, ``"b"``), and where it is now."""
        i, key = int(content["id"]), str(content["end"])
        if not 0 <= i < len(self.notes) or key not in ("a", "b"):
            return
        note = self.notes[i]
        if not isinstance(note, Measure | Connection):
            return
        side = "end" if key == "a" and isinstance(note, Connection) else "start"
        to = self._end_from(content["to"], side)
        if isinstance(note, Connection) and not isinstance(to, Edge):
            return
        moved = dataclasses.replace(note, **{key: to})
        notelist.check(self._note_context(), moved)
        self.notes = [*self.notes[:i], moved, *self.notes[i + 1 :]]

    def _note_change_from(self, content: Mapping[str, Any]) -> None:
        """A measure moved or edited in the plot (``{"type": "note_change"}``): the note's
        index and what changed: ``at`` (a place, or ``{"value", "layer"}``), ``lane`` (a lane
        index or None), ``level`` (a level or None), ``text`` (None or empty: the time),
        ``label``, ``ends``, ``extend``."""
        i = int(content["id"])
        if not 0 <= i < len(self.notes) or not isinstance(self.notes[i], Measure | MeasureRule):
            return
        change: dict[str, Any] = {}
        if "at" in content:
            at = content["at"]
            if isinstance(at, Mapping):
                layer = at.get("layer")
                change["at"] = ValueAt(float(at["value"]), None if layer is None else str(layer))
            else:
                change["at"] = str(at)
        if "lane" in content:
            lane = content["lane"]
            names = self._spec["lanes"]["names"]
            ok = lane is not None and 0 <= int(lane) < len(names)
            change["lane"] = names[int(lane)] if ok else None
        if "level" in content:
            level = content["level"]
            change["level"] = None if level is None else max(0, int(level))
        if "text" in content:
            text = content["text"]
            change["text"] = str(text) if text else None
        if "nudge" in content:
            change["nudge"] = float(content["nudge"])
        for key in ("label", "ends", "extend"):
            if key in content:
                change[key] = str(content[key])
        # a rule changes as a whole: what it has (each and gaps have no lane of their own)
        names = {f.name for f in dataclasses.fields(self.notes[i])}
        change = {k: v for k, v in change.items() if k in names}
        changed = dataclasses.replace(self.notes[i], **change)
        notelist.check(self._note_context(), changed)
        self.notes = [*self.notes[:i], changed, *self.notes[i + 1 :]]

    def _note_remove_from(self, content: Mapping[str, Any]) -> None:
        """A note removed in the plot (``{"type": "note_remove"}``): its index."""
        i = int(content["id"])
        if 0 <= i < len(self.notes):
            self.notes = [*self.notes[:i], *self.notes[i + 1 :]]

    def _snap(self, content: Mapping[str, Any]) -> dict[str, Any]:
        """The edge a measure's end snaps to (``{"type": "snap"}``): the nearest start or end
        in a lane, within a distance on the scale shown; or, with ``forward``, the next or
        previous one (keys ``>`` and ``<``)."""
        if self._scene is None:
            self._update_spec()
        if self._snappable is None:
            order = self._scene.order if self._scene is not None else None
            self._snappable = find.marks_of(
                self._layers, self._laid, self._ranks, order, True, self._drawn
            )
        marks = self._snappable
        lane, at, scale = int(content["lane"]), float(content["at"]), str(content.get("scale"))
        if "forward" in content:
            return {"edge": find.step_edge(marks, lane, at, bool(content["forward"]), scale)}
        return {"edge": find.nearest_edge(marks, lane, at, float(content["within"]), scale)}

    # ------------------------------------------------------------------ find and step

    def _marks_to_find(self) -> list[find.Marks]:
        if self._scene is None:
            self._update_spec()
        if self._findable is None:
            self._findable = find.marks_of(self._layers, self._laid, self._ranks, drawn=self._drawn)
        assert self._findable is not None
        return self._findable

    def _find(self, content: Mapping[str, Any]) -> dict[str, Any]:
        """The search box's matches (``{"type": "find"}``)."""
        marks = self._marks_to_find()
        names = [str(n) for n in self._spec["lanes"]["names"]]
        return find.search(marks, names, str(content.get("q", "")), str(content.get("scale")))

    def _step(self, content: Mapping[str, Any]) -> dict[str, Any]:
        """The mark ``.`` or ``,`` steps to (``{"type": "step"}``)."""
        after = content.get("after") or {}
        layer = after.get("layer")
        match = find.step(
            self._marks_to_find(),
            int(content["lane"]),
            (
                float(after.get("x", 0.0)),
                None if layer is None else str(layer),
                int(after.get("index", -1)),
            ),
            bool(content.get("forward", True)),
            str(content.get("scale")),
        )
        return {"match": match}

    # ------------------------------------------------------------------ tooltips

    def _tooltip(self, layer: str, index: int) -> list[list[str]]:
        key = (layer, index)
        if key in self._tooltip_cache:
            return self._tooltip_cache[key]
        rec = self._layers[layer]
        pos = int(rec.perm[index])
        rows = tooltips.rows(rec.tooltip, rec.tooltip_template, pos)
        self._tooltip_cache[key] = rows
        return rows

    def _card(self, layer: str, index: int) -> dict[str, Any]:
        """A mark's card: every column of its row, and its link (``href=``) or None."""
        rec = self._layers[layer]
        row = int(rec.rows[rec.perm[index]])
        values = tables.row_values(self._tables[layer], row)
        href = getattr(rec, "href", None)
        return {
            "rows": [tooltips.row(name, value) for name, value in values.items()],
            "href": common.texts(self._tables[layer], href, np.array([row]))[0] if href else None,
        }

    def _rows(self, layer: str, indices: list[int]) -> list[list[list[str]]]:
        """Every column of some marks' rows, as the card has them: the table's (at most
        ``TABLE_ROWS`` of them; the rest are not answered)."""
        rec = self._layers[layer]
        table = self._tables[layer]
        out = []
        for index in indices[:TABLE_ROWS]:
            row = int(rec.rows[rec.perm[index]])
            values = tables.row_values(table, row)
            out.append([tooltips.row(name, value) for name, value in values.items()])
        return out

    # ------------------------------------------------------------------ selection

    def selected(self, layer: str | None = None) -> Any:
        """The selected rows of a layer: the rows of its table that
        [`selection`][anytimeline.Timeline.selection] names, as a table of the type plotted
        (Polars, PyArrow, pandas with its index, or a dict of arrays). Nothing selected gives
        no rows, of the same type.

        A lazy table (a Polars ``LazyFrame``, a DuckDB relation, an Ibis table) is read once
        when its layer is added, with the columns the layer uses; its selected rows are
        those of that read (a Polars or PyArrow table), the rows drawn.

        Args:
            layer: The layer's name; may be left out when the plot has one layer.
        """
        layer = self._layer_named(layer)
        return tables.take(self._tables[layer], self.selection.get(layer, []))

    def summary(
        self, layer: str | None = None, *, rows: Literal["selected", "all"] = "selected"
    ) -> Any:
        """The selection in numbers: the selected marks of a layer counted by lane and by
        color category (when its color is a column of categories), as a table of the type
        plotted (Polars, PyArrow, pandas, or a dict of arrays), a row per lane and category
        in the plot's order.

        Bars (intervals and states) add ``total`` and ``mean``: their duration (durations,
        or numbers on a plot of numbers), and ``open``: bars without an end, which count but
        have no duration. Events add ``first`` and ``last``: their earliest and latest time.
        Values add ``mean``, ``min`` and ``max`` of their values. The plot shows the same
        numbers in a panel while something is selected
        ([`summary_panel`][anytimeline.Timeline.summary_panel]).

        Args:
            layer: The layer's name; may be left out when the plot has one layer.
            rows: ``"selected"``: the selected rows (none selected: a table without rows);
                ``"all"``: every row drawn.
        """
        layer = self._layer_named(layer)
        rec = self._layers[layer]
        if rows == "all":
            pos = np.arange(len(rec.rows), dtype=np.int64)
        elif rows == "selected":
            pos = summaries.positions(rec, self.selection.get(layer, []))
        else:
            raise ValueError(f'rows must be "selected" or "all", got {rows!r}')
        groups = self._groups(layer, pos)
        return summaries.table(groups, self._base, self._tables[layer])

    def _layer_named(self, layer: str | None) -> str:
        if layer is None:
            if len(self._layers) != 1:
                raise ValueError(f"name the layer: the plot has {len(self._layers)}: {self.layers}")
            return next(iter(self._layers))
        if layer not in self._layers:
            raise NotFoundError(f"no layer {layer!r}; layers: {self.layers}")
        return layer

    def _groups(self, layer: str, pos: np.ndarray) -> summaries.Groups:
        if self._scene is None:
            self._update_spec()
        names = [str(n) for n in self._spec["lanes"]["names"]]
        return summaries.group(self._layers[layer], self._laid[layer], names, pos)

    def _panel(self, selection: Mapping[str, list[int]]) -> list[dict[str, Any]]:
        """What the summary panel shows (``_summary``)."""
        if not self.summary_panel or self._scene is None:
            return []
        out = []
        for name, rows in selection.items():
            if name not in self._layers or not rows:
                continue
            pos = summaries.positions(self._layers[name], rows)
            if len(pos):
                out.append(summaries.panel(name, self._groups(name, pos), self._base))
        return out

    def undo_selection(self) -> bool:
        """Take back the last change of the selection (made in the plot or in Python), as
        Ctrl/Cmd+Z does in the plot; up to 50 changes. Returns False when there is none.
        [`on_select`][anytimeline.Timeline.on_select] callbacks hear of it."""
        return self._back(self._undo, self._redo)

    def redo_selection(self) -> bool:
        """Make again the change of the selection last taken back, as Ctrl/Cmd+Shift+Z
        does in the plot. Returns False when there is none."""
        return self._back(self._redo, self._undo)

    def _back(self, take: list[dict[str, list[int]]], keep: list[dict[str, list[int]]]) -> bool:
        while take:
            was = take.pop()
            was = {k: v for k, v in was.items() if k in self._layers}  # layers since removed
            if was == self.selection:
                continue
            keep.append(self.selection)
            del keep[:-UNDO_STEPS]
            self._undoing = True
            try:
                self.selection = was
            finally:
                self._undoing = False
            _call_each(self._handlers["select"], self.selection)
            return True
        return False

    def on_select(self, callback: _F, *, remove: bool = False) -> _F:
        """Call ``callback(selection)`` after every change of the selection made in the plot.

        Pass ``remove=True`` to unregister it. A callback is registered once, however often
        it is passed. One that raises does not stop the others; its error shows in the
        notebook (else in the ``anytimeline`` log). Returns the callback, so it can be used
        as a decorator, as the other ``on_`` methods can.
        """
        return self._register("select", callback, remove)

    def on_click(self, callback: _F, *, remove: bool = False) -> _F:
        """Call ``callback(event)`` on every click in the plot: a
        [`PointerEvent`][anytimeline.PointerEvent] with the mark clicked (its layer, its
        table row and the row's values; none on empty space), the time and the lane under
        the pointer, and the keys held.

        ```python
        @plot.on_click
        def show(event):
            if event.row is not None:
                details.value = event.data
        ```

        Clicks with the Pan and Select tools count; what a click does in the plot (select
        with Select, or with Shift in Pan) is not changed. A click reaches Python only
        while a callback is registered, and only from a plot connected to Python (not a
        saved page). Registered once however often passed; ``remove=True`` unregisters it;
        returns the callback (a decorator).
        """
        return self._register("click", callback, remove)

    def on_hover(self, callback: _F, *, remove: bool = False) -> _F:
        """Call ``callback(event)`` when the mark under the pointer changes: a
        [`PointerEvent`][anytimeline.PointerEvent] with the mark, or with ``layer=None``
        when the pointer has left it. At most 20 a second; the last one always arrives.

        Hovers reach Python only while a callback is registered, and only from a plot
        connected to Python. Registered once however often passed; ``remove=True``
        unregisters it; returns the callback (a decorator).
        """
        return self._register("hover", callback, remove)

    def on_view(self, callback: _F, *, remove: bool = False) -> _F:
        """Call ``callback(view)`` when what the plot shows changes (zooming, panning,
        scrolling, folding), once it settles: the [`View`][anytimeline.View] that
        [`view`][anytimeline.Timeline.view] reads.

        ```python
        plot.on_view(lambda view: other.zoom_to(view.start, view.end))
        ```

        (To keep plots in step, [`link`][anytimeline.Timeline.link] does it in the browser,
        without a round trip.) Registered once however often passed; ``remove=True``
        unregisters it; returns the callback (a decorator).
        """
        return self._register("view", callback, remove)

    def _register(self, kind: str, callback: _F, remove: bool) -> _F:
        if not callable(callback):
            raise TypeError(f"on_{kind} takes a function, got {callback!r}")
        handlers = self._handlers[kind]
        if remove:
            self._handlers[kind] = [f for f in handlers if f != callback]
        elif callback not in handlers:
            self._handlers[kind] = [*handlers, callback]
        listen = [k for k in ("click", "hover") if self._handlers[k]]
        if listen != self._listen:
            self._listen = listen
        return callback

    def _pointed(self, content: Mapping[str, Any]) -> None:
        """A click or a hover in the browser (``{"type": "point"}``): the callbacks'."""
        kind = content.get("kind")
        if kind not in ("click", "hover") or not self._handlers[kind]:
            return
        name = content.get("layer")
        rec = self._layers.get(name) if isinstance(name, str) else None
        row = None
        if rec is not None:
            index = int(content.get("index", -1))
            if 0 <= index < len(rec.perm):
                row = int(rec.rows[rec.perm[index]])
        at = content.get("at")
        time = None
        if isinstance(at, int | float) and not isinstance(at, bool):
            time = self._base.to_value(float(at)) if self._base is not None else float(at)
        names = self._spec.get("lanes", {}).get("names", [])
        lane = content.get("lane")
        keys = content.get("keys") or []
        event = PointerEvent(
            kind,
            layer=rec.name if rec is not None else None,
            row=row,
            data=tables.row(self._tables[rec.name], row)
            if rec is not None and row is not None
            else None,
            time=time,
            lane=str(names[lane]) if isinstance(lane, int) and 0 <= lane < len(names) else None,
            keys=tuple(str(k) for k in keys if k in ("shift", "alt", "ctrl", "meta")),
        )
        _call_each(self._handlers[kind], event)

    @validates("selection")
    def _valid_selection(self, value: dict[str, Any], name: str) -> dict[str, list[int]]:
        unknown = [k for k in value if k not in self._layers]
        if unknown:
            raise ValueError(f"no layer {unknown[0]!r} to select in; layers: {self.layers}")
        out: dict[str, list[int]] = {}
        for k, rows in value.items():
            if isinstance(rows, str) or not isinstance(rows, Iterable):
                raise TypeError(f"selection[{k!r}] must be a list of rows, got {rows!r}")
            kept = sorted({int(r) for r in rows})
            if kept:
                out[str(k)] = kept
        return out

    @observes("selection")
    def _selection_changed(self, change: dict[str, Any]) -> None:
        if not self._undoing:
            self._undo = [*self._undo, change["old"]][-UNDO_STEPS:]
            self._redo = []
        self._marks = self._marks_of(change["new"])
        self._marked = self._marked_of(self._marks)
        self._summary = self._panel(change["new"])

    @observes("notes")
    def _notes_changed(self, change: dict[str, Any]) -> None:
        if self._scene is not None:
            self._notes = self._notes_of()

    def _drawn(self, name: str) -> np.ndarray | None:
        """Which of a layer's marks (in the browser's order) are drawn: not those of hidden
        categories (``hidden``) nor outside a range shown (``shown``); None: all of them."""
        rec = self._layers[name]
        keep = scene.kept(rec, self.hidden, self.shown)
        return None if keep is None else keep[rec.perm]

    @observes("hidden", "shown")
    def _hidden_changed(self, change: dict[str, Any]) -> None:
        """The browser hides categories by itself; a layer sent as levels (bins mix
        categories) is laid out again from the rows shown."""
        if self._scene is None:
            return
        old, new = change["old"] or {}, change["new"] or {}
        changed = {k for k in {*old, *new} if old.get(k) != new.get(k)}
        relay = any(
            name in self._scene.detail
            and scene.relaid(rec)
            and (rec.color.legend or {}).get("title") in changed
            for name, rec in self._layers.items()
        )
        if relay:
            self._update_spec()
        else:
            self._findable = self._snappable = None
            self._description = self.alt or describe.describe(self)

    def _axis_spec(self, base: TimeBase | None, time: dict[str, Any]) -> dict[str, Any]:
        """Timeline.axis as the browser and pictures read it (``spec.time.axis``): the
        relative time as absolute ns."""
        a = self.axis
        anchor = None
        if a.relative_to is not None and base is not None and base.kind in ("datetime", "duration"):
            per = UNITS[base.unit]
            if isinstance(a.relative_to, str) and a.relative_to == "start":
                tick = float(time["extent"][0])
            else:
                try:
                    tick = base.to_ticks(a.relative_to)
                except (TypeError, ValueError) as err:
                    raise ValueError(
                        f"Axis' relative_to must be a time of the data's kind ({base.kind}) or "
                        f"'start', got {a.relative_to!r}"
                    ) from err
            anchor = str(base.origin_ns + round(base.unplace(tick) * per))
        return {
            "format": a.format, "anchor_ns": anchor, "week_start": a.week_start, "grid": a.grid,
            "position": a.position,
            "locale": locales.locale_spec(a.locale) if a.locale else None,
        }  # fmt: skip

    def _zoom_spec(self, base: TimeBase | None) -> dict[str, float | None] | None:
        """zoom_min and zoom_max in ticks (``spec.time.zoom``); None without either."""
        if self.zoom_min is None and self.zoom_max is None:
            return None
        if base is None:
            return None  # a plot of order only: no time to limit
        out: dict[str, float | None] = {}
        for key in ("min", "max"):
            value = getattr(self, f"zoom_{key}")
            if value is None:
                out[key] = None
                continue
            out[key] = _span_ticks(value, base, f"zoom_{key}")
        if out["min"] is not None and out["max"] is not None and not out["min"] < out["max"]:
            raise ValueError(
                f"zoom_min must be shorter than zoom_max, got {self.zoom_min!r} and "
                f"{self.zoom_max!r}"
            )
        return out

    def _ranges_spec(self, base: TimeBase | None) -> list[dict[str, Any]] | None:
        """The range buttons as the browser reads them (``spec.time.ranges``): label and span
        in ticks (None: the whole timeline)."""
        if not self.ranges or base is None:
            return None
        pairs = (
            list(self.ranges.items())
            if isinstance(self.ranges, dict)
            else [(_range_label(v), v) for v in self.ranges]
        )
        return [
            {
                "label": label,
                "span": None if span == "all" else _span_ticks(span, base, f"ranges' {label!r}"),
            }
            for label, span in pairs
        ]

    @observes("ranges")
    def _ranges_changed(self, change: dict[str, Any]) -> None:
        if self._scene is None:
            return
        try:
            ranges = self._ranges_spec(self._base)
        except (TypeError, ValueError):
            self._settings["ranges"] = change["old"]
            raise
        self._scene.spec["time"]["ranges"] = ranges
        self._page = None
        self._spec = {**self._scene.spec, "time": {**self._scene.spec["time"]}}

    @observes("now", "follow")
    def _now_changed(self, change: dict[str, Any]) -> None:
        if self._scene is None:
            return
        try:
            now = clock.spec(self.now, self.follow, self._base)
        except TypeError:
            self._settings[change["name"]] = change["old"]
            raise
        self._scene.spec["time"]["now"] = now
        self._page = None
        self._spec = {**self._scene.spec, "time": {**self._scene.spec["time"]}}

    @observes("shade")
    def _shade_changed(self, change: dict[str, Any]) -> None:
        if self._scene is None:
            return
        try:
            shaded = shading.spec(self.shade, self._base)
        except (TypeError, ValueError):
            self._settings["shade"] = change["old"]
            raise
        self._scene.spec["time"]["shade"] = shaded
        self._page = None
        self._spec = {**self._scene.spec, "time": {**self._scene.spec["time"]}}

    @observes("zoom_min", "zoom_max")
    def _zoom_changed(self, change: dict[str, Any]) -> None:
        if self._scene is None:
            return
        try:
            zoom = self._zoom_spec(self._base)
        except (TypeError, ValueError):
            self._settings[change["name"]] = change["old"]
            raise
        self._scene.spec["time"]["zoom"] = zoom
        self._page = None
        self._spec = {**self._scene.spec, "time": {**self._scene.spec["time"]}}

    @observes("lanes")
    def _lanes_changed(self, change: dict[str, Any]) -> None:
        if self._scene is None:
            return
        old = change["old"]
        if (old.label if isinstance(old, Lanes) else None) != self.lanes.label:
            try:
                self._update_spec()  # new names: the lanes again
            except ValueError:
                self._settings["lanes"] = old
                raise
            return
        self._scene.spec["lanes"]["layout"] = self.lanes.to_spec(self._scene.spec["lanes"]["names"])
        self._page = None
        self._spec = {**self._scene.spec, "lanes": {**self._scene.spec["lanes"]}}

    @observes("axis")
    def _axis_changed(self, change: dict[str, Any]) -> None:
        if self._scene is None:
            return
        try:
            axis = self._axis_spec(self._base, self._scene.spec["time"])
        except ValueError:
            self._settings["axis"] = change["old"]
            raise
        self._scene.spec["time"]["axis"] = axis
        self._page = None
        self._spec = {**self._scene.spec, "time": {**self._scene.spec["time"]}}

    @observes("theme")
    def _theme_changed(self, change: dict[str, Any]) -> None:
        old, new = change["old"], change["new"]
        if (old.layer_palette, old.layer_colormap) != (new.layer_palette, new.layer_colormap):
            # the layers color their marks in Python: each again, as made, in the new colors
            try:
                for name in [n for n in self.layers if n in self._calls]:
                    self.update(name)
            except Exception:
                self._settings["theme"] = old
                for name in [n for n in self.layers if n in self._calls]:
                    self.update(name)
                raise
        self._theme = self.theme.to_spec()

    @observes("alt")
    def _alt_changed(self, change: dict[str, Any]) -> None:
        if self._scene is not None:
            self._description = self.alt or describe.describe(self)

    def code(self, data: str | Mapping[str, str] | None = None, *, name: str = "plot") -> str:
        """The Python that makes this plot as it is now: its settings, each layer's call with
        the arguments it was made with, and what was done to it in the plot (the view, the
        hidden categories, the ranges shown, the selection, the notes, the tool, the text
        size and the other settings the toolbar changes).

        ```python
        print(plot.code())
        ```

        ```python
        import anytimeline as atl

        plot = atl.Timeline(title="Checkout incident", tool="select")
        plot.events(data, time="time", lane="service", color="level")
        plot.view = atl.View("2026-10-12T08:30", "2026-10-12T08:45")
        plot.hidden = {"level": ["info"]}
        ```

        The view's ends are rounded as far as the view keeps its place (to a thousandth of
        its span). Tables are not code: each layer's call takes its table by a name, and a
        value without Python source (a function) is ``...`` with a comment. Not in it: folded
        lanes, links between plots and callbacks.

        Args:
            data: The name of the layers' table, or one per layer name
                (``{"events": "log", "intervals": "spans"}``). Default: ``data`` when the
                layers share a table, else each layer's name.
            name: The plot's name in the code.
        """
        return code.code(self, data, name)

    def describe(self) -> str:
        """The plot described in a few sentences, from all its data: the kind of chart, how
        many marks on which lanes, the time they cover, the counts per color category, and
        the lane with the most marks. For example: "Event chart. 2,256 events on 5 lanes
        (gateway, auth, api, cache, db) from 08:00 to 09:00 on October 12, 2026. Colored by
        level: info 2,201, warning 31, and error 24. Most events: gateway (1,240)."

        Screen readers read it with the plot, and an exported SVG carries it as its
        ``<desc>``, unless [`alt`][anytimeline.Timeline.alt] gives a text of your own; start
        from this one.
        """
        if self._scene is None:
            self._update_spec()
        return describe.describe(self)

    @observes("summary_panel")
    def _summary_panel_changed(self, change: dict[str, Any]) -> None:
        self._summary = self._panel(self.selection)

    def _marks_of(self, selection: Mapping[str, list[int]]) -> dict[str, bytes]:
        """Per layer, the browser's indices of the selected rows, as int32 bytes."""
        marks: dict[str, bytes] = {}
        for name, rows in selection.items():
            rec = self._layers.get(name)
            if rec is None or not len(rows) or not len(rec.perm):
                continue
            index = common.mark_index(rec)[summaries.positions(rec, rows)]
            marks[name] = np.sort(index[index >= 0]).astype("<i4").tobytes()
        return marks

    def _marked_of(self, marks: Mapping[str, bytes]) -> dict[str, bytes]:
        """Per events layer sent as levels, where its selected events are (``_marked``)."""
        out: dict[str, bytes] = {}
        if self._scene is None:
            return out
        for name, d in self._scene.detail.items():
            if not isinstance(d, scene.Detail) or name not in marks:
                continue
            index = np.frombuffer(marks[name], dtype="<i4")[:MARKED]
            m = d.layout.marks
            at = np.column_stack([m.primary[index], d.x["order"][index], m.lane[index]])
            out[name] = at.astype("<f8").tobytes()
        return out

    @observes("_pick")
    def _on_pick(self, change: dict[str, Any]) -> None:
        pick = change["new"] or {}
        kind = pick.get("kind")
        mode = pick.get("mode", "replace")
        if kind == "clear":
            new: dict[str, set[int]] = {}
        else:
            hits = self._resolve(pick)
            if hits is None:
                return
            if self.selection_mode == "single":
                hits = dict(list(hits.items())[:1])
                hits = {k: set(sorted(v)[:1]) for k, v in hits.items()}
                mode = "replace"
            old = {k: set(v) for k, v in self.selection.items()}
            if mode == "replace":
                new = hits
            elif mode == "add":
                new = {k: old.get(k, set()) | hits.get(k, set()) for k in old.keys() | hits.keys()}
            elif mode == "remove":
                new = {k: old.get(k, set()) - hits.get(k, set()) for k in old}
            else:  # toggle
                new = {k: old.get(k, set()) ^ hits.get(k, set()) for k in old.keys() | hits.keys()}
        selection = {k: sorted(v) for k, v in new.items() if v}
        if selection != self.selection:
            self.selection = selection
            _call_each(self._handlers["select"], self.selection)

    def _resolve(self, pick: Mapping[str, Any]) -> dict[str, set[int]] | None:
        """Table rows per layer that a click or a box picks."""
        kind = pick.get("kind")
        if kind == "click":
            name = str(pick.get("layer"))
            rec = self._layers.get(name)
            if rec is None:
                return None
            row = common.clicked(rec, int(pick.get("index", -1)))
            return {name: row} if row is not None else None
        if kind == "box":
            x0, x1 = sorted(float(v) for v in pick["x"])
            shown = pick.get("shown")  # with folded lanes: the lanes in the box that show
            lanes = shown if shown is not None else tuple(sorted(int(v) for v in pick["lanes"]))
            by_rank = pick.get("xscale") == "order"
            only = pick.get("layer")  # a bin of a layer sent as levels: that layer's events
            out: dict[str, set[int]] = {}
            for name, rec in self._layers.items():
                if only is not None and name != only:
                    continue
                rows = common.in_box(
                    rec,
                    self._laid[name],
                    (x0, x1),
                    lanes,
                    ranks=self._ranks.get(name) if by_rank else None,
                    drawn=self._drawn(name),
                )
                if rows:
                    out[name] = rows
            return out
        return None


class Dev:
    """For developers of anytimeline (``plot.dev``): how the plot performs in the browser."""

    def __init__(self, plot: Timeline) -> None:
        self._plot = plot

    @property
    def perf(self) -> dict[str, Any]:
        """Filled in by the browser: the renderer used (and those skipped, with why), load
        and frame times, and the results of [`benchmark`][anytimeline.plot.Dev.benchmark]."""
        return self._plot._perf

    def benchmark(self, frames: int = 60) -> None:
        """Draw ``frames`` frames in every view of the plot, panning; the result appears in
        ``perf["benchmark"]``."""
        self._plot._send({"type": "benchmark", "frames": whole(frames, "frames")})


def _columns(value: str | Sequence[str] | None, name: str) -> list[str] | None:
    """Column names: one name, a list of names, or None."""
    if value is None:
        return None
    if isinstance(value, str):
        return [value]
    if not all(isinstance(v, str) for v in value):
        raise TypeError(f"{name} takes column names, got {value!r}")
    return list(value)


def _status(options: dict[str, Any]) -> None:
    """intervals(status=): a column of states is ``color=`` in ``palette="status"``;
    ``"auto"`` is left for ``iv.build`` to read the states."""
    status = options.get("status")
    if status is None:
        if options.get("as_of") is not None:
            raise ValueError("as_of= is the time status='auto' reads the bars at: add it")
        return
    if options.get("color") is not None or options.get("palette") is not None:
        raise ValueError("status= colors the bars by their state: leave out color= and palette=")
    options["palette"] = "status"
    if status != "auto":
        if options.get("as_of") is not None:
            raise ValueError("as_of= is for status='auto'; a column of states needs no time")
        options["color"], options["status"] = status, None


def _expand(value: Any) -> Any:
    """``expand=`` as the tree reads it: a number, "auto", or None for every level."""
    if value == "all":
        return None
    if value == "auto" or (isinstance(value, int) and not isinstance(value, bool)):
        return value
    raise ValueError(f"expand must be a number of levels, 'auto' or 'all', got {value!r}")


def _write_new(path: Path, data: bytes) -> Path:
    """Write ``data`` as ``path`` in the working folder (the notebook's, usually), without
    overwriting: ``trace.png``, then ``trace-2.png``, ``trace-3.png``, ..."""
    target, n = path, 1
    while True:
        try:
            with target.open("xb") as f:  # fails when it exists: no race with another write
                f.write(data)
            return target.resolve()
        except FileExistsError:
            n += 1
            target = path.with_name(f"{path.stem}-{n}{path.suffix}")


def _no_handlers() -> dict[str, list[Callable[[Any], Any]]]:
    return {"select": [], "click": [], "hover": [], "view": []}


def _call_each(callbacks: Sequence[Callable[[Any], Any]], value: Any) -> None:
    """Call each callback with ``value``. One that raises does not stop the others: they
    run from a browser message, where a raised error would reach no one, so its traceback
    shows in the notebook (IPython's), else in the ``anytimeline`` log."""
    for fn in list(callbacks):
        try:
            fn(value)
        except Exception:
            shell = None
            if "IPython" in sys.modules:
                shell = sys.modules["IPython"].get_ipython()
            if shell is not None:
                shell.showtraceback()
            else:
                logging.getLogger("anytimeline").exception("a callback failed")


def _arguments(arguments: Mapping[str, Any]) -> list[Any]:
    """A layer method's arguments other than the plot and the table: what may name columns."""
    return [v for k, v in arguments.items() if k not in ("self", "data")]


_LINKS: dict[str, weakref.WeakSet[Timeline]] = {}
"""Groups of linked plots, by group id (``Timeline.link``)."""
