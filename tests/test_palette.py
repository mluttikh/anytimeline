"""The default colors: checked by measurement (contrast, and distance for colorblind
readers), so that an edit cannot make them worse; and how categories get them."""

from __future__ import annotations

import itertools
import re
from pathlib import Path

import numpy as np
import pytest
from colorcheck import colorblind_distance, contrast, distance, oklch

from anytimeline import Theme, Timeline, gantt, image, styling, traces
from anytimeline.codec import decode

LIGHT_BG = image.THEMES["light"].bg
DARK_BG = image.THEMES["dark"].bg
STEPS = {"light": (styling.PALETTE, LIGHT_BG), "dark": (styling.PALETTE_DARK, DARK_BG)}
BAND = {"light": (0.43, 0.78), "dark": (0.48, 0.70)}
"""OKLCH lightness a categorical color keeps to on each background."""

COLORBLIND_MIN = 8.0
"""ΔE between neighbors in the palette's order, for protanopes and deuteranopes."""
NORMAL_MIN = 15.0
"""ΔE between neighbors with normal color vision."""


def css_variables() -> dict[str, dict[str, str]]:
    """The theme's colors in widget.css: the light block, then the first dark block."""
    css = (Path(__file__).parents[1] / "js/src/widget.css").read_text(encoding="utf-8")
    blocks = re.findall(r"\{([^{}]*--atl-bg:\s*#[^{}]*)\}", css)  # not forced colors
    light, dark = (dict(re.findall(r"--atl-([a-z]+):\s*(#[0-9a-f]{6})", b)) for b in blocks[:2])
    return {"light": light, "dark": dark}


@pytest.mark.parametrize("mode", ["light", "dark"])
def test_each_step_has_the_lightness_and_chroma_of_a_categorical_color(mode: str) -> None:
    colors, _ = STEPS[mode]
    lo, hi = BAND[mode]
    for c in colors:
        lightness, chroma = oklch(c)
        assert lo <= lightness <= hi, (c, lightness)
        assert chroma >= 0.10, (c, chroma)  # below, a hue reads as gray


@pytest.mark.parametrize("mode", ["light", "dark"])
def test_neighbors_in_the_order_stay_apart_also_for_colorblind_readers(mode: str) -> None:
    colors, _ = STEPS[mode]
    for a, b in itertools.pairwise(colors):
        assert colorblind_distance(a, b) >= COLORBLIND_MIN, (a, b)
        assert distance(a, b) >= NORMAL_MIN, (a, b)


def test_marks_stand_out_from_the_background() -> None:
    # dark steps: 3:1 (WCAG's minimum for graphics); light steps: aqua, yellow and magenta
    # are below 3:1 on white, so symbols, labels and tooltips stay a second cue
    assert all(contrast(c, DARK_BG) >= 3.0 for c in styling.PALETTE_DARK)
    low = {c for c in styling.PALETTE if contrast(c, LIGHT_BG) < 3.0}
    assert low == {"#1baf7a", "#eda100", "#e87ba4"}
    assert all(contrast(c, LIGHT_BG) >= 2.0 for c in styling.PALETTE)


@pytest.mark.parametrize("mode", ["light", "dark"])
def test_the_theme_colors_agree_with_the_palette(mode: str) -> None:
    colors, bg = STEPS[mode]
    css = css_variables()[mode]
    theme = image.THEMES[mode]
    # the stylesheet and the SVG pictures use the same colors
    for name in ("bg", "text", "muted", "grid", "select", "accent", "over"):
        assert css[name] == getattr(theme, name), name
    # the accent (a layer in one color, measures) is the first color, and text in it reads
    assert distance(theme.accent, colors[0]) < 2.0
    assert contrast(theme.accent, bg) >= 4.5
    # the selection's rings are apart from every color they can be around
    for c in [*colors, theme.accent]:
        assert distance(theme.select, c) >= 25, c


def test_other_and_missing_are_two_grays() -> None:
    # each with a step per background: apart, and neither vanishing (3:1)
    for other, missing, bg in (
        (styling.OTHER_COLOR, styling.MISSING_COLOR, LIGHT_BG),
        (styling.OTHER_DARK, styling.MISSING_DARK, DARK_BG),
    ):
        assert distance(other, missing) >= NORMAL_MIN
        assert contrast(other, bg) >= 3.0
        assert contrast(missing, bg) >= 3.0
    assert styling.DARK_STEPS[styling.OTHER_COLOR] == styling.OTHER_DARK
    assert styling.DARK_STEPS[styling.MISSING_COLOR] == styling.MISSING_DARK


