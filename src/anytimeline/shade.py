"""Shaded stretches of time (``Timeline(shade=...)``): weekends, hours of every day and ranges
of time, as a tint behind the marks; and skipped ones (``skip=``), taken out of the axis.

Python checks the setting and sends it as the browser reads it (``spec.time.shade``): whether
weekends are shaded, each day's hours in minutes, and the ranges in ticks, merged. The
browser (``shade.ts``) works out the repeating stretches in view; ``stretches`` does the
same for pictures, by the same rules.
"""

from __future__ import annotations

import re
from collections.abc import Iterable, Mapping, Sequence
from typing import TYPE_CHECKING, Any

import numpy as np

from anytimeline import axis as ax
from anytimeline import data as tables
from anytimeline.timebase import Skip, times

if TYPE_CHECKING:
    from anytimeline.timebase import TimeBase

NIGHTS = "18:00-06:00"
"""What ``"nights"`` shades."""

MIN_STRIPE_PX = 4.0
"""Repeating stretches are drawn while each is at least this wide (``shade.ts``)."""

SHADE_ALPHA = 0.1
"""The tint: the theme's muted color at this opacity, once over all stretches."""

DAY_MS = 86_400_000

_HOURS = re.compile(r"^\s*(\d{1,2}):(\d{2})\s*(?:-|–|to)\s*(\d{1,2}):(\d{2})\s*$")

_EXAMPLE = '"weekends", "nights", "18:00-06:00", a (start, end) tuple or a table'


def _minutes(h: str, m: str, text: str) -> int:
    hours, minutes = int(h), int(m)
    if minutes >= 60 or hours > 24 or (hours == 24 and minutes):
        raise ValueError(f"shade: {text!r} has a time of day that does not exist")
    return hours * 60 + minutes


def hours(text: str) -> tuple[int, int] | None:
    """``"HH:MM-HH:MM"`` as minutes of the day (start, end); None: not hours."""
    if text.strip() == "nights":
        text = NIGHTS
    got = _HOURS.match(text)
    if got is None:
        return None
    a = _minutes(got[1], got[2], text)
    b = _minutes(got[3], got[4], text)
    if a % 1440 == b % 1440:
        raise ValueError(f"shade: {text!r} starts where it ends; for the whole day use a range")
    return a % 1440, b


def _is_table(value: Any) -> bool:
    if isinstance(value, Mapping):
        return True
    try:
        import narwhals as nw

        nw.from_native(value)
    except TypeError:
        return False
    return True


def _item(value: Any, name: str) -> Any:
    """One stretch as kept: a rule's text, a (start, end) tuple, or a table read once."""
    if isinstance(value, str):
        if value.strip() == "weekends" or hours(value) is not None:
            return value
        raise ValueError(f"{name} takes {_EXAMPLE}, got {value!r}")
    if isinstance(value, tuple):
        if len(value) != 2 or any(v is None for v in value):
            raise ValueError(f"{name}: a range is a (start, end) tuple, got {value!r}")
        return value
    if _is_table(value):
        value = tables.read_once(value, "start", "end")  # a lazy table: read here, once
        table = tables.frame(value)
        missing = [c for c in ("start", "end") if c not in tables.column_names(table)]
        if missing:
            raise ValueError(
                f"{name}: a table of ranges has 'start' and 'end' columns; this one has no "
                f"{' or '.join(repr(c) for c in missing)} (rename its columns first), "
                f"columns: {tables.column_names(table)}"
            )
        return value
    raise TypeError(f"{name} takes {_EXAMPLE}, got {value!r}")


def check(value: Any, name: str) -> Any:
    """``shade=`` as kept: None, one stretch, or a list of them (as given; a lazy table
    read)."""
    if value is None:
        return None
    if isinstance(value, list):
        out = []
        for v in value:
            if isinstance(v, list):
                raise TypeError(f"{name}: a range is a (start, end) tuple, not a list, got {v!r}")
            if isinstance(v, str) and hours(v) is None and v.strip() != "weekends":
                raise ValueError(
                    f"{name} takes {_EXAMPLE}, got {v!r}; for a range from one time to "
                    "another, use a tuple: (start, end)"
                )
            out.append(_item(v, name))
        return out or None
    return _item(value, name)


def _items(value: Any) -> list[Any]:
    return list(value) if isinstance(value, list) else [value]


def _table_ticks(table: Any, base: TimeBase, name: str) -> list[tuple[float, float]]:
    table = tables.frame(tables.read_once(table, "start", "end"))
    got = []
    for column in ("start", "end"):
        t = times(tables.column(table, column), timezone=tables.time_zone(table, column))
        if t.kind != base.kind:
            raise TypeError(
                f"{name}: the table's {column!r} holds {t.kind}s, but the plot's times are "
                f"{base.kind}s"
            )
        got.append((base.ticks(t), t.valid))
    (a, va), (b, vb) = got
    keep = va & vb
    return list(zip(a[keep].tolist(), b[keep].tolist(), strict=True))


