"""Ranges shown of colors by numbers (``plot.shown``, a drag across the legend's color bar).
The browser hides the marks outside the range by each mark's number, which Python sends;
Python skips them where it looks for marks (find, a box, snapping), in pictures and in
``describe()``; a layer sent as levels is laid out again."""

from __future__ import annotations

import json

import numpy as np
import pytest
from test_spec_contract import check

from anytimeline import Timeline, gantt, image, levels, page
from anytimeline.codec import decode
from anytimeline.levels import Grid, bin_marks

T0 = np.datetime64("2026-10-12T08:00", "ns")


def at(*minutes: float) -> np.ndarray:
    return T0 + (np.asarray(minutes) * 60e9).astype("timedelta64[ns]")


def log() -> Timeline:
    data = {
        "t": at(0, 10, 20, 30, 40, 50),
        "lane": ["a", "b", "c", "a", "b", "c"],
        "latency": [120.0, 80.0, 950.0, 300.0, np.nan, 510.0],
        "msg": ["start", "ok", "boom", "ok", "slow", "?"],
    }
    return Timeline().events(data, time="t", lane="lane", color="latency", text="msg", name="log")


def buffer(plot: Timeline, ref: dict) -> np.ndarray:
    return decode(ref, plot._buffers[ref["id"]])


def test_each_mark_carries_its_number() -> None:
    plot = log()
    plot._update_spec()
    layer = plot._spec["layers"][0]
    assert layer["color"]["legend"]["kind"] == "continuous"
    assert layer["color"]["legend"]["hideable"]
    numbers = buffer(plot, layer["color"]["numbers"])
    rec = plot._layers["log"]
    want = np.array([120.0, 80.0, 950.0, 300.0, np.nan, 510.0])[rec.perm]
    np.testing.assert_array_equal(numbers, want.astype(np.float32))  # in the browser's order
    check(plot._spec)


def test_showing_a_range_does_not_lay_the_plot_out_again() -> None:
    plot = log()
    plot._update_spec()
    spec = plot._spec
    plot.shown = {"latency": (100, 500)}
    assert plot._spec is spec  # the browser hides the others: nothing is sent again
    assert plot.shown == {"latency": (100.0, 500.0)}
    text = plot.widget._description
    assert text.startswith("Event chart. 2 events on 3 lanes")  # 120 and 300
    assert "Shown: latency from 100 to 500." in text
    plot.shown = {}
    assert plot.describe().startswith("Event chart. 6 events")


def test_shown_is_checked() -> None:
    plot = log()
    plot.shown = {"latency": [1, 2.5]}  # ty: ignore[invalid-assignment]
    assert plot.shown == {"latency": (1.0, 2.5)}
    for bad, error in [
        ({"latency": 3}, TypeError),
        ({"latency": "ab"}, TypeError),
        ({"latency": (1, 2, 3)}, TypeError),
        ({"latency": ("a", "b")}, TypeError),
        ({"latency": (5, 1)}, ValueError),
        ({"latency": (np.nan, 1)}, ValueError),
        ([1, 2], TypeError),
    ]:
        with pytest.raises(error):
            plot.shown = bad  # ty: ignore[invalid-assignment]


def test_the_browser_sets_it() -> None:
    plot = log()
    plot.widget.shown = {"latency": [100, 500]}  # as a drag across the color bar does
    assert plot.shown == {"latency": (100.0, 500.0)}
    plot.shown = {"latency": (0, 1000)}
    assert plot.widget.shown == {"latency": (0.0, 1000.0)}


def test_find_and_a_box_pass_over_marks_outside() -> None:
    plot = log()
    plot._update_spec()
    assert plot._find({"q": "ok"})["total"] == 2
    plot.shown = {"latency": (100, 500)}
    assert plot._find({"q": "ok"})["total"] == 1  # 80 is outside
    assert plot._find({"q": "slow"})["total"] == 0  # no number: outside
    lay = plot._laid["log"]
    box = {"kind": "box", "x": [float(lay.lo.min()) - 1, float(lay.lo.max()) + 1],
           "lanes": [0, 2], "xscale": "time", "mode": "replace"}  # fmt: skip
    plot._pick = box
    assert plot.selection == {"log": [0, 3]}


