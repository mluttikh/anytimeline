"""zoom_min and zoom_max: the shortest and longest span the view may show."""

from __future__ import annotations

import datetime as dt
import re

import numpy as np
import pytest

import anytimeline as atl
from anytimeline import image
from anytimeline.synthetic import service_log

LOG = service_log()  # an hour, in microseconds


def test_limits_reach_the_browser_in_ticks() -> None:
    plot = atl.Timeline(zoom_min="1s", zoom_max=dt.timedelta(minutes=15)).events(LOG)
    assert plot._spec["time"]["unit"] == "us"
    assert plot._spec["time"]["zoom"] == {"min": 1e6, "max": 9e8}
    plot.zoom_max = None
    assert plot._spec["time"]["zoom"] == {"min": 1e6, "max": None}
    plot.zoom_min = np.timedelta64(250, "ms")
    assert plot._spec["time"]["zoom"]["min"] == 250_000
    plot.zoom_min = None
    assert plot._spec["time"]["zoom"] is None
    assert atl.Timeline().events(LOG)._spec["time"]["zoom"] is None


def test_a_plot_of_numbers_takes_numbers() -> None:
    data = {"time": [0.0, 5.0, 100.0], "lane": ["a", "b", "a"]}
    plot = atl.Timeline(zoom_min=2, zoom_max=50.5).events(data, lane="lane")
    assert plot._spec["time"]["zoom"] == {"min": 2.0, "max": 50.5}
    with pytest.raises(TypeError, match="a plot of numbers takes a number"):
        plot.zoom_min = "1s"
    assert plot.zoom_min == 2  # as it was
    with pytest.raises(TypeError, match="a plot of datetimes takes a duration"):
        atl.Timeline(zoom_min=5).events(LOG)


def test_what_is_no_limit_is_refused() -> None:
    for value, error in (
        ("15m", ValueError),  # minutes are "min", as in measures
        ("soon", ValueError),
        (0, ValueError),
        (-1.0, ValueError),
        (float("inf"), ValueError),
        (True, TypeError),
        ([1], TypeError),
    ):
        with pytest.raises(error):
            atl.Timeline(zoom_min=value)
    plot = atl.Timeline(zoom_min="1h").events(LOG)
    with pytest.raises(ValueError, match="zoom_min must be shorter than zoom_max"):
        plot.zoom_max = "30min"
    assert plot.zoom_max is None
    assert plot._spec["time"]["zoom"] == {"min": 3.6e9, "max": None}


def test_pictures_keep_to_the_limits_about_the_middle() -> None:
    plot = atl.Timeline(zoom_min="10min").events(LOG)
    plot.view = atl.View("2026-10-12T08:30", "2026-10-12T08:31")
    lo, hi = image._zoom_range(1.0, 2.0, plot._spec["time"])
    assert hi - lo == pytest.approx(6e8)
    assert (lo + hi) / 2 == pytest.approx(1.5)
    svg = plot.to_svg(width=800)
    labels = re.findall(r">(08:\d\d)<", svg)
    assert "08:26" in labels or "08:25" in labels  # ten minutes about 08:30:30
    assert image._zoom_range(1.0, 2.0, {"zoom": None}) == (1.0, 2.0)


def test_the_limits_are_in_the_code() -> None:
    plot = atl.Timeline(zoom_min="1s", zoom_max="1 h").events(LOG)
    assert 'zoom_min="1s", zoom_max="1 h"' in plot.code()
