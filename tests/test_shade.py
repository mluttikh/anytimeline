"""shade=: weekends, hours of every day and ranges tinted behind the marks."""

from __future__ import annotations

import datetime as dt
import re

import numpy as np
import pandas as pd
import polars as pl
import pytest

import anytimeline as atl
from anytimeline import axis as ax
from anytimeline import shade

# two weeks of events, Monday 5 to Monday 19 October 2026 (UTC), one every 97 minutes
TIMES = np.arange(
    np.datetime64("2026-10-05T00:00"), np.datetime64("2026-10-19T00:00"), np.timedelta64(97, "m")
)
DATA = {"time": TIMES, "lane": np.where(np.arange(len(TIMES)) % 2 == 0, "a", "b")}
TINT = re.compile(r'<rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)" height="[\d.]+" '
                  r'fill="#5e6875" fill-opacity="0.1"/>')  # fmt: skip


def plot(value: object, **settings: object) -> atl.Timeline:
    return atl.Timeline(shade=value, **settings).events(DATA, lane="lane")  # ty: ignore[invalid-argument-type]


def local(spec: dict, pairs: list[list[float]]) -> list[tuple[str, str]]:
    """Stretches as local wall times ("2026-10-09 18:00")."""
    axis = ax.TimeAxis(spec["time"])

    def at(x: float) -> str:
        y, mo, d, h, mi, _ = ax.parts_at(axis.ns_of(x) / 1e6, axis.tz)
        return f"{y}-{mo:02}-{d:02} {h:02}:{mi:02}"

    return [(at(a), at(b)) for a, b in pairs]


def test_the_rules_reach_the_browser() -> None:
    p = plot(["weekends", "nights", "09:00 - 09:30", "22:00–24:00", "07:00 to 08:00"])
    s = p._spec["time"]["shade"]
    assert s == {
        "weekends": True,
        "hours": [[1080, 360], [540, 570], [1320, 1440], [420, 480]],
        "ranges": [],
    }
    assert plot("weekends")._spec["time"]["shade"]["hours"] == []
    assert plot(None)._spec["time"]["shade"] is None
    assert atl.Timeline().events(DATA, lane="lane")._spec["time"]["shade"] is None


def test_ranges_from_tuples_and_tables_are_merged_ticks() -> None:
    table = pd.DataFrame(
        {
            "start": pd.to_datetime(["2026-10-07 10:00", "2026-10-07 11:00", "2026-10-12 00:00"]),
            "end": pd.to_datetime(["2026-10-07 12:00", "2026-10-07 13:00", None]),
        }
    )
    p = plot([("2026-10-06 08:00", dt.datetime(2026, 10, 6, 9, tzinfo=dt.UTC)), table])
    s = p._spec["time"]["shade"]
    assert s["weekends"] is False
    assert local(p._spec, s["ranges"]) == [
        ("2026-10-06 08:00", "2026-10-06 09:00"),
        ("2026-10-07 10:00", "2026-10-07 13:00"),  # two that overlap: one; no end: none
    ]
    # Polars, lazily too; read once
    lazy = pl.LazyFrame(
        {
            "start": [dt.datetime(2026, 10, 8, tzinfo=dt.UTC)],
            "end": [dt.datetime(2026, 10, 9, tzinfo=dt.UTC)],
        }
    )
    p = plot(lazy)
    assert isinstance(p.shade, pl.DataFrame)  # read, once
    assert local(p._spec, p._spec["time"]["shade"]["ranges"]) == [
        ("2026-10-08 00:00", "2026-10-09 00:00")
    ]


def test_changing_it_changes_the_spec() -> None:
    p = plot("weekends")
    p.shade = "nights"
    assert p._spec["time"]["shade"]["hours"] == [[1080, 360]]
    assert p._spec["time"]["shade"]["weekends"] is False
    p.shade = None
    assert p._spec["time"]["shade"] is None


