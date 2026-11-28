"""Hidden categories (``plot.hidden``, a click in the legend). The browser hides them by each
mark's category, which Python sends; Python skips them where it looks for marks (find, a box,
snapping), in pictures and in ``describe()``; a layer sent as levels is laid out again."""

from __future__ import annotations

import numpy as np
import pytest
from kinds import every_kind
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
        "level": ["info", "info", "error", "info", "warn", None],
        "msg": ["start", "ok", "boom", "ok", "slow", "?"],
    }
    return Timeline().events(data, time="t", lane="lane", color="level", text="msg", name="log")


def buffer(plot: Timeline, ref: dict) -> np.ndarray:
    return decode(ref, plot._buffers[ref["id"]])


def test_each_mark_carries_its_category_and_the_legend_its_counts() -> None:
    plot = log()
    plot._update_spec()
    layer = plot._spec["layers"][0]
    legend = layer["color"]["legend"]
    assert legend["hideable"]
    assert {it["label"]: it["count"] for it in legend["items"]} == {
        "info": 3, "error": 1, "warn": 1, "missing": 1,
    }  # fmt: skip
    labels = [it["label"] for it in legend["items"]]
    codes = buffer(plot, layer["color"]["codes"])
    rec = plot._layers["log"]
    level = np.array(["info", "info", "error", "info", "warn", "missing"], dtype=object)
    assert [labels[c] for c in codes] == level[rec.perm].tolist()  # in the browser's order
    check(plot._spec)


def test_hiding_does_not_lay_the_plot_out_again() -> None:
    plot = log()
    plot._update_spec()
    spec = plot._spec
    plot.hidden = {"level": ["info", "missing"]}
    assert plot._spec is spec  # the browser hides them: nothing is sent again
    assert plot.hidden == {"level": ["info", "missing"]}
    text = plot.widget._description
    assert text.startswith("Event chart. 2 events on 3 lanes")
    assert "Hidden: info and missing (level)." in text
    plot.hidden = {}
    assert plot.describe().startswith("Event chart. 6 events")


def test_hidden_is_checked_and_named_as_the_legend_names() -> None:
    plot = Timeline().events({"t": at(0, 1, 2), "n": [1, 2, 2]}, time="t", color="n")
    plot.hidden = {"n": [2], "other": []}
    assert plot.hidden == {"n": ["2"]}  # labels, as the legend names them; empty: dropped
    with pytest.raises(TypeError, match="list of categories"):
        plot.hidden = {"n": "2"}  # ty: ignore[invalid-assignment]
    with pytest.raises(TypeError, match="dict"):
        plot.hidden = ["2"]  # ty: ignore[invalid-assignment]


def test_the_browser_sets_it() -> None:
    plot = log()
    plot.widget.hidden = {"level": ["info"]}  # as a click in the legend does
    assert plot.hidden == {"level": ["info"]}


def test_find_a_box_and_snapping_pass_over_hidden_marks() -> None:
    plot = log()
    plot._update_spec()
    assert plot._find({"q": "ok"})["total"] == 2
    plot.hidden = {"level": ["info"]}
    assert plot._find({"q": "ok"})["total"] == 0  # both "ok" are info
    assert plot._find({"q": "boom"})["total"] == 1
    lay = plot._laid["log"]
    box = {"kind": "box", "x": [float(lay.lo.min()) - 1, float(lay.lo.max()) + 1],
           "lanes": [0, 2], "xscale": "time", "mode": "replace"}  # fmt: skip
    plot._pick = box
    assert plot.selection == {"log": [2, 4, 5]}  # not rows 0, 1 and 3 (info)
    lane_a = 0
    edge = plot._snap({"lane": lane_a, "at": float(lay.lo.min()), "within": 1e12, "scale": "time"})
    assert edge["edge"] is None  # lane a holds info only


def test_a_picture_leaves_hidden_marks_out_and_mutes_their_entry() -> None:
    plot = log()
    items = plot._spec["layers"][0]["color"]["legend"]["items"]
    info = next(it for it in items if it["label"] == "info")
    shown = plot.to_svg(width=500)
    plot.hidden = {"level": ["info"]}
    svg = plot.to_svg(width=500)
    assert info["color"] in shown
    assert info["color"] not in svg  # neither its marks nor its swatch
    assert ">info<" in svg  # still in the legend, muted and struck through
    muted = image.THEMES["light"].muted
    assert svg.count(muted) > shown.count(muted)


