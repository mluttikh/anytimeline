"""The Python that makes a plot as it is now (``Timeline.code``): its settings, its layers'
calls with their arguments, and what was done to it in the plot (the view, hidden
categories, ranges shown, the selection, the notes)."""

from __future__ import annotations

import dataclasses
import datetime as dt
import inspect
import json
import keyword
import math
from collections.abc import Mapping
from pathlib import PurePath
from typing import TYPE_CHECKING, Any

import numpy as np

from anytimeline.notes import Edge

if TYPE_CHECKING:
    from anytimeline.plot import Timeline

WIDTH = 100
"""A call longer than this many characters gets a line per argument."""

LATER = ("hidden", "hidden_lanes", "pinned", "shown", "selection", "notes")
"""Settings set after the layers (they name the layers' categories, rows and marks)."""


class NotCode(Exception):
    """A value that has no Python source (a function, a table)."""


class Writer:
    """Values as Python source, remembering the modules they need."""

    def __init__(self) -> None:
        self.imports: set[str] = set()

    def value(self, v: Any) -> str:
        if v is None or isinstance(v, bool):
            return repr(v)
        if isinstance(v, np.generic) and not isinstance(v, np.datetime64 | np.timedelta64):
            return self.value(v.item())
        if isinstance(v, int):
            return repr(v)
        if isinstance(v, float):
            if math.isnan(v):
                return 'float("nan")'
            if math.isinf(v):
                return 'float("inf")' if v > 0 else 'float("-inf")'
            return repr(v)
        if isinstance(v, str):
            return json.dumps(v, ensure_ascii=False)
        if isinstance(v, PurePath):
            return self.value(str(v))
        if isinstance(v, np.datetime64 | np.timedelta64):
            self.imports.add("numpy")
            kind = "datetime64" if isinstance(v, np.datetime64) else "timedelta64"
            unit, _ = np.datetime_data(v.dtype)
            if kind == "datetime64":
                return f'np.datetime64("{np.datetime_as_string(v)}")'
            return f'np.timedelta64({int(v.astype("int64"))}, "{unit}")'
        if isinstance(v, dt.datetime | dt.date | dt.time | dt.timedelta):
            if getattr(v, "tzinfo", None) is not None:
                raise NotCode(f"a {type(v).__name__} with a time zone")
            self.imports.add("datetime")
            return repr(v)
        if isinstance(v, np.ndarray):
            return self.value(v.tolist())
        if isinstance(v, list):
            return "[" + ", ".join(self.value(x) for x in v) + "]"
        if isinstance(v, tuple):
            inner = ", ".join(self.value(x) for x in v)
            return f"({inner},)" if len(v) == 1 else f"({inner})"
        if isinstance(v, set | frozenset):
            if not v:
                return "set()"
            return "{" + ", ".join(sorted(self.value(x) for x in v)) + "}"
        if isinstance(v, Mapping):
            pairs = (f"{self.value(k)}: {self.value(x)}" for k, x in v.items())
            return "{" + ", ".join(pairs) + "}"
        if isinstance(v, Edge):
            args = [self.value(v.row)]
            if v.layer is not None:
                args.append(self.value(v.layer))
            return f"atl.{v.side}({', '.join(args)})"
        if dataclasses.is_dataclass(v) and not isinstance(v, type):
            return self.dataclass(v)
        raise NotCode(f"a {type(v).__name__}")

    def dataclass(self, v: Any) -> str:
        head, args = self.parts(v)
        return f"{head}({', '.join(args)})"

    def parts(self, v: Any) -> tuple[str, list[str]]:
        """An anytimeline object (View, Axis, Measure, ...) as ``atl.Name`` and the fields it
        was given: those it needs by place, the others by name."""
        import anytimeline

        cls = type(v)
        if getattr(anytimeline, cls.__name__, None) is not cls:
            raise NotCode(f"a {cls.__name__}")
        args = []
        for f in dataclasses.fields(v):
            if not f.init:
                continue
            value = getattr(v, f.name)
            if f.default is not dataclasses.MISSING:
                default = f.default
            elif f.default_factory is not dataclasses.MISSING:
                default = f.default_factory()
            else:
                default = dataclasses.MISSING
            if default is dataclasses.MISSING:
                args.append(self.value(value))
            elif not _same(value, default):
                args.append(f"{f.name}={self.value(value)}")
        return f"atl.{cls.__name__}", args

    def statement(self, start: str, v: Any, indent: str = "") -> str:
        """``start`` and a value, an object's fields a line each when it is too long."""
        if dataclasses.is_dataclass(v) and not isinstance(v, type) and not isinstance(v, Edge):
            head, args = self.parts(v)
            return self.call(f"{start}{head}", args, indent)
        return f"{indent}{start}{self.value(v)}"

    def call(self, head: str, args: list[str], indent: str = "") -> str:
        """``head(args)``: on one line, or a line per argument when it is too long."""
        one = f"{indent}{head}({', '.join(args)})"
        if len(one) <= WIDTH and "\n" not in one:
            return one
        inner = "".join(f"{indent}    {a},\n" for a in args)
        return f"{indent}{head}(\n{inner}{indent})"


