"""Lanes hidden (``plot.hidden_lanes``): the setting, what pictures, pages and ``code()``
make of it. The browser hides them by itself (lanes_hidden.spec.ts)."""

from __future__ import annotations

import json
from typing import Any

import numpy as np
import pytest

from anytimeline import Timeline, page

T0 = np.datetime64("2026-10-12T08:00:00", "s")


def table() -> dict[str, Any]:
    return {
        "t": T0 + np.arange(6).astype("timedelta64[s]"),
        "lane": ["a", "b", "c", "a", "b", "c"],
    }


def lane_names(svg: str) -> list[str]:
    return [n for n in ("a", "b", "c") if f">{n}</text>" in svg]


def test_the_setting() -> None:
    plot = Timeline().events(table(), time="t", lane="lane")
    assert plot.hidden_lanes == []
    plot.hidden_lanes = ("b", "b", 3)  # ty: ignore[invalid-assignment]
    assert plot.hidden_lanes == ["b", "3"]
    assert plot.widget.hidden_lanes == ["b", "3"]
    with pytest.raises(TypeError, match="list of lane names"):
        plot.hidden_lanes = "b"  # ty: ignore[invalid-assignment]


def test_the_browser_sets_it() -> None:
    plot = Timeline().events(table(), time="t", lane="lane")
    plot.widget.hidden_lanes = ["c"]
    assert plot.hidden_lanes == ["c"]


def test_pictures_leave_them_out() -> None:
    plot = Timeline().events(table(), time="t", lane="lane")
    assert lane_names(plot.to_svg(width=400, height=200)) == ["a", "b", "c"]
    plot.hidden_lanes = ["b", "nope"]
    assert lane_names(plot.to_svg(width=400, height=200)) == ["a", "c"]


def test_a_page_and_the_code_carry_them() -> None:
    plot = Timeline().events(table(), time="t", lane="lane")
    plot.hidden_lanes = ["a"]
    payload = json.loads(page.data(plot))
    assert payload["hidden_lanes"] == ["a"]
    assert 'plot.hidden_lanes = ["a"]' in plot.code()