def merged(ranges: Iterable[tuple[float, float]]) -> list[list[float]]:
    """Ranges sorted and joined where they touch or overlap (each start before its end)."""
    out: list[list[float]] = []
    for a, b in sorted((min(a, b), max(a, b)) for a, b in ranges):
        if out and a <= out[-1][1]:
            out[-1][1] = max(out[-1][1], b)
        else:
            out.append([a, b])
    return out


def spec(value: Any, base: TimeBase | None, name: str = "shade") -> dict[str, Any] | None:
    """``spec.time.shade``: ``weekends``, ``hours`` (minutes of the day: start, end; an end
    before the start runs past midnight) and ``ranges`` (ticks, merged)."""
    if value is None or base is None:
        return None
    weekends = False
    daily: list[list[int]] = []
    ranges: list[tuple[float, float]] = []
    for item in _items(value):
        if isinstance(item, str):
            if base.kind != "datetime":
                raise TypeError(
                    f"{name}: {item!r} needs a plot of datetimes, and this one's times are "
                    f"{base.kind}s; a range (start, end) shades any time"
                )
            got = hours(item)
            if got is None:
                weekends = True
            elif list(got) not in daily:
                daily.append(list(got))
        elif isinstance(item, tuple):
            try:
                ranges.append((base.to_ticks(item[0]), base.to_ticks(item[1])))
            except (TypeError, ValueError) as e:
                raise TypeError(
                    f"{name}: the range {item!r} is not of the plot's times: {e}"
                ) from e
        else:
            ranges.extend(_table_ticks(item, base, name))
    return {"weekends": weekends, "hours": daily, "ranges": merged(ranges)}


def _ms(axis: ax.TimeAxis, x: float) -> float:
    return axis.ns_of(x) / 1e6


def _tick(axis: ax.TimeAxis, ms: float) -> float:
    return axis.tick_of(round(ms * 1e6))


def _at(y: int, mo: int, d: int, minutes: int, tz: str) -> int:
    """The instant (ms) of a local day's minute (past 1440: the days after)."""
    days, rest = divmod(minutes, 1440)
    return ax.local_to_utc(y, mo, d + days, rest // 60, rest % 60, 0, tz)


def repeating(
    shade: Mapping[str, Any], axis: ax.TimeAxis, left: float, right: float, px_per_tick: float
) -> list[tuple[float, float]]:
    """The weekends and hours between ``left`` and ``right`` (ticks) wide enough to draw."""
    if axis.kind != "datetime" or not right > left:
        return []
    px_per_ms = px_per_tick * 1e6 / axis.per_ns
    wide = MIN_STRIPE_PX / px_per_ms  # the narrowest stretch drawn, in ms
    weekends = bool(shade.get("weekends")) and wide <= 2 * DAY_MS
    daily = [h for h in shade.get("hours") or [] if (h[1] - h[0]) % 1440 * 60_000 >= wide]
    if not weekends and not daily:
        return []
    lo, hi = _ms(axis, left), _ms(axis, right)
    y, mo, d, *_ = ax.parts_at(lo - DAY_MS, axis.tz)
    out: list[tuple[float, float]] = []
    k = 0
    while True:
        start = _at(y, mo, d + k, 0, axis.tz)
        if start > hi:
            break
        if weekends and ax._weekday(ax._days_from_civil(y, mo, 1) + d + k - 1) in (0, 6):
            out.append((start, _at(y, mo, d + k + 1, 0, axis.tz)))
        for a, b in daily:
            end = b if b > a else b + 1440
            out.append((_at(y, mo, d + k, a, axis.tz), _at(y, mo, d + k, end, axis.tz)))
        k += 1
    return [(_tick(axis, a), _tick(axis, b)) for a, b in out if b > lo and a < hi]


def stretches(
    shade: Mapping[str, Any] | None,
    axis: ax.TimeAxis,
    left: float,
    right: float,
    px_per_tick: float,
) -> list[list[float]]:
    """What is shaded between ``left`` and ``right`` (ticks): the repeating stretches wide
    enough to draw and the ranges, merged."""
    if not shade:
        return []
    ranges: Sequence[Sequence[float]] = shade.get("ranges") or []
    lo = int(np.searchsorted([r[1] for r in ranges], left, "left"))
    near = [(a, b) for a, b in ranges[lo:] if a < right] if ranges else []
    return merged([*repeating(shade, axis, left, right, px_per_tick), *near])


def skipped(value: Any, base: TimeBase, lo: float, hi: float, name: str = "skip") -> Skip | None:
    """``skip=``'s stretches between ``lo`` and ``hi`` (plain ticks: the data's first and
    last time), merged; None: none."""
    if value is None or not hi > lo:
        return None
    plain = base.skipping(None)
    rules = spec(value, plain, name)
    assert rules is not None
    axis = ax.TimeAxis(plain.spec((lo, hi)))
    every = repeating(rules, axis, lo, hi, float("inf"))  # however narrow
    out = [
        [max(a, lo), min(b, hi)]
        for a, b in merged([*every, *rules["ranges"]])
        if b > lo and a < hi and min(b, hi) > max(a, lo)
    ]
    return Skip(out) if out else None
