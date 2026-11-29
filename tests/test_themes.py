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
