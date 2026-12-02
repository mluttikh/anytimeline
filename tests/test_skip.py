"""skip=: stretches of time taken out of the axis, with a break mark at each."""

from __future__ import annotations

import re

import numpy as np
import pytest

import anytimeline as atl
from anytimeline import axis as ax
from anytimeline.timebase import KEEP, Skip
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
    # a skipped stretch keeps a sliver (KEEP of it), where its times are in order
    k = KEEP
    expected = [0, 10, 10 + 5 * k, 10 + 10 * k, 15 + 10 * k, 20 + 10 * k, 20 + 14 * k,
                20 + 15 * k, 25 + 15 * k]  # fmt: skip
    assert s.place(t) == pytest.approx(expected, abs=1e-12)
    assert np.all(np.diff(s.place(t)) > 0)
    # and positions map back to times, those in skipped stretches too
    assert s.time(s.place(t)) == pytest.approx(t, abs=1e-6)
    assert s.inside(t).tolist() == [False, True, True, False, False, True, True, False, False]
    assert s.spec() == {"breaks": [[10.0, 10.0], [pytest.approx(20 + 10 * k), 5.0]]}
    # the axis' own (scalar) map is the same
    b = ax.Breaks(s.spec()["breaks"])
    assert [b.place(v) for v in t] == pytest.approx(s.place(t).tolist(), abs=1e-12)
    assert [b.time(v) for v in s.place(t)] == pytest.approx(s.time(s.place(t)), abs=1e-9)
    assert [b.inside(v) for v in t] == s.inside(t).tolist()


def test_weekends_are_taken_out_between_the_first_and_last_time() -> None:
    p = plot("weekends")
    spec = p._spec["time"]
    assert spec["unit"] == "s"
    # Saturday and Sunday 10-11 October, and 17 October to the last event (Sunday 22:39)
    weekend = 48 * H * KEEP  # what the axis keeps of a weekend
    assert spec["skip"]["breaks"] == [
        [5 * 24 * H, 48 * H],
        [pytest.approx(10 * 24 * H + weekend), 46 * H + 39 * 60],
    ]
    assert spec["extent"] == pytest.approx([0.0, 10 * 24 * H + weekend + 46.65 * H * KEEP])
    base = p._base
    assert base is not None
    # Friday 23:00 and Monday 01:00 are two hours apart on the axis
    fri, mon = (base.to_ticks(np.datetime64(v)) for v in ("2026-10-09T23:00", "2026-10-12T01:00"))
    assert mon - fri == pytest.approx(2 * H, abs=1)
    assert base.to_value(mon) == np.datetime64("2026-10-12T01:00")
    # a time in a skipped stretch is at its break, in order, and maps back exactly
    sat = base.to_ticks(np.datetime64("2026-10-10T12:00"))
    assert sat == pytest.approx(5 * 24 * H + 12 * H * KEEP)
    assert base.to_value(sat) == np.datetime64("2026-10-10T12:00")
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
    assert b - a == pytest.approx(20 * H, abs=1)  # 9 h on Friday, 11 h on Monday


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
    assert p._spec["time"]["extent"] == pytest.approx([0.0, 20.0], abs=1e-3)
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


# -- stage 2: durations read across a break are elapsed time


def test_a_measure_across_a_weekend_says_the_time_elapsed() -> None:
    fri, mon = np.datetime64("2026-10-09T17:00"), np.datetime64("2026-10-12T09:00")
    p = plot("weekends").measure(fri, mon, limit="2 d")
    (m,) = p._notes["measures"]
    assert m["span"] == pytest.approx(64 * H)  # 2 d 16 h, not the 16 h shown
    assert m["over"]  # longer than its limit, in elapsed time
    assert m["b"]["x"] - m["a"]["x"] == pytest.approx(16 * H, abs=1)


def test_gaps_measured_and_on_the_order_scale_are_elapsed() -> None:
    jobs = {
        "start": np.array(["2026-10-09T08:00", "2026-10-12T08:00"], dtype="datetime64[s]"),
        "end": np.array(["2026-10-09T17:00", "2026-10-12T17:00"], dtype="datetime64[s]"),
        "lane": ["x", "x"],
    }
    p = (
        atl.Timeline(skip="weekends")
        .intervals(jobs, start="start", end="end", lane="lane")
        .measure_gaps(min="1 d")
    )
    (m,) = p._notes["measures"]
    assert m["span"] == pytest.approx(63 * H)  # Friday 17:00 to Monday 08:00


def test_the_summary_panel_and_describe_say_elapsed_time() -> None:
    # Friday 23:00 and Monday 01:00: two hours apart on the axis, 2 d 2 h elapsed
    two = {
        "time": np.array(["2026-10-09T23:00", "2026-10-12T01:00"], dtype="datetime64[s]"),
        "lane": ["a", "a"],
    }
    p = atl.Timeline(skip="weekends").events(two, lane="lane")
    (name,) = p._layers
    (panel,) = p._panel({name: [0, 1]})
    assert "2.08 d" in str(panel)  # 2 d 2 h elapsed, not the 2 h shown
    assert "from October 9 to October 12, 2026" in p.describe()


def test_a_bar_label_says_its_elapsed_duration() -> None:
    jobs = {
        "start": np.array(["2026-10-09T15:00", "2026-10-06T08:00"], dtype="datetime64[s]"),
        "end": np.array(["2026-10-12T11:00", "2026-10-06T09:00"], dtype="datetime64[s]"),
        "lane": ["x", "y"],
    }
    p = atl.Timeline(skip="weekends").intervals(
        jobs, start="start", end="end", lane="lane", durations=True
    )
    labels = re.findall(r">([^<]+)</text>", p.to_svg(width=1200))
    assert "2.8 d" in labels  # Friday 15:00 to Monday 11:00 (2 d 20 h), not the 20 h shown
    assert "20 h" not in labels
