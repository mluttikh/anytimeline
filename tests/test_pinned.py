"""Lanes pinned to the top (``plot.pinned``): the setting, and what pictures, pages and
``code()`` make of it. The browser keeps them at the top (lanes_pinned.spec.ts)."""

from __future__ import annotations

import json
import re
from typing import Any

import numpy as np

from anytimeline import Timeline, View, page

T0 = np.datetime64("2026-10-12T08:00:00", "s")
NAMES = [f"lane {k:02d}" for k in range(40)]


def table(lanes: list[str]) -> dict[str, Any]:
    n = len(lanes)
    return {"t": T0 + np.arange(n).astype("timedelta64[s]"), "lane": lanes}


def names_top_down(svg: str) -> list[str]:
    """The lanes' names in the picture, top to bottom."""
    found = re.findall(r'<text[^>]*y="([\d.]+)"[^>]*>(lane \d\d)</text>', svg)
    return [name for _, name in sorted(found, key=lambda m: float(m[0]))]


def test_the_setting() -> None:
    plot = Timeline().events(table(NAMES[:3]), time="t", lane="lane")
    assert plot.pinned == []
    plot.pinned = ["lane 02", "lane 02"]
    assert plot.pinned == ["lane 02"]
    assert plot.widget.pinned == ["lane 02"]
    plot.widget.pinned = []
    assert plot.pinned == []


def test_pinned_lanes_come_first_in_their_order() -> None:
    plot = Timeline().events(table(NAMES[:4]), time="t", lane="lane")
    plot.pinned = ["lane 03", "lane 01"]
    svg = plot.to_svg(width=500, height=300)
    assert names_top_down(svg) == ["lane 03", "lane 01", "lane 00", "lane 02"]
    assert svg.count('<circle cx="4"') == 2  # their pins


def test_scrolled_the_pinned_stay_and_the_rows_under_them_are_left_out() -> None:
    plot = Timeline(height=300).events(table(NAMES), time="t", lane="lane")
    plot.pinned = ["lane 30"]
    plot.view = View(lanes=["lane 30", "lane 20", "lane 21"])  # pinned, then the top lane
    shown = names_top_down(plot.to_svg(width=500))
    assert shown[:3] == ["lane 30", "lane 20", "lane 21"]
    assert "lane 05" not in shown


def test_a_page_and_the_code_carry_them() -> None:
    plot = Timeline().events(table(NAMES[:3]), time="t", lane="lane")
    plot.pinned = ["lane 01"]
    assert json.loads(page.data(plot))["pinned"] == ["lane 01"]
    assert 'plot.pinned = ["lane 01"]' in plot.code()