def test_a_picture_leaves_marks_outside_out_and_frames_the_range() -> None:
    plot = log()
    full = plot.to_svg(width=500)
    plot.shown = {"latency": (100, 500)}
    svg = plot.to_svg(width=500)
    assert svg.count("<path") < full.count("<path")
    assert ">100<" in svg  # the range's ends under the bar
    assert ">500<" in svg
    assert f'fill="{image.THEMES["light"].bg}" fill-opacity="0.7"' in svg  # the rest faded


def test_bars_carry_their_numbers() -> None:
    plan = {
        "task": ["Design", "Build", "Test", "Ship"],
        "start": np.array(
            ["2026-09-01", "2026-09-05", "2026-09-10", "2026-09-15"], "datetime64[D]"
        ),
        "end": np.array(["2026-09-05", "2026-09-10", "2026-09-15", "2026-09-16"], "datetime64[D]"),
        "cost": [1.5, 8.0, 3.25, 0.5],
        "after": [None, "Design", "Build", "Test"],
    }
    plot = gantt(plan, color="cost", depends="after")
    plot._update_spec()
    layer = plot._spec["layers"][0]
    assert len(buffer(plot, layer["color"]["numbers"])) == layer["count"] == 4
    full = plot.to_svg(width=600)
    plot.shown = {"cost": (1, 4)}
    svg = plot.to_svg(width=600)
    assert svg.count("<path") < full.count("<path")  # fewer arrows
    assert plot.describe().startswith("Gantt chart. 2 tasks"), plot.describe()
    check(plot._spec)


def test_a_bin_knows_its_lowest_and_highest_number() -> None:
    x = np.array([0.0, 0.1, 0.2, 5.0, 5.1])
    lane = np.zeros(5, dtype=np.int64)
    nums = np.array([3.0, np.nan, 1.0, np.nan, np.nan], dtype=np.float32)
    bins = bin_marks(x, lane, 1, Grid(0.0, 10.0), 1, numbers=nums)  # 2.5 wide
    assert bins.vlo is not None
    assert bins.vhi is not None
    assert (bins.vlo[0], bins.vhi[0]) == (1.0, 3.0)
    assert np.isnan([bins.vlo[1], bins.vhi[1]]).all()  # no number: never shown


def test_a_layer_sent_as_levels_is_laid_out_again_in_a_notebook(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(levels, "LEVELS_FROM", 100)
    n = 800
    data = {"t": at(*range(n)), "v": np.arange(n, dtype=np.float64)}
    plot = Timeline().events(data, time="t", color="v")
    plot.shown = {"v": (0, 199)}
    layer = plot._spec["layers"][0]
    assert layer["levels"]["total"] == 200  # its bins count the rows shown
    check(plot._spec)
    # a page has no Python: its levels are of every row, with each bin's numbers
    monkeypatch.setattr(page, "FULL_BYTES", 0)
    spec, _ = plot._page_data()
    assert spec["layers"][0]["levels"]["total"] == n
    assert spec["layers"][0]["levels"]["time"]["levels"][0]["vlo"] is not None
    assert json.loads(page.data(plot))["shown"] == {"v": [0.0, 199.0]}
    plot.shown = {}
    assert plot._spec["layers"][0]["levels"]["total"] == n


def test_categories_are_not_ranged() -> None:
    plot = Timeline().events({"t": at(0, 1), "k": ["a", "b"]}, time="t", color="k")
    plot.shown = {"k": (0, 1)}  # not a color by numbers: nothing hidden
    assert plot.describe().startswith("Event chart. 2 events")
    assert "Shown" not in plot.describe()
