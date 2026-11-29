"""Themes from Python (themes.py): built-in ones and a reader's own, as the browser gets them
(``_theme``, pages) and as pictures draw them. The browser applies them
(interaction.spec.ts); test_contrast.py checks their colors."""

from __future__ import annotations

import json

import numpy as np
import pytest

import anytimeline as atl
from anytimeline import Theme, Timeline, image, page, themes


def plot(**options: object) -> Timeline:
    t0 = np.datetime64("2026-10-12T08:00", "ns")
    data = {
        "t": t0 + (np.arange(4) * 60e9).astype("timedelta64[ns]"),
        "lane": ["a", "b", "a", "b"],
        "level": ["info", "warn", "info", "info"],
    }
    return Timeline(**options).events(data, time="t", lane="lane", color="level")  # ty: ignore[invalid-argument-type]


def test_a_name_is_a_built_in_theme_and_kept_as_a_theme() -> None:
    p = Timeline(theme="print")
    assert p.theme == Theme(base="print")
    assert p.theme.resolved_scheme == "light"
    assert Timeline().theme == Theme()
    assert Timeline().theme.resolved_scheme == "auto"
    assert Theme("dark").resolved_scheme == "dark"
    assert Theme("high-contrast", scheme="light").resolved_scheme == "light"
    with pytest.raises(ValueError, match="theme must be one of"):
        Timeline(theme="sepia")  # ty: ignore[invalid-argument-type]
    with pytest.raises(TypeError, match="theme"):
        Timeline(theme=3)  # ty: ignore[invalid-argument-type]


def test_colors_are_checked_and_written_as_hex() -> None:
    t = Theme(accent="teal", background="#fff", grid=True)
    assert t.accent == "#0ca678"
    assert t.background == "#ffffff"
    assert t.grid is None  # (True: the base's)
    with pytest.raises(ValueError, match="accent must be a hex color"):
        Theme(accent="not a color")
    with pytest.raises(TypeError, match="text must be a color"):
        Theme(text=3)  # ty: ignore[invalid-argument-type]
    with pytest.raises(ValueError, match="base must be one of"):
        Theme(base="sepia")  # ty: ignore[invalid-argument-type]
    with pytest.raises(ValueError, match="scheme must be one of"):
        Theme(scheme="dim")  # ty: ignore[invalid-argument-type]
    with pytest.raises(ValueError, match="font"):
        Theme(font="Inter; color: red")
    with pytest.raises(ValueError, match="font"):
        Theme(font=" ")


def test_a_readers_colors_change_both_sets_and_lines_go() -> None:
    t = Theme(base="auto", accent="#0b7285", grid=False, band="#f0f0f0")
    for dark in (False, True):
        c = t.colors(dark)
        assert c["accent"] == "#0b7285"
        assert c["grid"] == c["bg"]  # no grid: drawn in the background
        assert c["band"] == "#f0f0f0"
    assert t.colors(False)["bg"] == themes.LIGHT["bg"]
    assert t.colors(True)["bg"] == themes.DARK["bg"]
    minimal = Theme("minimal").colors(False)
    assert minimal["grid"] == minimal["band"] == minimal["bg"]


def test_replace_changes_a_field() -> None:
    p = Timeline(theme=Theme(base="minimal", font="Inter"))
    p.theme = p.theme.replace(accent="#0b7285")
    assert p.theme == Theme(base="minimal", font="Inter", accent="#0b7285")


def test_fonts_come_before_the_systems() -> None:
    assert Theme().font_family == themes.FONT
    assert Theme(font="Inter").font_family == f"Inter, {themes.FONT}"
    assert Theme(font="Source Sans 3").font_family == f'"Source Sans 3", {themes.FONT}'
    assert Theme(font="'IBM Plex Sans', serif").font_family.startswith("'IBM Plex Sans', serif, ")


def test_the_browser_gets_the_scheme_both_sets_and_the_font() -> None:
    p = plot(theme=Theme(base="minimal", font="Inter"))
    spec = p._theme
    assert spec == p.theme.to_spec()
    assert spec["scheme"] == "auto"
    assert set(spec["light"]) == set(themes.TOKENS) == set(spec["dark"])
    assert spec["font"].startswith("Inter, ")
    # a change reaches the widget
    w = p.widget
    assert w._theme == spec
    p.theme = "print"  # ty: ignore[invalid-assignment]  (a name is kept as a Theme)
    assert w._theme["scheme"] == "light"
    assert w._theme["light"]["text"] == "#000000"


def test_a_page_carries_the_theme() -> None:
    data = json.loads(page.data(plot(theme="dark")))
    assert data["theme"]["scheme"] == "dark"
    assert data["theme"]["dark"]["bg"] == themes.DARK["bg"]


def test_a_default_theme_for_the_session() -> None:
    with atl.defaults(plot={"theme": "minimal"}):
        assert Timeline().theme == Theme("minimal")
    assert Timeline().theme == Theme()


def test_pictures_draw_in_the_plots_theme() -> None:
    p = plot(theme=Theme(base="print", font="Georgia", accent="#0b7285"))
    svg = p.to_svg(width=500)
    assert 'font-family="Georgia, system-ui' in svg
    assert themes.LIGHT["band"] not in svg  # print: no bands
    # the default: light when the theme follows the page
    assert image.resolve(plot(), None) == image.THEMES["light"]
    # "light" or "dark": the plot's theme in that scheme
    hc = plot(theme="high-contrast")
    dark = image.resolve(hc, "dark")
    assert dark.bg == "#000000"
    assert dark.dark
    assert image.resolve(hc, "light").bg == "#ffffff"
    # another theme: that one
    assert image.resolve(plot(), "print").text == "#000000"
    assert image.resolve(plot(), Theme("dark")).bg == themes.DARK["bg"]
    assert 'fill="#000000"' in hc.to_svg(width=500, theme="dark")  # its background


