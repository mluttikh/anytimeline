"""Hidden categories (``plot.hidden``, a click in the legend): the marks of a category are not
drawn, the axis and the lanes stay, and every row still maps to its mark."""

from __future__ import annotations

import numpy as np
import pytest
from kinds import every_kind
from test_spec_contract import check

from anytimeline import Timeline, gantt, image, levels
from anytimeline.data import NotFoundError
from anytimeline.layers import common

T0 = np.datetime64("2026-10-12T08:00", "ns")


def at(*minutes: float) -> np.ndarray:
    return T0 + (np.asarray(minutes) * 60e9).astype("timedelta64[ns]")


def log() -> Timeline:
    data = {
        "t": at(0, 10, 20, 30, 40, 50),
        "lane": ["a", "b", "c", "a", "b", "c"],
        "level": ["info", "info", "error", "info", "warn", None],
    }
    return Timeline().events(data, time="t", lane="lane", color="level", name="log")


def legend(plot: Timeline, k: int = 0) -> list[tuple[str, bool]]:
    items = plot._spec["layers"][k]["color"]["legend"]["items"]
    return [(it["label"], bool(it.get("hidden"))) for it in items]


def test_a_hidden_category_is_not_drawn_and_the_plot_stays_put() -> None:
    plot = log()
    plot._update_spec()
    time, lanes = plot._spec["time"]["extent"], plot._spec["lanes"]["names"]
    plot.hidden = {"level": ["info", "missing"]}
    layer = plot._spec["layers"][0]
    assert layer["count"] == 2
    assert dict(legend(plot)) == {"info": True, "error": False, "warn": False, "missing": True}
    assert layer["color"]["legend"]["hideable"]
    assert plot._spec["time"]["extent"] == time  # the axis of all the rows
    assert plot._spec["lanes"]["names"] == lanes  # lane "a" has nothing shown, and stays
    check(plot._spec)
    # each drawn mark is its row's: tooltips, clicks and the selection
    rec = plot._layers["log"]
    assert sorted(rec.rows[rec.perm].tolist()) == [2, 4]
    assert common.clicked(rec, 0) == {4}  # by lane: b (row 4), then c (row 2)
    plot.selection = {"log": [0, 2, 4]}  # a hidden row stays selected, and is not drawn
    assert np.frombuffer(plot.widget._marks["log"], "<i4").tolist() == [0, 1]
    with pytest.raises(NotFoundError, match="hides row 0"):
        plot._mark_at("log", 0)
    # the description counts what is drawn and says what is not
    text = plot.describe()
    assert text.startswith("Event chart. 2 events on 3 lanes")
    assert "Hidden: info and missing (level)." in text
    # shown again
    plot.hidden = {}
    assert plot._spec["layers"][0]["count"] == 6
    assert not any(h for _, h in legend(plot))


def test_hidden_is_checked_and_named_as_the_legend_names() -> None:
    plot = Timeline().events({"t": at(0, 1, 2), "n": [1, 2, 2]}, time="t", color="n")
    plot.hidden = {"n": [2], "other": []}
    assert plot.hidden == {"n": ["2"]}  # labels, as the legend names them; empty: dropped
    assert plot._spec["layers"][0]["count"] == 1
    with pytest.raises(TypeError, match="list of categories"):
        plot.hidden = {"n": "2"}  # ty: ignore[invalid-assignment]
    with pytest.raises(TypeError, match="dict"):
        plot.hidden = ["2"]  # ty: ignore[invalid-assignment]
    plot.hidden = {"nothing": ["x"]}  # no such column: nothing hidden
    assert plot._spec["layers"][0]["count"] == 3


def test_layers_colored_by_one_column_hide_together_and_the_browser_can_set_it() -> None:
    plot = log().events(
        {"t": at(5), "lane": ["a"], "level": ["info"]}, time="t", lane="lane", color="level"
    )
    plot.widget.hidden = {"level": ["info"]}  # as a click in the legend sets it
    assert plot.hidden == {"level": ["info"]}
    assert [layer["count"] for layer in plot._spec["layers"]] == [3, 0]


