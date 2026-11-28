"""The legend's place (``legend=``) and counts (``legend_counts=``), in pictures and pages."""

from __future__ import annotations

import json
import re

import numpy as np
import pytest

from anytimeline import Timeline, page

T0 = np.datetime64("2026-10-12T08:00", "ns")


def plot_of(**kw: object) -> Timeline:
    t = T0 + (np.arange(40) * 60e9).astype("timedelta64[ns]")
    level = np.array(["info"] * 30 + ["warn"] * 8 + ["error"] * 2, dtype=object)
    plot = Timeline(title="Log", **kw)  # ty: ignore[invalid-argument-type]
    plot.events({"t": t, "lane": np.array(["a", "b"] * 20), "level": level}, time="t",
                lane="lane", color="level")  # fmt: skip
    return plot


def found(pattern: str, text: str) -> str:
    """The first group of ``pattern``'s first match in ``text``."""
    m = re.search(pattern, text)
    assert m is not None, pattern
    return m[1]


def y_info(svg: str) -> float:
    """The y of the legend entry "info"."""
    return float(found(r'<text x="[\d.]+" y="([\d.]+)"[^>]*>info<', svg))


def stage(svg: str) -> float:
    """Where the stage starts (under the title, and a legend band on top)."""
    return float(found(r'<g transform="translate\(0 ([\d.]+)\)">', svg))


def test_legend_is_checked() -> None:
    for ok in (True, False, "right", "top", "bottom"):
        assert Timeline(legend=ok).legend == ok
    with pytest.raises(ValueError, match='"right", "top" or "bottom"'):
        Timeline(legend="left")  # ty: ignore[invalid-argument-type]


def test_a_picture_places_the_legend_as_the_plot_does() -> None:
    wide = plot_of()
    svg = wide.to_svg(width=900, height=400)
    assert 'height="400"' in svg
    top = plot_of(legend="top")
    svg_top = top.to_svg(width=900, height=400)
    assert 'height="400"' in svg_top  # the band comes out of the stage, within height=
    # the legend's first entry above the stage in a band on top, under the lanes at the bottom
    assert y_info(svg_top) < stage(svg_top)  # above the stage, under the title
    bottom = plot_of(legend="bottom").to_svg(width=900, height=400)
    assert y_info(bottom) > 300
    # too narrow for a column: above the plot
    narrow = plot_of().to_svg(width=420, height=400)
    assert y_info(narrow) < stage(narrow)


def test_counts_beside_the_entries() -> None:
    svg = plot_of(legend_counts=True).to_svg(width=900)
    assert ">30<" in svg
    assert ">8<" in svg
    assert ">30<" not in plot_of().to_svg(width=900)


def test_a_page_has_the_place_and_counts() -> None:
    html = page.fragment(plot_of(legend="bottom", legend_counts=True), "note")
    data = json.loads(found(r'<script type="application/json">(.*?)</script>', html))
    assert data["legend"] == "bottom"
    assert data["legend_counts"] is True


def test_the_widget_syncs_both() -> None:
    plot = plot_of()
    plot.widget.legend = "top"  # as the l key does when shown again
    assert plot.legend == "top"
    plot.widget.legend = False
    assert plot.legend is False
    plot.legend_counts = True
    assert plot.widget.legend_counts is True