def _same(a: Any, b: Any) -> bool:
    if a is b:
        return True
    try:
        return bool(type(a) is type(b) and a == b)
    except Exception:  # arrays compare element-wise
        return False


def _identifier(name: str, taken: set[str]) -> str:
    """A variable name for a layer's table: its name, made an identifier."""
    word = "".join(c if c.isalnum() or c == "_" else "_" for c in name).strip("_") or "data"
    if word[0].isdigit():
        word = f"data_{word}"
    if keyword.iskeyword(word) or word in taken:
        word = f"{word}_data"
    return word


def tables(plot: Timeline, data: str | Mapping[str, str] | None) -> dict[str, str]:
    """Each layer's table as a variable name: ``data`` (one name, or one per layer); else
    ``data`` when the layers share a table, or each layer's name."""
    layers = plot.layers
    if isinstance(data, str):
        return dict.fromkeys(layers, data)
    given = dict(data or {})
    unknown = [n for n in given if n not in layers]
    if unknown:
        raise ValueError(f"data= names no layer {unknown[0]!r}; layers: {layers}")
    out: dict[str, str] = {}
    seen: dict[int, str] = {}  # a table shared by layers: one name
    shared = len({id(plot._tables[n]) for n in layers}) == 1
    taken = {"plot", "atl", "np", "datetime"}
    for n in layers:
        if n in given:
            out[n] = given[n]
            continue
        key = id(plot._tables[n])
        if key not in seen:
            seen[key] = "data" if shared else _identifier(n, taken)
            taken.add(seen[key])
        out[n] = seen[key]
    return out


def _view(plot: Timeline, w: Writer, name: str) -> str | None:
    """``atl.View(...)`` of what the plot shows, its ends as exact as its span needs; None
    for the whole timeline from the top."""
    from anytimeline.view import View

    shown = plot._view_shown
    if shown is None:
        return None if plot._view == View() else w.statement(f"{name}.view = ", plot._view)
    t0, t1 = shown["range"]
    lo, hi = (float(x) for x in plot._spec["time"]["extent"])
    span = t1 - t0
    whole = abs(t0 - lo) <= span / 1000 and abs(t1 - hi) <= span / 1000
    names = [str(n) for n in plot._spec.get("lanes", {}).get("names", [])]
    lanes = shown.get("lanes")
    top = lanes[0] if lanes and names and lanes[0] != names[0] else None
    if whole and top is None:
        return None
    args = []
    if not whole:
        args += [_time(plot, t0, span, w), _time(plot, t1, span, w)]
    if top is not None:
        args.append(f"lanes={w.value((top,))}")
    return w.call(f"{name}.view = atl.View", args)