def test_a_picture_shows_hidden_entries_muted() -> None:
    plot = log()
    plot.hidden = {"level": ["error"]}
    plot.hidden = {}
    shown = plot.to_svg(width=500)
    plot.hidden = {"level": ["error"]}
    svg = plot.to_svg(width=500)
    assert ">error<" in svg  # still in the legend, in the muted color
    muted = image.THEMES["light"].muted
    assert svg.count(muted) > shown.count(muted)


def test_bars_with_links_and_states_and_series_hide() -> None:
    plan = {
        "task": ["Design", "Build", "Test", "Ship"],
        "start": np.array(
            ["2026-09-01", "2026-09-05", "2026-09-10", "2026-09-15"], "datetime64[D]"
        ),
        "end": np.array(["2026-09-05", "2026-09-10", "2026-09-15", "2026-09-16"], "datetime64[D]"),
        "phase": ["plan", "build", "build", "ship"],
        "after": [None, "Design", "Build", "Test"],
    }
    plot = gantt(plan, color="phase", depends="after")
    plot._update_spec()
    links = plot._spec["layers"][0]["links"]["count"]
    plot.hidden = {"phase": ["build"]}
    layer = plot._spec["layers"][0]
    assert layer["count"] == 2
    assert layer["links"] is None or layer["links"]["count"] < links  # links to hidden bars go
    check(plot._spec)
    states = {"t": at(0, 10, 20, 30), "lane": ["x"] * 4, "state": ["up", "down", "up", "down"]}
    plot = Timeline().states(states, time="t", lane="lane", state="state")
    plot.hidden = {"state": ["down"]}
    assert plot._spec["layers"][0]["count"] == 2
    check(plot._spec)
    samples = {"t": at(0, 1, 0, 1), "v": [1.0, 2.0, 3.0, 4.0], "s": ["a", "a", "b", "b"]}
    plot = Timeline().values(samples, time="t", value="v", series="s")
    title = plot._spec["layers"][0]["color"]["legend"]["title"]
    plot.hidden = {title: ["a"]}
    check(plot._spec)
    assert plot._spec["layers"][0]["count"] == 2


def test_a_layer_sent_as_levels_hides_too(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(levels, "LEVELS_FROM", 100)
    n = 800
    data = {"t": at(*range(n)), "kind": np.where(np.arange(n) % 4 == 0, "rare", "common")}
    plot = Timeline().events(data, time="t", color="kind")
    plot.hidden = {"kind": ["common"]}
    layer = plot._spec["layers"][0]
    assert layer["levels"]["total"] == 200
    check(plot._spec)


def test_every_kind_of_plot_hides_its_first_category() -> None:
    for name, plot in every_kind().items():
        plot._update_spec()
        for layer in plot._spec["layers"]:
            legend = layer["color"].get("legend")
            if not legend or legend["kind"] != "categories" or not legend.get("hideable"):
                continue
            plot.hidden = {legend["title"]: [legend["items"][0]["label"]]}
            check(plot._spec)
            plot.to_svg(width=600)
            plot.describe()
            plot.to_html()
            break
        else:
            continue
        assert any(
            it.get("hidden")
            for layer in plot._spec["layers"]
            for it in (layer["color"].get("legend") or {}).get("items", [])
        ), name


@pytest.mark.parametrize("kind", ["flame", "spans"])
def test_a_tree_of_bars_cannot_hide(kind: str) -> None:
    plot = every_kind()[kind]
    plot._update_spec()
    legend = plot._spec["layers"][0]["color"]["legend"]
    assert legend["hideable"] is False
    count = plot._spec["layers"][0]["count"]
    plot.hidden = {legend["title"]: [legend["items"][0]["label"]]}
    assert plot._spec["layers"][0]["count"] == count