def test_the_colors_of_a_trace_comparison_stay_apart() -> None:
    colors = list(traces.CHANGE_COLORS.values())
    for a, b in itertools.combinations(colors, 2):
        assert distance(a, b) >= NORMAL_MIN, (a, b)
        assert colorblind_distance(a, b) >= 7.0, (a, b)


# ---------------------------------------------------------------------- how colors are given


def buffer(plot: Timeline, ref: dict) -> np.ndarray:
    return decode(ref, plot._buffers[ref["id"]])


def events(kinds: list[str]) -> dict[str, object]:
    n = len(kinds)
    return {"time": np.datetime64("2026-11-01T08:00", "s") + np.arange(n), "kind": kinds}


def legend(plot: Timeline) -> dict[str, str]:
    items = plot._spec["layers"][0]["color"]["legend"]["items"]
    return {i["label"]: i["color"] for i in items}


def test_categories_take_the_palette_in_order() -> None:
    plot = Timeline().events(events(["a", "b", "c"]), color="kind")
    assert list(legend(plot).values()) == styling.PALETTE[:3]
    steps = plot._spec["layers"][0]["color"]["steps"]
    assert steps == [[c, styling.DARK_STEPS[c]] for c in styling.PALETTE[:3]]


def test_past_eight_categories_the_most_frequent_seven_keep_colors() -> None:
    # "i" and "j" are the rarest; the others keep their order, and no color repeats
    kinds = [k for k in "abcdefghij" for _ in range(1 if k in "ij" else 3)]
    colors = legend(Timeline().events(events(kinds), color="kind"))
    assert [colors[k] for k in "abcdefg"] == styling.PALETTE[:7]
    assert colors["h"] == colors["i"] == colors["j"] == styling.OTHER_COLOR
    assert styling.PALETTE[7] not in colors.values()


def test_frequency_decides_who_keeps_a_color() -> None:
    kinds = list("abcdefghi") + ["i"] * 5  # "i" is the most frequent, "h" ties with the rest
    colors = legend(Timeline().events(events(kinds), color="kind"))
    assert colors["i"] != styling.OTHER_COLOR
    assert colors["h"] == styling.OTHER_COLOR  # of equal counts, the later ones give way


def test_named_palettes() -> None:
    for name, colors in styling.PALETTES.items():
        plot = Timeline().events(events(["a", "b"]), color="kind", palette=name)
        assert list(legend(plot).values()) == colors[:2]
    # tab10 is the look before 0.7: its colors repeat, and have no dark steps
    plot = Timeline().events(events(list("abcdefghijk")), color="kind", palette="tab10")
    assert legend(plot)["k"] == styling.TAB10[0]
    assert plot._spec["layers"][0]["color"]["steps"] is None
    with pytest.raises(ValueError, match="unknown palette 'tab11'"):
        Timeline().events(events(["a"]), color="kind", palette="tab11")


def test_a_dict_palette_leaves_the_others_the_colors_it_does_not_use() -> None:
    blue, orange = styling.PALETTE[0], styling.PALETTE[1]
    plot = Timeline().events(events(["a", "b", "c"]), color="kind", palette={"b": blue})
    colors = legend(plot)
    assert colors["b"] == blue
    assert [colors["a"], colors["c"]] == [orange, styling.PALETTE[2]]


def test_a_dark_step_given_as_a_color_keeps_its_pair_from_swapping() -> None:
    # "b" is drawn in blue's dark step: a dark background must not turn "a"'s blue into it
    blue = styling.PALETTE[0]
    plot = Timeline().events(
        events(["a", "b"]), color="kind", palette={"a": blue, "b": styling.DARK_STEPS[blue]}
    )
    assert plot._spec["layers"][0]["color"]["steps"] is None


def test_every_layer_sends_its_steps() -> None:
    t = np.datetime64("2026-11-01T08:00", "s") + np.arange(4)
    plot = (
        Timeline()
        .events({"time": t, "kind": list("abab")}, color="kind")
        .intervals(
            {"start": t, "end": t + np.timedelta64(1, "s"), "kind": list("abab")},
            color="kind",
            name="bars",
        )
        .values({"time": t, "value": [1.0, 2, 3, 4], "s": list("aabb")}, series="s", name="v")
    )
    for layer in plot._spec["layers"]:
        assert layer["color"]["steps"] == [[c, styling.DARK_STEPS[c]] for c in styling.PALETTE[:2]]


