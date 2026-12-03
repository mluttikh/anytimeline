"""anytimeline: GPU-accelerated timeline and event charts for notebooks."""

from __future__ import annotations

from typing import Any

from anytimeline.defaults import defaults, get_defaults, reset_defaults, set_defaults
from anytimeline.page import html_script, save_html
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
    Route,
    Stem,
    ValueAt,
    end,
    start,
    value,
)
from anytimeline.plot import Timeline
from anytimeline.presets import compare_traces, gantt, story
from anytimeline.styling import PATTERNS, SYMBOLS
from anytimeline.themes import Theme
from anytimeline.view import PointerEvent, View

__version__ = "0.11.0"

__all__ = [
    "PATTERNS",
    "SYMBOLS",
    "Annotation",
    "Axis",
    "Connection",
    "Edge",
    "Lanes",
    "Measure",
    "MeasureChain",
    "MeasureEach",
    "MeasureFrom",
    "MeasureGaps",
    "MeasureRule",
    "PointerEvent",
    "Route",
    "Stem",
    "Theme",
    "Timeline",
    "ValueAt",
    "View",
    "__version__",
    "compare_traces",
    "defaults",
    "end",
    "gantt",
    "get_defaults",
    "html_script",
    "reset_defaults",
    "save_html",
    "set_defaults",
    "start",
    "story",
    "value",
]

_GONE = {
    "Marker": "Annotation: plot.annotate(time, text=label) draws a line across all lanes",
}
"""Names removed from the package, and what replaced them."""


def __getattr__(name: str) -> Any:
    if name in _GONE:
        raise AttributeError(f"anytimeline.{name} is now {_GONE[name]} (see the changelog)")
    raise AttributeError(f"module 'anytimeline' has no attribute {name!r}")
