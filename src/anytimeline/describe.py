"""The description a plot writes of itself (``Timeline.describe``): what kind of chart it is,
how many marks on how many lanes, over what time, colored by what, and where most marks
are. Screen readers read it with the plot, and exported SVG carries it as its ``<desc>``.

It is about all the data, not the part in view, so it does not change while the plot is
panned or zoomed.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import TYPE_CHECKING, Any

import numpy as np

from anytimeline import axis as ax
from anytimeline import summary as summaries
from anytimeline.layers import events as ev
from anytimeline.layers import intervals as iv
from anytimeline.layers import values as vl
from anytimeline.timebase import UNITS, TimeBase

if TYPE_CHECKING:
    from anytimeline.plot import Timeline

LANES_NAMED = 6
"""The most lanes a description names; more are counted ("and 12 more")."""
CATEGORIES_NAMED = 8
"""The most color categories a description counts one by one; more are only counted."""
MONTHS = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
]  # fmt: skip
CHARTS = {
    "events": "Event chart",
    "gantt": "Gantt chart",
    "trace": "Trace",
    "flame": "Flame chart",
    "states": "State timeline",
    "bars": "Interval chart",
    "line": "Line chart",
    "area": "Area chart",
    "step": "Step chart",
}


def describe(plot: Timeline) -> str:
    """The plot's description, in a few sentences (see the module)."""
    layers = plot._layers
    if not layers:
        return "Empty timeline: no layers."
    spec = plot._spec
    names = [str(n) for n in spec["lanes"]["names"]]
    groups = {name: _groups(plot, name, names) for name in layers}
    kinds = {_kind(rec) for rec in layers.values()}
    chart = CHARTS[next(iter(kinds))] if len(kinds) == 1 else "Timeline"
    # layers of the same marks count together: "7 events", not "6 events and 1 event"
    per: dict[str, int] = {}
    for name, rec in layers.items():
        per[_noun(rec, 2)] = per.get(_noun(rec, 2), 0) + len(_positions(plot, name))
    counts = _join([f"{_n(n)} {_noun_of(noun, n)}" for noun, n in per.items()])
    if spec["time"].get("fold"):
        where = _folded(names, spec["lanes"])
    else:
        where = f"{_lanes(names, spec['lanes'])}{_time(plot._base, spec)}"
    sentences = [f"{chart}. {counts}{where}."]
    per_layer: dict[str, int] = {}
    for rec in layers.values():
        per_layer[_noun(rec, 2)] = per_layer.get(_noun(rec, 2), 0) + 1
    for name, rec in layers.items():
        # which marks are colored: by their noun, or by the layer's name when two share it
        who = "" if len(layers) == 1 else name if per_layer[_noun(rec, 2)] > 1 else _noun(rec, 2)
        colored = _colors(groups[name], who)
        if colored:
            sentences.append(colored)
        if isinstance(rec, vl.ValuesRecord):
            sentences.append(_values(rec, several=len(layers) > 1))
    hidden = _hidden(plot)
    if hidden:
        sentences.append(hidden)
    shown = _shown(plot)
    if shown:
        sentences.append(shown)
    most = _most(layers, groups, len(names))
    if most:
        sentences.append(most)
    return " ".join(sentences)


def _groups(plot: Timeline, name: str, lane_names: Sequence[str]) -> summaries.Groups:
    rec = plot._layers[name]
    return summaries.group(rec, plot._laid[name], lane_names, _positions(plot, name))


def _positions(plot: Timeline, name: str) -> np.ndarray:
    """The positions (in the layer's rows) of the marks drawn: not those of hidden
    categories, nor outside a range shown."""
    perm = plot._layers[name].perm
    drawn = plot._drawn(name)
    return np.sort(perm if drawn is None else perm[drawn])


def _shown(plot: Timeline) -> str:
    """The ranges shown (``plot.shown``) of colors by numbers a layer has: "Shown: latency
    from 100 to 500."."""
    parts: list[str] = []
    for layer in plot._spec["layers"]:
        legend = layer.get("color", {}).get("legend") or {}
        if legend.get("kind") != "continuous" or not legend.get("hideable"):
            continue
        title = legend["title"]
        if title not in plot.shown:
            continue
        lo, hi = plot.shown[title]
        part = f"{title} from {ax.fmt_number(lo, 3)} to {ax.fmt_number(hi, 3)}"
        if part not in parts:
            parts.append(part)
    return f"Shown: {'; '.join(parts)}." if parts else ""