def test_a_dark_picture_draws_the_dark_steps() -> None:
    plot = Timeline().events(events(["a", "b"]), color="kind")
    light, dark = plot.to_svg(), plot.to_svg(theme="dark")
    for c, d in list(styling.DARK_STEPS.items())[:2]:
        assert c in light
        assert d not in light
        assert d in dark  # the marks and the legend
        assert c not in dark


# ---------------------------------------------------------------------- the status palette


def test_the_status_colors_stay_apart_and_have_dark_steps() -> None:
    colors = styling.STATUS_COLORS
    for (a, x), (b, y) in itertools.combinations(colors.items(), 2):
        assert distance(x, y) >= NORMAL_MIN, (a, b)
        # green and red are closest for colorblind readers: bad bars are hatched as well
        assert colorblind_distance(x, y) >= (7.0 if {a, b} == {"ok", "bad"} else 11.0), (a, b)
    for kind in ("ok", "active", "warning", "bad"):
        assert colors[kind] in styling.DARK_STEPS, kind
        assert contrast(styling.DARK_STEPS[colors[kind]], DARK_BG) >= 3.0, kind


def test_states_are_known_by_their_words() -> None:
    assert styling.status_of("UP") == "ok"
    assert styling.status_of("in_progress") == "active"
    assert styling.status_of("In-Progress") == "active"
    assert styling.status_of(" degraded ") == "warning"
    assert styling.status_of("crit") == "bad"  # Mermaid's
    assert styling.status_of("skipped") == "neutral"
    assert styling.status_of("weird") is None
    words = [w for kind in styling.STATUS.values() for w in kind]
    assert len(words) == len(set(words))  # each word one kind


def test_the_status_palette_colors_by_meaning_best_first() -> None:
    kinds = ["down", "up", "degraded", "weird", "maintenance", "active", "odd"]
    plot = Timeline().events(events(kinds), color="kind", palette="status")
    colors = legend(plot)
    s = styling.STATUS_COLORS
    assert list(colors) == ["up", "active", "degraded", "down", "maintenance", "odd", "weird"]
    assert [colors[k] for k in ("up", "active", "degraded", "down", "maintenance")] == [
        s["ok"], s["active"], s["warning"], s["bad"], s["neutral"],
    ]  # fmt: skip
    # the others: the default palette's colors that say no state (not blue: "active")
    assert {colors["odd"], colors["weird"]} <= set(styling.PALETTE) - set(s.values())


def test_a_declared_order_stays_with_the_status_palette() -> None:
    pd = pytest.importorskip("pandas")
    kinds = pd.Categorical(["up", "down", "degraded"], categories=["down", "degraded", "up"])
    t = np.datetime64("2026-11-01T08:00", "s") + np.arange(3)
    plot = Timeline().events(
        pd.DataFrame({"time": t, "kind": kinds}), color="kind", palette="status"
    )
    assert list(legend(plot)) == ["down", "degraded", "up"]


def test_bars_in_a_bad_state_are_hatched() -> None:
    health = {"time": [0, 5, 9, 12], "state": ["up", "degraded", "down", "up"]}
    layer = Timeline().states(health, palette="status")._spec["layers"][0]
    marks = {i["label"]: i["pattern"] for i in layer["pattern"]["legend"]["items"]}
    assert marks == {"up": "solid", "degraded": "solid", "down": "hatch"}
    # the theme's palette too; a pattern= of the layer's own wins; nothing bad: none
    themed = Timeline(theme=Theme(palette="status")).states(health)._spec["layers"][0]
    assert themed["pattern"]["legend"]["items"] == layer["pattern"]["legend"]["items"]
    own = Timeline().states(health, palette="status", pattern="dots")._spec["layers"][0]
    assert own["pattern"] == {**own["pattern"], "value": "dots", "values": None}
    fine = Timeline().states({"time": [0, 5], "state": ["up", "degraded"]}, palette="status")
    assert fine._spec["layers"][0]["pattern"]["value"] == "solid"
    # intervals and gantt: colored by a column of states
    jobs = {
        "start": [0.0, 2.0],
        "end": [1.0, 3.0],
        "task": ["a", "b"],
        "status": ["done", "late"],
    }
    chart = gantt(jobs, color="status", palette="status")
    marks = {
        i["label"]: i["pattern"] for i in chart._spec["layers"][0]["pattern"]["legend"]["items"]
    }
    assert marks == {"done": "solid", "late": "hatch"}