def test_pictures_take_the_scheme_the_browser_shows() -> None:
    # the Export menu: the browser says light or dark; the plot's theme in that scheme
    p = plot(theme="minimal")
    svg = p._figure({"width": 500, "height": 200, "theme": "dark"})
    assert themes.DARK["bg"] in svg
    assert themes.DARK["grid"] not in svg  # minimal: no grid lines


def test_quoted_fonts_stay_inside_the_svg_attribute() -> None:
    svg = plot(theme=Theme(font='"Fira Sans"')).to_svg(width=500)
    assert "font-family=\"'Fira Sans', system-ui" in svg


def legend_colors(p: Timeline) -> list[str]:
    return [i["color"] for i in p._spec["layers"][0]["color"]["legend"]["items"]]


def test_a_themes_palette_colors_layers_without_their_own() -> None:
    assert legend_colors(plot()) == ["#2a78d6", "#eb6834"]
    p = plot(theme=Theme(palette="okabe-ito"))
    assert legend_colors(p) == ["#e69f00", "#56b4e9"]
    p = plot(theme=Theme(palette=["teal", "#7048e8"]))
    assert legend_colors(p) == ["#0ca678", "#7048e8"]
    # "anytimeline": the default, with its dark steps and its "other"
    assert plot(theme=Theme(palette="anytimeline")).theme.layer_palette is None
    # a layer's own palette wins
    t0 = np.datetime64("2026-10-12T08:00", "ns")
    data = {"t": [t0, t0], "lane": ["a", "b"], "level": ["x", "y"]}
    own = Timeline(theme=Theme(palette="okabe-ito")).events(
        data, time="t", lane="lane", color="level", palette="tab10"
    )
    assert legend_colors(own) == ["#1f77b4", "#ff7f0e"]


def test_a_new_palette_colors_the_layers_again() -> None:
    p = plot()
    w = p.widget
    p.theme = Theme(palette="petroff10")
    assert legend_colors(p) == ["#3f90da", "#ffa90e"]
    assert w._spec["layers"][0]["color"]["legend"]["items"][0]["color"] == "#3f90da"
    p.theme = p.theme.replace(font="Inter")  # the same palette: the layers stay
    p.theme = "auto"  # ty: ignore[invalid-assignment]  (a name is kept as a Theme)
    assert legend_colors(p) == ["#2a78d6", "#eb6834"]


def test_a_themes_colormap_colors_numbers() -> None:
    t0 = np.datetime64("2026-10-12T08:00", "ns")
    data = {"t": [t0, t0], "lane": ["a", "b"], "ms": [1.0, 9.0]}
    p = Timeline(theme=Theme(colormap="magma")).intervals(
        {**data, "end": [t0 + np.timedelta64(1, "s")] * 2},
        start="t",
        end="end",
        lane="lane",
        color="ms",
    )
    assert p._spec["layers"][0]["color"]["legend"]["colors"][0] == "#000004"
    q = Timeline(theme=Theme(colormap=["#ffffff", "#000000"])).events(
        data, time="t", lane="lane", color="ms"
    )
    assert q._spec["layers"][0]["color"]["legend"]["colors"] == ["#ffffff", "#000000"]


def test_palettes_and_sizes_are_checked() -> None:
    with pytest.raises(ValueError, match="unknown palette"):
        Theme(palette="pastel")
    with pytest.raises(ValueError, match="palette\\[1\\]"):
        Theme(palette=["#000000", "nope"])
    with pytest.raises(TypeError, match="palette"):
        Theme(palette=[])
    with pytest.raises(ValueError, match="unknown colormap"):
        Theme(colormap="no-such-map")
    with pytest.raises(ValueError, match="bar_height must be from 4 to 200"):
        Theme(bar_height=2)
    with pytest.raises(TypeError, match="radius must be a number"):
        Theme(radius="4px")  # ty: ignore[invalid-argument-type]
    with pytest.raises(ValueError, match="radius"):
        Theme(radius=-1)
    assert Theme(palette=["red"]).palette == ("#d62728",)  # (kept as a tuple: frozen)


def test_the_browser_gets_the_bars_sizes() -> None:
    assert Theme().to_spec()["radius"] == themes.RADIUS
    assert Theme().to_spec()["bar_height"] is None
    spec = Theme(radius=0, bar_height=14).to_spec()
    assert (spec["radius"], spec["bar_height"]) == (0, 14)


def test_pictures_round_and_cap_bars_as_the_theme_says() -> None:
    t0 = np.datetime64("2026-10-12T08:00", "ns")
    data = {
        "start": [t0, t0 + np.timedelta64(1, "h")],
        "end": [t0 + np.timedelta64(1, "h"), t0 + np.timedelta64(3, "h")],
        "lane": ["a", "b"],
        "done": [0.5, 0.0],
    }

    def svg(theme: Theme) -> str:
        p = Timeline(theme=theme, height=400).intervals(data, lane="lane", progress="done")
        return p.to_svg(width=600)

    assert 'rx="2.5"' in svg(Theme())
    assert "rx=" not in svg(Theme(radius=0)).split("<g", 1)[-1].split("legend")[0]
    rounded = svg(Theme(radius=6, bar_height=10))
    assert 'rx="5"' in rounded  # (at most half the bar's height)
    assert 'height="10"' in rounded
    assert "A5 5 0 0 1 " in rounded  # the part still to do: its right end rounded
