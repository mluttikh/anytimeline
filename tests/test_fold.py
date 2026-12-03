"""fold="day": each day over one 24-hour axis, a group of lanes per day."""

from __future__ import annotations

import re

import numpy as np
import pytest

import anytimeline as atl
from anytimeline import axis as ax

H = 3600.0  # seconds: the plots' ticks below


def times(*values: str) -> np.ndarray:
    return np.array(values, dtype="datetime64[s]")


def events(t: np.ndarray, lanes: list[str] | None = None, **settings: object) -> atl.Timeline:
    data = {"time": t, "lane": lanes or ["a"] * len(t)}
    return atl.Timeline(fold="day", **settings).events(data, lane="lane")  # ty: ignore[invalid-argument-type]


def hours(p: atl.Timeline) -> list[float]:
    """The events' places on the axis, in hours since midnight, earliest first."""
    (lay,) = p._laid.values()
    base = p._base
    assert base is not None
    zero = base.to_ticks(np.timedelta64(0, "ns"))
    return sorted(round((t - zero) / H, 4) for t in lay.lo.tolist())


def labels(svg: str) -> list[str]:
    return re.findall(r">([^<]+)</text>", svg)


def test_each_day_is_a_group_and_its_times_are_times_of_day() -> None:
    p = events(times("2026-10-06T09:30", "2026-10-05T08:00", "2026-10-05T23:45"), ["a", "b", "a"])
    spec = p._spec
    assert spec["time"]["kind"] == "duration"
    assert spec["time"]["fold"] == "day"
    # groups in date order, each with the lanes it has
    assert spec["lanes"]["names"] == ["Mon Oct 5, 2026", "a", "b", "Tue Oct 6, 2026", "a"]
    assert hours(p) == [8.0, 9.5, 23.75]
    # the whole day is in view: 00:00 to 24:00
    base = p._base
    assert base is not None
    lo, hi = spec["time"]["extent"]
    assert base.to_ticks(np.timedelta64(0, "h")) == pytest.approx(lo)
    assert base.to_ticks(np.timedelta64(24, "h")) == pytest.approx(hi)
    shown = labels(p.to_svg(width=900))
    assert "00:00" in shown
    assert "12:00" in shown
    assert "24:00" in shown
    assert not any(s.endswith(" h") for s in shown)


def test_days_and_hours_are_on_the_local_clock() -> None:
    # 22:30 UTC on Monday is 00:30 on Tuesday in Amsterdam (summer time, +2)
    p = events(times("2026-10-05T06:10", "2026-10-05T22:30"), timezone="Europe/Amsterdam")
    assert [n for n in p._spec["lanes"]["names"] if "Oct" in n] == [
        "Mon Oct 5, 2026",
        "Tue Oct 6, 2026",
    ]
    assert hours(p) == [0.5, round(8 + 10 / 60, 4)]
    # summer time ends on Sunday 25 October: noon UTC is 13:00 then, 14:00 the day before
    q = events(times("2026-10-24T12:00", "2026-10-25T12:00"), timezone="Europe/Amsterdam")
    assert hours(q) == [13.0, 14.0]


def test_a_bar_past_midnight_ends_after_24() -> None:
    jobs = {
        "start": times("2026-10-05T22:00", "2026-10-06T22:00"),
        "end": times("2026-10-06T02:00", "2026-10-07T02:00"),
        "lane": ["backup", "backup"],
    }
    p = atl.Timeline(fold="day").intervals(jobs, start="start", end="end", lane="lane")
    names = p._spec["lanes"]["names"]
    assert names == ["Mon Oct 5, 2026", "backup", "Tue Oct 6, 2026", "backup"]
    (lay,) = p._laid.values()
    base = p._base
    assert base is not None
    zero = base.to_ticks(np.timedelta64(0, "ns"))
    assert sorted(((lay.lo - zero) / H).tolist()) == [22.0, 22.0]
    assert sorted(((lay.hi - zero) / H).tolist()) == [26.0, 26.0]
    assert p._spec["time"]["extent"][1] - zero == pytest.approx(26 * H)


def test_the_clock_writes_times_of_day() -> None:
    hour, minute, second = 3_600e9, 60e9, 1e9
    assert ax.clock_label(6 * hour, hour) == "06:00"
    assert ax.clock_label(6 * hour + 30 * minute + 15 * second, second) == "06:30:15"
    assert ax.clock_label(6 * hour + 15 * second + 250e6, 1e6) == "06:00:15.250"
    assert ax.clock_label(25 * hour + 30 * minute, hour) == "25:30"
    assert ax.clock_label(-12 * minute, minute) == "−00:12"
    axis = ax.TimeAxis({"kind": "duration", "unit": "s", "fold": "day"})
    assert axis.format_full(8 * H + 15) == "08:00:15"
    assert ax.TimeAxis({"kind": "duration", "unit": "s"}).format_full(8 * H) != "08:00:00"


def test_describe_names_the_days() -> None:
    t = times("2026-10-05T08:00", "2026-10-06T09:00", "2026-10-07T10:00")
    text = events(t, ["a", "b", "a"]).describe()
    assert "on 2 lanes (a, b), each of 3 days (Mon Oct 5 to Wed Oct 7, 2026)" in text
    assert "24-hour axis" in text


def test_the_setting_is_in_the_code_and_lays_out_again() -> None:
    p = events(times("2026-10-05T08:00", "2026-10-06T09:00"))
    assert 'fold="day"' in p.code()
    p.fold = None
    assert p._spec["time"]["kind"] == "datetime"
    assert "fold" not in p._spec["time"]
    assert p._spec["lanes"]["names"] == ["a"]


def test_what_fold_does_not_go_with() -> None:
    t = times("2026-10-05T08:00", "2026-10-06T09:00")
    with pytest.raises(ValueError, match="fold must be one of"):
        atl.Timeline(fold="week")  # ty: ignore[invalid-argument-type]
    with pytest.raises(ValueError, match="has its own group="):
        atl.Timeline(fold="day").events({"time": t, "lane": ["a", "b"]}, lane="lane", group="lane")
    with pytest.raises(ValueError, match="align='start'"):
        events(t, align="start")
    with pytest.raises(ValueError, match="skip="):
        events(t, skip="weekends")
    with pytest.raises(TypeError, match="needs a plot of datetimes"):
        atl.Timeline(fold="day").events({"time": [1.0, 2.0], "lane": ["a", "b"]}, lane="lane")
    with pytest.raises(TypeError, match="datetimes"):
        events(t, now=True)