def _hidden(plot: Timeline) -> str:
    """The categories hidden (``plot.hidden``) that a layer has, by color column: "Hidden:
    info (level)."."""
    by: dict[str, list[str]] = {}
    for layer in plot._spec["layers"]:
        legend = layer.get("color", {}).get("legend") or {}
        if legend.get("kind") != "categories" or not legend.get("hideable"):
            continue
        off = set(plot.hidden.get(legend["title"], ()))
        for item in legend["items"]:
            labels = by.setdefault(legend["title"], [])
            if item["label"] in off and item["label"] not in labels:
                labels.append(item["label"])
    parts = [
        f"{_join(labels)} ({title})" if title else _join(labels)
        for title, labels in by.items()
        if labels
    ]
    return f"Hidden: {'; '.join(parts)}." if parts else ""


def _kind(rec: Any) -> str:
    if isinstance(rec, ev.EventsRecord):
        return "events"
    if isinstance(rec, vl.ValuesRecord):
        return rec.kind
    assert isinstance(rec, iv.IntervalsRecord)
    if rec.nesting is not None:
        return "flame"
    if rec.chained or rec.states is not None:
        return "states"
    if len(rec.links) or rec.progress is not None or rec.name == "tasks":  # gantt()'s layer
        return "gantt"
    if rec.tree is not None and rec.durations:
        return "trace"
    return "bars"


def _noun(rec: Any, n: int) -> str:
    """What the header calls a layer's marks: events, samples, or bars by the layer's name."""
    if isinstance(rec, ev.EventsRecord):
        return "event" if n == 1 else "events"
    if isinstance(rec, vl.ValuesRecord):
        return "sample" if n == 1 else "samples"
    return rec.name


def _noun_of(noun: str, n: int) -> str:
    """Events and samples by their number; bars are called by their layer's name."""
    return noun[:-1] if n == 1 and noun in ("events", "samples") else noun


def _n(v: float, precision: int = 4) -> str:
    """A number as a screen reader reads it best: whole numbers grouped by commas, others
    to ``precision`` significant digits."""
    v = float(v)
    if abs(v) < 1e15 and (v.is_integer() or abs(v) >= 10**precision):
        return f"{round(v):,}"
    return ax.fmt_number(v, precision)


def _join(items: Sequence[str]) -> str:
    if len(items) <= 2:
        return " and ".join(items)
    return ", ".join(items[:-1]) + ", and " + items[-1]


def _lanes(names: Sequence[str], lanes: dict[str, Any]) -> str:
    n = len(names)
    if n <= 1:
        return ""
    tree = " in a tree" if lanes.get("tree") else ""
    shown = list(names[:LANES_NAMED])
    if n > LANES_NAMED:
        shown = [*shown[: LANES_NAMED - 1], f"and {n - LANES_NAMED + 1:,} more"]
    return f" on {n:,} lanes{tree} ({', '.join(shown)})"


def _folded(names: Sequence[str], lanes: dict[str, Any]) -> str:
    """A plot folded by day (``fold="day"``), as a phrase: " on 2 lanes (a, b), each of 5
    days (Mon Oct 5 to Fri Oct 9, 2026) over one 24-hour axis"."""
    headers = set((lanes.get("tree") or {}).get("header") or [])
    days = [names[h] for h in sorted(headers)]
    own = list(dict.fromkeys(n for i, n in enumerate(names) if i not in headers))
    if not days:
        return ""
    if len(days) == 1:
        return f"{_lanes(own, {})} on {days[0]}, over a 24-hour axis"
    first = days[0].rsplit(",", 1)[0]  # (the year once, at the end)
    days_ = f"{len(days):,} days ({first} to {days[-1]})"
    return f"{_lanes(own, {})}, each of {days_} over one 24-hour axis"


# ---------------------------------------------------------------------- time


def _time(base: TimeBase | None, spec: dict[str, Any]) -> str:
    """The time the data covers, as a phrase: " from 08:00 to 09:00 on October 12, 2026"."""
    if base is None:
        return ", in order (without times)"
    lo, hi = (float(v) for v in spec["time"]["extent"])
    if not (np.isfinite(lo) and np.isfinite(hi)):
        return ""
    lo, hi = base.unplace(lo), base.unplace(hi)  # (skip=: positions to times)
    if base.kind == "number":
        return (
            f" at {_n(base.origin + lo)}"
            if lo == hi
            else f" from {_n(base.origin + lo)} to {_n(base.origin + hi)}"
        )
    per = UNITS[base.unit]
    if base.kind == "duration":
        a, b = (_duration(base.origin_ns + v * per) for v in (lo, hi))
        return f" at {a}" if lo == hi else f" from {a} to {b}"
    a_ns, b_ns = (base.origin_ns + round(v * per) for v in (lo, hi))
    return _dates(a_ns, b_ns, base.timezone)


