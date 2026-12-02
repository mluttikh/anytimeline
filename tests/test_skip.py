"""skip=: stretches of time taken out of the axis, with a break mark at each."""

from __future__ import annotations

import re

import numpy as np
import pytest

import anytimeline as atl
from anytimeline import axis as ax
from anytimeline.timebase import Skip
from anytimeline.view import View

# two weeks of events, Monday 5 to Monday 19 October 2026 (UTC), one every 97 minutes
TIMES = np.arange(
    np.datetime64("2026-10-05T00:00"), np.datetime64("2026-10-19T00:00"), np.timedelta64(97, "m")
)
DATA = {"time": TIMES, "lane": np.where(np.arange(len(TIMES)) % 2 == 0, "a", "b")}
H = 3600.0  # seconds: the plot's ticks below


def plot(skip: object, data: object = DATA, **settings: object) -> atl.Timeline:
    return atl.Timeline(skip=skip, **settings).events(data, lane="lane")  # ty: ignore[invalid-argument-type]


def test_a_skip_maps_times_to_positions_and_back() -> None:
    s = Skip([[10, 20], [30, 35]])
    t = np.array([0, 10, 15, 20, 25, 30, 34, 35, 40.0])
    assert s.place(t).tolist() == [0, 10, 10, 10, 15, 20, 20, 20, 25]
    # a position on a break is the time its stretch starts
    assert s.time(s.place(t)).tolist() == [0, 10, 10, 10, 25, 30, 30, 30, 40]
    assert s.inside(t).tolist() == [False, True, True, False, False, True, True, False, False]
    assert s.spec() == {"breaks": [[10.0, 10.0], [20.0, 5.0]]}
    # the axis' own (scalar) map is the same
    b = ax.Breaks(s.spec()["breaks"])
    assert [b.place(v) for v in t] == s.place(t).tolist()
    assert [b.time(v) for v in s.place(t)] == s.time(s.place(t)).tolist()
    assert [b.inside(v) for v in t] == s.inside(t).tolist()


def test_weekends_are_taken_out_between_the_first_and_last_time() -> None:
    p = plot("weekends")
    spec = p._spec["time"]
    assert spec["unit"] == "s"
    # Saturday and Sunday 10-11 October, and 17 October to the last event (Sunday 22:39)
    assert spec["skip"]["breaks"] == [[5 * 24 * H, 48 * H], [10 * 24 * H, 46 * H + 39 * 60]]
    assert spec["extent"] == [0.0, 10 * 24 * H]
    base = p._base
    assert base is not None
    # Friday 23:00 and Monday 01:00 are two hours apart on the axis
    fri, mon = (base.to_ticks(np.datetime64(v)) for v in ("2026-10-09T23:00", "2026-10-12T01:00"))
    assert mon - fri == 2 * H
    assert base.to_value(mon) == np.datetime64("2026-10-12T01:00")
    # a time in a skipped stretch is at its break
    assert base.to_ticks(np.datetime64("2026-10-10T12:00")) == 5 * 24 * H
    p.skip = None
    assert "skip" not in p._spec["time"]
    assert p._spec["time"]["extent"][1] == pytest.approx(13 * 24 * H + 22 * H + 39 * 60)


def test_nights_and_ranges_and_a_table() -> None:
    p = plot(["nights", ("2026-10-07 09:00", "2026-10-07 11:00")])
    breaks = p._spec["time"]["skip"]["breaks"]
    # the end of the first night (data from Monday 00:00), 13 whole nights, the range, and the
    # last (to the last event at 22:38)
    assert len(breaks) == 16
    assert [r for _, r in breaks].count(12 * H) == 13
    assert 2 * H in [r for _, r in breaks]  # the range


def test_bars_across_a_break_are_shorter_by_the_time_skipped() -> None:
    jobs = {
        "start": np.array(["2026-10-09T15:00", "2026-10-06T08:00"], dtype="datetime64[s]"),
        "end": np.array(["2026-10-12T11:00", "2026-10-06T09:00"], dtype="datetime64[s]"),
        "lane": ["x", "y"],
    }
    p = atl.Timeline(skip="weekends").intervals(jobs, start="start", end="end", lane="lane")
    base = p._base
    assert base is not None
    a, b = (base.to_ticks(np.datetime64(v)) for v in ("2026-10-09T15:00", "2026-10-12T11:00"))
    assert b - a == 20 * H  # 9 h on Friday, 11 h on Monday


def test_the_view_and_zoom_to_are_in_times() -> None:
    p = plot("weekends")
    p.view = View("2026-10-09T12:00", "2026-10-12T12:00")
    svg = p.to_svg(width=1000)
    labels = re.findall(r">([^<]+)</text>", svg)
    assert "Fri Oct 9, 2026" in labels or any("Oct 9" in s for s in labels)
    assert any("Mon Oct 12" in s for s in labels)
    assert not any("Sat" in s or "Sun" in s for s in labels)


def test_the_picture_draws_breaks_and_no_ticks_in_them() -> None:
    svg = plot(["weekends", "nights"]).to_svg(width=1200)
    labels = re.findall(r">([^<]+)</text>", svg)
    days = [s for s in labels if re.fullmatch(r"\w{3} Oct \d+, 2026", s)]
    # each working day, labeled at its morning's break; no weekend days
    assert days == [f"{d} Oct {n}, 2026" for d, n in (
        ("Mon", 5), ("Tue", 6), ("Wed", 7), ("Thu", 8), ("Fri", 9),
        ("Mon", 12), ("Tue", 13), ("Wed", 14), ("Thu", 15), ("Fri", 16),
    )]  # fmt: skip
    # only daytime ticks (nights are skipped)
    hours = [int(s[:2]) for s in labels if re.fullmatch(r"\d\d:00", s)]
    assert hours
    assert all(6 <= h < 18 for h in hours if h)
    # a break mark (zigzags) per break in view
    zigzags = svg.count('stroke-width="1.2"')
    assert zigzags >= 1
    assert "12 h" not in labels  # breaks are not labeled on the Time scale


def test_numbers_take_ranges_only() -> None:
    numbers = {"time": [0.0, 5.0, 100.0], "lane": ["a", "b", "a"]}
    p = plot((10, 90), numbers)
    assert p._spec["time"]["skip"]["breaks"] == [[10.0, 80.0]]
    assert p._spec["time"]["extent"] == [0.0, 20.0]
    labels = re.findall(r">([^<]+)</text>", p.to_svg())
    nums = [float(s) for s in labels if re.fullmatch(r"-?\d+(\.\d+)?", s)]
    assert 100 in nums
    assert not any(10 < n < 90 for n in nums)
    with pytest.raises(TypeError, match="needs a plot of datetimes"):
        plot("weekends", numbers)


def test_layers_of_every_kind_lay_out_with_skip() -> None:
    many = np.arange(
        np.datetime64("2026-10-05T00:00"), np.datetime64("2026-10-19T00:00"), np.timedelta64(7, "s")
    )
    p = atl.Timeline(skip="weekends").events({"time": many, "lane": ["a"] * len(many)}, lane="lane")
    assert "skip" in p._spec["time"]
    assert p.to_svg()
    values = {"time": TIMES, "value": np.arange(len(TIMES), dtype=float)}
    p = atl.Timeline(skip="nights").values(values)
    assert p.to_svg()


def test_the_setting_is_in_the_code() -> None:
    assert 'skip="weekends"' in plot("weekends").code()
