"""What a tooltip shows of a row: its tooltip columns as text, or a template of them filled
in (``tooltip="{request} · {bytes:,} B\\n{user}"``).

Numbers are grouped by thin spaces as the axis writes them ("1 234 567") and set right, so
their digits line up; durations are written in the units the measures use ("1.25 s"). The
browser adds what it has itself (the lane, the time, the color's category): see
``picking.showTooltip``.
"""

from __future__ import annotations

import datetime as dt
import string
from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np

from anytimeline import axis as ax
from anytimeline.styling import label

NUMBER = "atl-tip-num"
"""The class of a row whose value is a number: set right."""


def split(value: str | Sequence[str] | None) -> tuple[list[str] | None, str | None]:
    """``tooltip=`` as columns and a template: a list of names, one name, or a template (a
    text with ``{column}`` fields), whose columns are its fields."""
    if value is None:
        return None, None
    if isinstance(value, str):
        if "{" not in value:
            return [value], None
        return fields(value), value
    if not all(isinstance(v, str) for v in value):
        raise TypeError(f"tooltip takes column names or a template, got {value!r}")
    return list(value), None


def fields(template: str) -> list[str]:
    """The columns a template names, in order, each once."""
    try:
        parts = list(string.Formatter().parse(template))
    except ValueError as err:
        raise ValueError(f"tooltip={template!r} is not a template: {err}") from None
    names = [f for _, f, _, _ in parts if f]
    if not names:
        raise ValueError(f"tooltip={template!r} names no column: write them as {{column}}")
    return list(dict.fromkeys(names))


def cell(value: Any) -> tuple[str, bool]:
    """A value as a tooltip writes it, and whether it is a number (set right)."""
    if value is None:
        return "–", False
    if isinstance(value, bool | np.bool_):
        return str(bool(value)), False
    if isinstance(value, np.timedelta64):
        if np.isnat(value):
            return "–", False
        return ax.format_duration(float(value.astype("timedelta64[ns]").astype(np.int64)), 0), True
    if isinstance(value, dt.timedelta):
        return ax.format_duration(value.total_seconds() * 1e9, 0), True
    if isinstance(value, np.datetime64):
        if np.isnat(value):
            return "–", False
        text = str(value).replace("T", " ")
        if "." in text:  # the fraction to the last group of three that is not zeros
            whole, frac = text.split(".", 1)
            while frac.endswith("000"):
                frac = frac[:-3]
            text = f"{whole}.{frac}" if frac else whole
        return text, False
    if isinstance(value, int | np.integer):
        return ax.fmt_number(float(value)), True
    if isinstance(value, float | np.floating):
        v = float(value)
        return ("–", False) if v != v else (ax.fmt_number(v), True)
    return label(value), False


def row(name: str, value: Any) -> list[str]:
    """A tooltip row: name and text, and NUMBER for a number."""
    text, number = cell(value)
    return [name, text, NUMBER] if number else [name, text]


def fill(template: str, values: Mapping[str, Any]) -> str:
    """A template filled in with a row's values: a field with a format (``{bytes:,}``,
    ``{time:%H:%M}``) is formatted by Python, one without as a tooltip writes it; a value
    the format does not take (a missing one) as a tooltip writes it."""
    out = []
    for text, name, spec, conversion in string.Formatter().parse(template):
        out.append(text)
        if name is None:
            continue
        value = values.get(name)
        if isinstance(value, np.datetime64) and not np.isnat(value) and spec:
            value = value.astype("datetime64[us]").astype(object)  # "{time:%H:%M}"
        if conversion == "r":
            out.append(repr(value))
        elif spec and value is not None:
            try:
                out.append(format(value, spec))
            except (TypeError, ValueError):
                out.append(cell(value)[0])
        else:
            out.append(cell(value)[0])
    return "".join(out)


def rows(tooltip: Mapping[str, np.ndarray], template: str | None, pos: int) -> list[list[str]]:
    """The tooltip rows of a layer's row at ``pos`` (in its record's arrays): a row per
    column, or the template filled in (a row without a name, its lines in its text)."""
    if template is not None:
        return [["", fill(template, {n: v[pos] for n, v in tooltip.items()})]]
    return [row(name, values[pos]) for name, values in tooltip.items()]