def _time(plot: Timeline, tick: float, span: float, w: Writer) -> str:
    """A time of the view as Python, rounded to the coarsest unit that keeps it within a
    thousandth of the view's span: an ISO string, a numpy duration, or a number."""
    base = plot._base
    if base is None or base.kind == "number":
        value = float(base.to_value(tick)) if base is not None else tick
        digits = max(0, -math.floor(math.log10(span / 1000))) if span > 0 else 6
        return w.value(round(value, digits))
    exact = base.to_value(tick)
    kind = "datetime64" if base.kind == "datetime" else "timedelta64"
    ns = int(exact.astype(f"{kind}[ns]").astype("int64"))
    for unit, per in ROUNDING:
        near = np.array(round(ns / per) * per, dtype="int64").astype(f"{kind}[ns]")
        near = near.astype(f"{kind}[{unit}]")[()]
        if abs(base.to_ticks(near) - tick) <= span / 1000:
            break
    if base.kind == "datetime":
        return w.value(str(np.datetime_as_string(near)))
    return w.value(near)


ROUNDING = (
    ("D", 86_400_000_000_000),
    ("h", 3_600_000_000_000),
    ("m", 60_000_000_000),
    ("s", 1_000_000_000),
    ("ms", 1_000_000),
    ("us", 1_000),
    ("ns", 1),
)
"""The units a view's ends round to, coarsest first."""


def code(plot: Timeline, data: str | Mapping[str, str] | None = None, name: str = "plot") -> str:
    """The plot as Python; see ``Timeline.code``."""
    from anytimeline import settings as st
    from anytimeline.plot import Timeline

    if not name.isidentifier() or keyword.iskeyword(name):
        raise ValueError(f"name= is the plot's variable: a Python name, got {name!r}")
    w = Writer()
    lines: list[str] = []
    todo: list[str] = []

    def arg(key: str, value: Any, where: str) -> str:
        try:
            return f"{key}={w.value(value)}"
        except NotCode as e:
            todo.append(f"# {where}: {key}= is {e}: put it in place of the ...")
            return f"{key}=..."

    # the plot's settings, those not as they start
    hooks = st.hooks(Timeline)
    params = inspect.signature(Timeline.__init__).parameters
    args = []
    for key in params:
        if key == "self":
            continue
        if key == "time_unit":
            if plot._time_unit is not None:
                args.append(arg(key, plot._time_unit, "Timeline"))
            continue
        setting = hooks.settings.get(key)
        if setting is None or key in LATER:
            continue
        value = getattr(plot, key)
        if key == "theme" and value == type(value)(base=value.base):
            value = value.base  # a built-in theme, by its name
        if st.same(value, setting.default) or (key == "theme" and value == "auto"):
            continue
        args.append(arg(key, value, "Timeline"))
    lines.append(w.call(f"{name} = atl.Timeline", args))

    # the layers, in their order, with their arguments
    names = tables(plot, data)
    for layer in plot.layers:
        method, _ = plot._calls[layer]
        given = plot.arguments(layer)
        call = [names[layer]]
        call += [arg(k, v, f"{layer!r}") for k, v in given.items()]
        own = inspect.signature(getattr(Timeline, method)).parameters["name"].default
        if layer != own:
            call.append(f"name={w.value(layer)}")
        lines.append(w.call(f"{name}.{method}", call))

    # what was done to it: the view, what is hidden and shown, the selection, the notes
    view = _view(plot, w, name)
    if view is not None:
        lines.append(view)
    for key in ("hidden", "hidden_lanes", "pinned", "shown", "selection"):
        value = getattr(plot, key)
        if value:
            lines.append(f"{name}.{key} = {arg(key, value, key).split('=', 1)[1]}")
    if plot.notes:
        notes = []
        for k, note in enumerate(plot.notes):
            try:
                notes.append(w.statement("", note, "    "))
            except NotCode as e:
                todo.append(f"# notes[{k}] is {e}: put it in place of the ...")
                notes.append("    ...")
        lines.append(f"{name}.notes = [\n" + "".join(f"{n},\n" for n in notes) + "]")

    head = ["import anytimeline as atl"]
    if "datetime" in w.imports:
        head[:0] = ["import datetime", ""]
    if "numpy" in w.imports:
        head.append("import numpy as np")
    return "\n".join([*head, "", *todo, *lines]) + "\n"
