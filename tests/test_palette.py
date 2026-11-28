"""The default colors: checked by measurement (contrast, and distance for colorblind
readers), so that an edit cannot make them worse; and how categories get them."""

from __future__ import annotations

import itertools
import re
from pathlib import Path

import numpy as np
import pytest
from colorcheck import colorblind_distance, contrast, distance, oklch

from anytimeline import Timeline, image, styling, traces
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