def test_bars_links_states_and_series_carry_categories() -> None:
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
    layer = plot._spec["layers"][0]
    assert len(buffer(plot, layer["color"]["codes"])) == layer["count"] == 4
    shown = plot.to_svg(width=600)
    plot.hidden = {"phase": ["build"]}
    svg = plot.to_svg(width=600)
    assert svg.count("<path") < shown.count("<path")  # fewer arrows
    check(plot._spec)
    samples = {"t": at(0, 1, 0, 1), "v": [1.0, 2.0, 3.0, 4.0], "s": ["a", "a", "b", "b"]}
    plot = Timeline().values(samples, time="t", value="v", series="s")
    plot._update_spec()
    layer = plot._spec["layers"][0]
    assert buffer(plot, layer["runs"]["code"]).tolist() == [0, 1]
    title = layer["color"]["legend"]["title"]
    plot.hidden = {title: ["a"]}
    assert plot.describe().startswith("Line chart. 2 samples")
    check(plot._spec)


def test_a_bin_knows_its_categories() -> None:
    x = np.array([0.0, 0.1, 0.2, 5.0, 5.1])
    lane = np.zeros(5, dtype=np.int64)
    codes = np.array([0, 2, 2, 1, 40])
    bins = bin_marks(x, lane, 1, Grid(0.0, 10.0), 1, codes=codes, n_codes=41)  # 2.5 wide
    assert bins.cats is not None
    assert bins.cats.tolist() == [0b101, (1 << 1) | (1 << 31)]  # 31 and up: bit 31


def test_a_layer_sent_as_levels_is_laid_out_again_in_a_notebook(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(levels, "LEVELS_FROM", 100)
    n = 800
    data = {"t": at(*range(n)), "kind": np.where(np.arange(n) % 4 == 0, "rare", "common")}
    plot = Timeline().events(data, time="t", color="kind")
    plot.hidden = {"kind": ["common"]}
    layer = plot._spec["layers"][0]
    assert layer["levels"]["total"] == 200  # its bins count the rows shown
    check(plot._spec)
    # a page has no Python: its levels are of every row, with each bin's categories
    monkeypatch.setattr(page, "FULL_BYTES", 0)  # (sent as levels, not whole)
    spec, _ = plot._page_data()
    assert spec["layers"][0]["levels"]["total"] == n
    assert spec["layers"][0]["levels"]["time"]["levels"][0]["cats"] is not None
    assert len(plot._layers[plot.layers[0]].perm) == 200  # the widget's, kept
    plot.hidden = {}
    assert plot._spec["layers"][0]["levels"]["total"] == n


def test_every_kind_of_plot_hides_its_first_category() -> None:
    for name, plot in every_kind().items():
        plot._update_spec()
        for layer in plot._spec["layers"]:
            legend = layer["color"].get("legend")
            if not legend or legend["kind"] != "categories":
                continue
            assert legend["hideable"], name
            assert (
                layer["color"].get("codes")
                or layer.get("runs", {}).get("code")
                or layer.get("levels")
            ), name
            plot.hidden = {legend["title"]: [legend["items"][0]["label"]]}
            check(plot._spec)
            plot.to_svg(width=600)
            plot.describe()
            plot.to_html()
            break


def test_a_story_hides_the_boxes_of_hidden_events_too() -> None:
    from anytimeline import story
    from anytimeline.synthetic import incident

    data = incident()
    plot = story(data, "{title}", color="kind")
    alerts = [t for t, k in zip(data["title"], data["kind"], strict=True) if k == "alert"]
    others = [t for t, k in zip(data["title"], data["kind"], strict=True) if k != "alert"]
    shown = plot.to_svg(width=1200, height=600)
    assert any(f">{t}<" in shown for t in alerts)
    plot.hidden = {"kind": ["alert"]}
    svg = plot.to_svg(width=1200, height=600)
    assert not any(f">{t}<" in svg for t in alerts)  # neither their marks nor their boxes
    assert any(f">{t}<" in svg for t in others)