def test_what_is_no_stretch_is_refused() -> None:
    for value, error, message in (
        ("weekend", ValueError, "takes"),
        ("25:00-06:00", ValueError, "does not exist"),
        ("08:00-08:00", ValueError, "starts where it ends"),
        (["2026-10-06", "2026-10-07"], ValueError, "use a tuple"),
        ([["2026-10-06", "2026-10-07"]], TypeError, "not a list"),
        (("2026-10-06",), ValueError, "tuple"),
        (5, TypeError, "takes"),
        (pd.DataFrame({"from": [1], "to": [2]}), ValueError, "rename its columns"),
    ):
        with pytest.raises(error, match=message):
            atl.Timeline(shade=value)


def test_weekends_and_hours_need_datetimes() -> None:
    numbers = {"time": [0.0, 5.0, 100.0], "lane": ["a", "b", "a"]}
    with pytest.raises(TypeError, match="needs a plot of datetimes"):
        atl.Timeline(shade="weekends").events(numbers, lane="lane")
    p = atl.Timeline(shade=(10, 20)).events(numbers, lane="lane")
    assert p._spec["time"]["shade"]["ranges"] == [[10.0, 20.0]]
    with pytest.raises(TypeError, match="needs a plot of datetimes"):
        p.shade = "nights"
    assert p.shade == (10, 20)  # as it was


def test_weekends_and_nights_follow_the_wall_clock_across_dst() -> None:
    # Europe/Amsterdam leaves summer time on Sunday 25 October 2026 at 03:00
    p = atl.Timeline(shade=["weekends", "nights"], timezone="Europe/Amsterdam").events(
        {"time": [np.datetime64("2026-10-22T12:00"), np.datetime64("2026-10-27T12:00")]}
    )
    s = p._spec["time"]["shade"]
    axis = ax.TimeAxis(p._spec["time"])
    left, right = p._spec["time"]["extent"]
    day = 86_400e9 / axis.per_ns  # ticks
    got = shade.stretches(s, axis, left, right, 100 / day)  # a day is 100 px
    assert local(p._spec, got) == [
        ("2026-10-22 18:00", "2026-10-23 06:00"),
        ("2026-10-23 18:00", "2026-10-26 06:00"),  # Friday night to Monday morning: one
        ("2026-10-26 18:00", "2026-10-27 06:00"),
    ]
    # the weekend is 61 hours here: one more than usual, the hour summer time gives back
    a, b = got[1]
    assert (axis.ns_of(b) - axis.ns_of(a)) / 3.6e12 == 61


def test_repeating_stretches_narrower_than_4_px_are_left_out() -> None:
    p = plot(["weekends", "nights"])
    s = p._spec["time"]["shade"]
    axis = ax.TimeAxis(p._spec["time"])
    left, right = p._spec["time"]["extent"]
    day = 86_400e9 / axis.per_ns  # ticks
    both = shade.stretches(s, axis, left, right, 8.5 / day)  # a day is 8.5 px: nights too
    weekends = shade.stretches(s, axis, left, right, 7.5 / day)  # 7.5 px: weekends only
    assert len(both) > len(weekends) == 2
    assert shade.stretches(s, axis, left, right, 1.9 / day) == []
    # a range is drawn however narrow
    p.shade = ["weekends", ("2026-10-07 10:00", "2026-10-07 10:01")]
    s = p._spec["time"]["shade"]
    assert shade.stretches(s, axis, left, right, 1.9 / day) == s["ranges"]


def test_the_picture_tints_the_same_stretches() -> None:
    p = plot(["weekends", "nights"], timezone="UTC")
    tints = TINT.findall(p.to_svg(width=1400))
    # Monday to Monday: four nights, a weekend from Friday 18:00 to Monday 06:00, four more
    # nights and the second weekend; and the end of the Sunday night before
    assert len(tints) == 11
    widths = sorted(float(w) for _, w in tints)
    # the first weekend against a night: 60 h against 12 h (the second is cut at the end)
    assert widths[-1] == pytest.approx(widths[len(widths) // 2] * 60 / 12, rel=0.02)
    # on the Order scale: none
    p.xscale = "order"
    assert TINT.findall(p.to_svg(width=1400)) == []


def test_the_setting_is_in_the_code() -> None:
    assert 'shade=["weekends", "nights"]' in plot(["weekends", "nights"]).code()
    code = plot(pd.DataFrame({"start": TIMES[:1], "end": TIMES[1:2]})).code()
    assert "shade=..." in code