def _duration(ns: float) -> str:
    return "0" if ns == 0 else ax.format_duration(ns, 0, False, 4)


CLOCK = [(0, ax.MINUTE), (2, ax.SECOND), (3, 10**6), (6, 10**3), (9, 0)]
"""Digits of a time of day (``_clock``: 0 hours and minutes, 2 with seconds, more with a
fraction of a second) and the step each shows."""


def _dates(a_ns: int, b_ns: int, tz: str) -> str:
    span = b_ns - a_ns
    a = ax.parts_at(a_ns / 1e6, tz)
    b = ax.parts_at(b_ns / 1e6, tz)
    zone = "" if tz == "UTC" else f" ({tz})"
    if span >= 2 * ax.DAY:
        if a[0] == b[0]:
            return f" from {_day(a, year=False)} to {_day(b)}{zone}"
        return f" from {_day(a)} to {_day(b)}{zone}"
    if span == 0:  # one instant: as precise as it is
        digits = next(d for d, step in CLOCK if a_ns % step == 0)
        return f" at {_clock(a_ns, a, digits)} on {_day(a)}{zone}"
    # a tenth of the span shows: minutes for an hour, seconds for a minute, and so on
    digits = next(d for d, step in CLOCK if span >= 10 * step)
    if a[:3] == b[:3]:
        return f" from {_clock(a_ns, a, digits)} to {_clock(b_ns, b, digits)} on {_day(a)}{zone}"
    return (
        f" from {_day(a)}, {_clock(a_ns, a, digits)} to {_day(b)}, {_clock(b_ns, b, digits)}{zone}"
    )


def _day(p: tuple[int, ...], *, year: bool = True) -> str:
    day = f"{MONTHS[p[1] - 1]} {p[2]}"
    return f"{day}, {ax.year_label(p[0])}" if year else day


def _clock(ns: int, p: tuple[int, ...], digits: int) -> str:
    """The time of day: hours and minutes, with seconds (``digits`` 2) and a fraction."""
    text = f"{p[3]:02d}:{p[4]:02d}"
    if digits >= 2:
        text += f":{p[5]:02d}"
    if digits > 2:
        text += "." + f"{ns % 10**9:09d}"[:digits]
    return text


# ---------------------------------------------------------------------- what it shows


def _colors(g: summaries.Groups, who: str) -> str:
    """ "Colored by level: info 2,201, warning 31, and error 24." (in the legend's order)."""
    if g.color_title is None:
        return ""
    totals: dict[str, int] = {}
    for cat, n in zip(g.category, g.count.tolist(), strict=True):
        if cat is not None:
            totals[cat] = totals.get(cat, 0) + int(n)
    if len(totals) < 2:
        return ""
    who = f"{who[:1].upper()}{who[1:]} colored" if who else "Colored"
    if len(totals) > CATEGORIES_NAMED:  # ids, names: their counts tell little
        return f"{who} by {g.color_title} ({len(totals):,} categories)."
    return f"{who} by {g.color_title}: {_join([f'{c} {n:,}' for c, n in totals.items()])}."


def _values(rec: vl.ValuesRecord, *, several: bool) -> str:
    v = rec.values[np.isfinite(rec.values)]
    who = f"Values of {rec.name}" if several and rec.name != "values" else "Values"
    if not len(v):
        return f"{who}: none."
    lo, hi = float(v.min()), float(v.max())
    return f"{who} from {_n(lo, 3)} to {_n(hi, 3)}." if lo != hi else f"{who}: all {_n(lo, 3)}."


def _most(layers: dict[str, Any], groups: dict[str, summaries.Groups], lanes: int) -> str:
    """ "Most events: gateway (1,200)." for the largest layer, when one lane leads."""
    if lanes < 3:
        return ""
    name = max(layers, key=lambda k: len(layers[k].rows))
    g = groups[name]
    per: dict[str, int] = {}
    for lane, n in zip(g.lane, g.count.tolist(), strict=True):
        per[lane] = per.get(lane, 0) + int(n)
    top = sorted(per.items(), key=lambda kv: -kv[1])
    if len(top) < 2 or top[0][1] == top[1][1] or top[0][1] < 2:
        return ""
    return f"Most {_noun(layers[name], 2)}: {top[0][0]} ({top[0][1]:,})."
