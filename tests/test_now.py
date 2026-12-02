"""now= and follow=: a line at the current time, and a view that follows it."""

from __future__ import annotations

import re

import numpy as np
import pytest

import anytimeline as atl
from anytimeline import clock

# a day of events, 5 October 2026 (UTC), one every 97 minutes
TIMES = np.arange(
    np.datetime64("2026-10-05T00:00"), np.datetime64("2026-10-06T00:00"), np.timedelta64(97, "m")
)
DATA = {"time": TIMES, "lane": np.where(np.arange(len(TIMES)) % 2 == 0, "a", "b")}
NOW_LABEL = re.compile(r'<text [^>]*fill="#e03131"[^>]*>now</text>')
LINE = re.compile(r'<line x1="([\d.]+)" y1="[\d.]+" x2="\1" y2="[\d.]+" stroke="#e03131" '
                  r'stroke-width="1.5"/>')  # fmt: skip


def at(iso: str) -> int:
    return int(np.datetime64(iso, "ns").astype(np.int64))


@pytest.fixture
def noon(monkeypatch: pytest.MonkeyPatch) -> None:
    """Now is 5 October 2026, 12:00 UTC: in the middle of the data."""
    monkeypatch.setattr(clock, "now_ns", lambda: at("2026-10-05T12:00"))


def plot(**settings: object) -> atl.Timeline:
    return atl.Timeline(**settings).events(DATA, lane="lane")  # ty: ignore[invalid-argument-type]


def test_the_browser_gets_whether_to_draw_and_to_follow() -> None:
    assert plot()._spec["time"]["now"] is None
    assert plot(now=True)._spec["time"]["now"] == {"follow": False}
    assert plot(follow=True)._spec["time"]["now"] == {"follow": True}  # the line too
    p = plot(now=True)
    p.follow = True
    assert p._spec["time"]["now"] == {"follow": True}
    p.now = p.follow = False
    assert p._spec["time"]["now"] is None


def test_only_on_a_plot_of_datetimes() -> None:
    numbers = {"time": [0.0, 5.0], "lane": ["a", "b"]}
    with pytest.raises(TypeError, match="now=True needs a plot of datetimes"):
        atl.Timeline(now=True).events(numbers, lane="lane")
    p = atl.Timeline().events(numbers, lane="lane")
    with pytest.raises(TypeError, match="follow=True needs a plot of datetimes"):
        p.follow = True
    assert p.follow is False  # as it was
    with pytest.raises(TypeError):
        atl.Timeline(now="yes")  # ty: ignore[invalid-argument-type]


@pytest.mark.usefixtures("noon")
def test_the_picture_draws_the_line_at_the_time_it_is_drawn() -> None:
    svg = plot(now=True).to_svg(width=1000)
    assert NOW_LABEL.search(svg)
    xs = [float(x) for x in LINE.findall(svg)]
    assert len(xs) == 1
    # noon is about half way through the data (00:00 to 22:38), right of the lane names
    assert 500 < xs[0] < 650
    assert not NOW_LABEL.search(plot().to_svg(width=1000))


def test_a_line_out_of_view_is_not_drawn(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(clock, "now_ns", lambda: at("2026-10-09T12:00"))
    assert not NOW_LABEL.search(plot(now=True).to_svg())
    # following, the whole timeline reaches now
    assert NOW_LABEL.search(plot(follow=True).to_svg())


@pytest.mark.usefixtures("noon")
def test_on_the_order_scale_the_line_is_after_the_last_event_before_now() -> None:
    p = plot(now=True)
    p.xscale = "order"
    assert len(LINE.findall(p.to_svg(width=1000))) == 1


def test_the_settings_are_in_the_code() -> None:
    assert "now=True, follow=True" in plot(now=True, follow=True).code()
