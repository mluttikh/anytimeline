"""Callbacks for clicks, hovers and the view (``on_click``, ``on_hover``, ``on_view``): the
browser reports a click or the mark under the pointer while Python listens (``_listen``),
and Python gives each callback a PointerEvent; the view's report gives the View."""

from __future__ import annotations

import copy
from collections.abc import Callable

import numpy as np
import pandas as pd
import pytest

from anytimeline import PointerEvent, Timeline, View

T0 = np.datetime64("2026-10-12T08:00", "ns")


def at(*minutes: float) -> np.ndarray:
    return T0 + (np.asarray(minutes) * 60e9).astype("timedelta64[ns]")


def log() -> Timeline:
    data = pd.DataFrame(
        {
            "t": at(30, 0, 20, 10),
            "lane": ["b", "a", "b", "a"],
            "msg": ["late", "start", "boom", "ok"],
        }
    )
    return Timeline().events(data, time="t", lane="lane", name="log")


def index_of(plot: Timeline, row: int) -> int:
    """The browser's index of the mark of table row ``row``."""
    rec = plot._layers["log"]
    return int(np.flatnonzero(rec.rows[rec.perm] == row)[0])


def got(get: Callable[[], PointerEvent | None]) -> PointerEvent:
    event = get()
    assert event is not None
    return event


def report(plot: Timeline, **content) -> None:
    plot.widget._on_msg(None, {"type": "point", **content}, [])


def test_registering_tells_the_browser_what_to_report() -> None:
    plot = log()
    assert plot._listen == []

    @plot.on_click
    def seen(event: PointerEvent) -> None: ...

    assert seen is not None  # a decorator gives the function back
    assert plot._listen == ["click"]
    plot.on_hover(print)
    plot.on_hover(print)  # once, however often
    assert plot._handlers["hover"] == [print]
    assert plot.widget._listen == ["click", "hover"]
    plot.on_click(seen, remove=True)
    assert plot._listen == ["hover"]
    with pytest.raises(TypeError, match="takes a function"):
        plot.on_view(3)  # ty: ignore[invalid-argument-type]


def test_a_click_on_a_mark_gives_its_row_values_time_and_lane() -> None:
    plot = log()
    seen: list[PointerEvent] = []
    plot.on_click(seen.append)
    when = plot._ticks(np.datetime64("2026-10-12T08:20:30"))
    lanes = plot._spec["lanes"]["names"]
    report(plot, kind="click", layer="log", index=index_of(plot, 2), at=when,
           lane=lanes.index("b"), keys=["shift", "bogus"])  # fmt: skip
    [event] = seen
    assert event.kind == "click"
    assert (event.layer, event.row, event.lane) == ("log", 2, "b")
    assert event.data == {"t": pd.Timestamp("2026-10-12T08:20"), "lane": "b", "msg": "boom"}
    assert event.time == np.datetime64("2026-10-12T08:20:30")
    assert event.keys == ("shift",)
    assert plot.selection == {}  # a click is told; it selects nothing by itself


def test_a_click_on_empty_space_and_a_bin_of_many_have_no_row() -> None:
    plot = log()
    seen: list[PointerEvent] = []
    plot.on_click(seen.append)
    report(plot, kind="click", layer=None, index=-1, at=None, lane=-1, keys=[])
    report(plot, kind="click", layer="log", index=-1, at=None, lane=0, keys=[])
    assert seen[0] == PointerEvent("click")
    assert (seen[1].layer, seen[1].row, seen[1].data) == ("log", None, None)
    assert seen[1].lane == plot._spec["lanes"]["names"][0]


