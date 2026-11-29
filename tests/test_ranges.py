"""ranges=: buttons that show a span of time."""

from __future__ import annotations

import datetime as dt

import numpy as np
import pytest

import anytimeline as atl
from anytimeline.synthetic import service_log

LOG = service_log()  # microseconds


def test_ranges_reach_the_browser_as_labels_and_ticks() -> None:
    spans = ["15min", "1 h", dt.timedelta(minutes=5), np.timedelta64(90, "s"), "all"]
    plot = atl.Timeline(ranges=spans).events(LOG)
    assert plot._spec["time"]["ranges"] == [
        {"label": "15min", "span": 9e8},
        {"label": "1 h", "span": 3.6e9},
        {"label": "5min", "span": 3e8},
        {"label": "90s", "span": 9e7},
        {"label": "All", "span": None},
    ]
    plot.ranges = {"Shift": "8 h", "Everything": "all"}
    assert plot._spec["time"]["ranges"] == [
        {"label": "Shift", "span": 2.88e10},
        {"label": "Everything", "span": None},
    ]
    plot.ranges = None
    assert plot._spec["time"]["ranges"] is None
    assert atl.Timeline().events(LOG)._spec["time"]["ranges"] is None


def test_a_plot_of_numbers_takes_numbers() -> None:
    data = {"time": [0.0, 5.0, 100.0], "lane": ["a", "b", "a"]}
    plot = atl.Timeline(ranges=[10, 2.5, "all"]).events(data, lane="lane")
    assert [r["label"] for r in plot._spec["time"]["ranges"]] == ["10", "2.5", "All"]
    with pytest.raises(TypeError, match="a plot of numbers takes a number"):
        plot.ranges = ["1s"]
    assert plot.ranges == [10, 2.5, "all"]  # as it was
    with pytest.raises(TypeError, match="takes a duration"):
        atl.Timeline(ranges=[5]).events(LOG)


def test_what_is_no_range_is_refused() -> None:
    for value, error in (
        ("15min", TypeError),  # a list, not one
        (["15m"], ValueError),
        (["soon"], ValueError),
        ([0], ValueError),
        ([None], ValueError),  # "all" for the whole timeline
        ([True], TypeError),
        ({1: "1 h"}, TypeError),
        ({"": "1 h"}, TypeError),
    ):
        with pytest.raises(error):
            atl.Timeline(ranges=value)  # ty: ignore[invalid-argument-type]


def test_the_ranges_are_in_the_code() -> None:
    plot = atl.Timeline(ranges=["15min", "all"]).events(LOG)
    assert 'ranges=["15min", "all"]' in plot.code()
