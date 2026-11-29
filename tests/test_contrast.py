"""Contrast floors in every theme (WCAG 2): 4.5:1 for text, 3:1 for marks, lines and focus
rings, on the plot's background and on its lane bands. The browser's theme is read from
widget.css, and the SVG twin's (image.THEMES) must be the same colors."""

from __future__ import annotations

import re
from pathlib import Path

import numpy as np
import pytest
from colorcheck import contrast

from anytimeline import Timeline, image, styling, themes

CSS = (Path(__file__).parent.parent / "js" / "src" / "widget.css").read_text(encoding="utf-8")

TEXT = ("text", "muted")
"""Colors of text: at least 4.5:1."""
MARKS = ("select", "accent", "over")
"""Colors of marks, lines and rings: at least 3:1."""


def css_theme(selector: str) -> dict[str, str]:
    """The ``--atl-*`` colors the first rule of widget.css whose selector (at the start of a
    line) starts with ``selector`` sets."""
    m = re.search(r"(?m)^" + re.escape(selector) + r"[^{]*\{([^}]*)\}", CSS)
    assert m, selector
    return dict(re.findall(r"--atl-([a-z]+):\s*(#[0-9a-f]{6})", m.group(1)))


THEMES = {"light": css_theme(".atl-root"), "dark": css_theme(".dark .atl-root")}
assert THEMES["light"]["bg"] == "#ffffff"


@pytest.mark.parametrize("name", THEMES)
def test_the_browser_and_pictures_share_a_theme(name: str) -> None:
    css, twin = THEMES[name], image.THEMES[name]
    for key in ("bg", "text", "muted", "grid", "band", "select", "accent", "over", "border"):
        assert css[key] == getattr(twin, key), key


def test_the_default_theme_is_the_stylesheets() -> None:
    # themes.py's light and dark sets are widget.css's (and so the pictures')
    assert THEMES["light"] == themes.LIGHT
    assert THEMES["dark"] == themes.DARK


@pytest.mark.parametrize("name", themes.BASES)
@pytest.mark.parametrize("dark", [False, True])
def test_every_built_in_theme_stands_out(name: str, dark: bool) -> None:
    t = themes.Theme(name).colors(dark)  # ty: ignore[invalid-argument-type]
    for under in {t["bg"], t["band"]}:
        for key in TEXT:
            assert contrast(t[key], under) >= 4.5, (name, key, under)
        for key in MARKS:
            assert contrast(t[key], under) >= 3, (name, key, under)
    if name == "high-contrast":
        assert contrast(t["text"], t["bg"]) >= 15
        assert contrast(t["muted"], t["bg"]) >= 7
        assert contrast(t["grid"], t["bg"]) >= 3


@pytest.mark.parametrize("name", THEMES)
def test_text_and_marks_stand_out(name: str) -> None:
    t = THEMES[name]
    for under in (t["bg"], t["band"]):
        for key in TEXT:
            assert contrast(t[key], under) >= 4.5, (key, under)
        for key in MARKS:
            assert contrast(t[key], under) >= 3, (key, under)
        # marks without a value, and the categories past the palette, do not vanish
        for gray in (styling.MISSING_COLOR, styling.OTHER_COLOR):
            assert contrast(styling.DARK_STEPS[gray] if name == "dark" else gray, under) >= 3


def test_the_palette_dark_steps_stand_out_on_dark() -> None:
    # the light steps of aqua, yellow and magenta are under 3:1 on white (decision 0026):
    # symbols, labels and tooltips are their second cue
    for c in styling.PALETTE_DARK:
        assert contrast(c, THEMES["dark"]["bg"]) >= 3, c
    low = [c for c in styling.PALETTE if contrast(c, "#ffffff") < 3]
    assert low == ["#1baf7a", "#eda100", "#e87ba4"]


def test_the_system_dark_theme_is_the_same_dark() -> None:
    # widget.css repeats the dark colors for a host that follows the OS's dark mode
    assert css_theme("  body:not([data-jp-theme-light])") == THEMES["dark"]


def test_a_missing_value_gets_its_dark_step() -> None:
    t = np.array(["2026-10-12T08:00", "2026-10-12T09:00"], dtype="datetime64[ns]")
    plot = Timeline().events({"t": t, "level": ["info", None]}, time="t", color="level")
    plot._update_spec()
    steps = plot._spec["layers"][0]["color"]["steps"]
    assert [styling.MISSING_COLOR, styling.MISSING_DARK] in steps
    svg = plot.to_svg(width=400, theme="dark")
    assert styling.MISSING_DARK in svg  # the legend's swatch