def test_hovers_reach_only_hover_callbacks_and_leaving_has_no_layer() -> None:
    plot = log()
    clicks: list[PointerEvent] = []
    hovers: list[PointerEvent] = []
    plot.on_click(clicks.append)
    report(plot, kind="hover", layer="log", index=0, at=None, lane=0, keys=[])
    assert hovers == []  # nobody listens to hovers: dropped
    plot.on_hover(hovers.append)
    report(plot, kind="hover", layer="log", index=index_of(plot, 1), at=None, lane=0, keys=[])
    report(plot, kind="hover", layer=None, index=-1, at=None, lane=0, keys=[])
    assert [e.row for e in hovers] == [1, None]
    assert (hovers[0].data or {}).get("msg") == "start"
    assert hovers[1].layer is None
    assert clicks == []


def test_a_plot_of_order_only_and_a_dict_of_arrays() -> None:
    data = {"n": np.array([3, 1]), "lane": ["x", "y"]}
    plot = Timeline().events(data, time=None, order="n", lane="lane")
    seen: list[PointerEvent] = []
    plot.on_click(seen.append)
    name = plot.layers[0]
    rec = plot._layers[name]
    report(plot, kind="click", layer=name, index=0, at=None, lane=0, keys=[])
    [event] = seen
    assert event.row == int(rec.rows[rec.perm[0]])
    assert event.data == {"n": [3, 1][event.row], "lane": ["x", "y"][event.row]}
    assert event.time is None


def test_on_view_follows_what_the_browser_shows_when_it_changes() -> None:
    plot = log()
    views: list[View] = []
    plot.on_view(views.append)
    a, b = plot._ticks(at(5)[0]), plot._ticks(at(15)[0])
    shown = {"type": "view", "range": [a, b], "lanes": ["a", "b"], "open": []}
    plot.widget._on_msg(None, shown, [])
    plot.widget._on_msg(None, shown, [])  # the same again: not a change
    assert len(views) == 1
    assert views[0] == View(at(5)[0], at(15)[0], ("a", "b"))
    plot.widget._on_msg(None, {**shown, "lanes": ["b"]}, [])
    assert [v.lanes for v in views] == [("a", "b"), ("b",)]


def test_a_failing_callback_does_not_stop_the_others(caplog: pytest.LogCaptureFixture) -> None:
    plot = log()
    seen: list[PointerEvent] = []

    def broken(event: PointerEvent) -> None:
        raise RuntimeError("broken callback")

    plot.on_click(broken)
    plot.on_click(seen.append)
    with caplog.at_level("ERROR", logger="anytimeline"):
        report(plot, kind="click", layer=None, index=-1, at=None, lane=-1, keys=[])
    assert len(seen) == 1
    assert "broken callback" in caplog.text


def test_a_copy_has_no_callbacks() -> None:
    plot = log()
    plot.on_click(print)
    plot.on_view(print)
    other = copy.deepcopy(plot)
    assert other._handlers == {"select": [], "click": [], "hover": [], "view": []}
    assert other._listen == []
    assert plot._listen == ["click"]


def test_marimo_state_follows_clicks_hovers_and_the_view() -> None:
    pytest.importorskip("marimo")
    import anytimeline.marimo

    plot = log()
    get_click = anytimeline.marimo.clicked(plot)
    get_hover = anytimeline.marimo.hovered(plot)
    get_view = anytimeline.marimo.view(plot)
    assert get_click() is None
    assert get_view() == plot.view
    assert plot._listen == ["click", "hover"]
    report(plot, kind="click", layer="log", index=index_of(plot, 3), at=None, lane=0, keys=[])
    assert got(get_click).row == 3
    report(plot, kind="hover", layer=None, index=-1, at=None, lane=0, keys=[])
    assert got(get_hover).layer is None
    a, b = plot._ticks(at(5)[0]), plot._ticks(at(15)[0])
    plot.widget._on_msg(None, {"type": "view", "range": [a, b], "lanes": ["a"]}, [])
    assert get_view().lanes == ("a",)
    # its cell run again: the new state replaces the old one
    again = anytimeline.marimo.clicked(plot)
    assert len(plot._handlers["click"]) == 1
    report(plot, kind="click", layer=None, index=-1, at=None, lane=-1, keys=[])
    assert got(again).layer is None
    assert got(get_click).row == 3
