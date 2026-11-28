"""Tooltips: a template of the columns (``tooltip="{request} · {bytes:,} B"``), numbers
grouped and set right, durations as measures write them, in a notebook and in a page."""

from __future__ import annotations

import json
from typing import Any

import numpy as np
import pytest

from anytimeline import Timeline, page, tooltips

T0 = np.datetime64("2026-10-12T08:00", "ns")


def table() -> dict[str, Any]:
    return {
        "t": T0 + (np.arange(4) * 60e9).astype("timedelta64[ns]"),
        "lane": ["a", "b", "a", "b"],
        "request": ["r1", "r2", "r3", "r4"],
        "bytes": np.array([12, 1234567, 0, 99], dtype=np.int64),
        "took": np.array([1_250_000_000, 3_000, 0, 60_000_000_000], dtype="timedelta64[ns]"),
        "ratio": np.array([0.5, np.nan, 1 / 3, 2.0]),
        "user": ["ann", None, "bo", "cy"],
    }


def tip(plot: Timeline, row: int) -> list[list[str]]:
    rec = plot._layers["events"]
    index = int(np.flatnonzero(rec.rows[rec.perm] == row)[0])
    return plot._tooltip("events", index)


def test_cells_numbers_grouped_and_set_right_durations_as_measures() -> None:
    assert tooltips.cell(np.int64(1234567)) == ("1 234 567", True)
    assert tooltips.cell(1 / 3) == ("0.333333", True)
    assert tooltips.cell(float("nan")) == ("–", False)
    assert tooltips.cell(np.timedelta64(1_250_000_000, "ns")) == ("1.25 s", True)
    assert tooltips.cell(np.timedelta64("NaT", "ns")) == ("–", False)
    assert tooltips.cell(True) == ("True", False)
    assert tooltips.cell(None) == ("–", False)
    assert tooltips.cell("x") == ("x", False)
    assert tooltips.cell(np.datetime64("2026-10-12T08:00:01.5")) == (
        "2026-10-12 08:00:01.500",
        False,
    )


def test_columns_as_rows() -> None:
    plot = Timeline().events(
        table(), time="t", lane="lane", tooltip=["request", "bytes", "took", "ratio"]
    )
    assert tip(plot, 1) == [
        ["request", "r2"],
        ["bytes", "1 234 567", "atl-tip-num"],
        ["took", "3 µs", "atl-tip-num"],
        ["ratio", "–"],
    ]


def test_a_template_filled_in() -> None:
    plot = Timeline().events(
        table(), time="t", lane="lane", tooltip="{request} · {bytes:,} B\n{user} took {took}"
    )
    assert plot._layers["events"].tooltip_template is not None
    assert list(plot._layers["events"].tooltip) == ["request", "bytes", "user", "took"]
    assert tip(plot, 1) == [["", "r2 · 1,234,567 B\n– took 3 µs"]]
    # a format a value does not take: as a tooltip writes it
    plot = Timeline().events(table(), time="t", lane="lane", tooltip="{user:>5} {t:%H:%M}")
    assert tip(plot, 0) == [["", "  ann 08:00"]]
    assert tip(plot, 1) == [["", "– 08:01"]]


def test_a_template_in_the_other_layers() -> None:
    t = table()
    bars = Timeline().intervals(
        {"start": t["t"], "end": t["t"] + t["took"], "lane": t["lane"], "request": t["request"]},
        lane="lane",
        tooltip="request {request}",
    )
    assert bars._tooltip("intervals", 0)[0][0] == ""
    assert bars._tooltip("intervals", 0)[0][1].startswith("request r")
    spans = Timeline().spans(
        {
            "start": t["t"],
            "end": t["t"] + t["took"],
            "name": t["request"],
            "id": [1, 2, 3, 4],
            "parent_id": [None, 1, 1, 2],
        },
        lane="name",
        id="id",
        layout="flame",
        tooltip="span {name}",
    )
    assert spans._tooltip("spans", 0)[0][1].startswith("span r")


def test_a_bad_template_says_so() -> None:
    with pytest.raises(ValueError, match="not a template"):
        Timeline().events(table(), time="t", lane="lane", tooltip="{request")
    with pytest.raises(Exception, match="nope"):
        Timeline().events(table(), time="t", lane="lane", tooltip="{nope}")


def test_pages_carry_the_numbers_and_the_template() -> None:
    plot = Timeline().events(table(), time="t", lane="lane", tooltip=["request", "bytes", "ratio"])
    tips = json.loads(page.data(plot))["tooltips"]["events"]
    assert tips["columns"] == ["request", "bytes", "ratio"]
    assert tips["numbers"] == [False, True, True]
    plot = Timeline().events(table(), time="t", lane="lane", tooltip="{request}: {bytes} B")
    tips = json.loads(page.data(plot))["tooltips"]["events"]
    assert tips["columns"] == [""]
    assert sorted(tips["values"][0]) == ["r1: 12 B", "r2: 1 234 567 B", "r3: 0 B", "r4: 99 B"]
