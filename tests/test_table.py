"""The columns Python gives the browser's table ("Show as table"): every column of some
marks' rows, as the card has them. The table itself is the browser's (table.spec.ts)."""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest

from anytimeline import Timeline
from anytimeline.plot import TABLE_ROWS

T0 = np.datetime64("2026-10-12T08:00:00", "s")


def table(n: int = 3) -> dict[str, Any]:
    return {
        "t": T0 + np.arange(n).astype("timedelta64[s]"),
        "lane": np.array(["a", "b", "a"] * (n // 3 + 1))[:n],
        "user": [f"u{i}" for i in range(n)],
        "bytes": np.arange(n, dtype=np.int64) * 1000,
    }


def row_of(plot: Timeline, layer: str, index: int) -> int:
    rec = plot._layers[layer]
    return int(rec.rows[rec.perm[index]])


def test_every_column_of_each_row_in_the_order_asked() -> None:
    plot = Timeline().events(table(), time="t", lane="lane")
    rows = plot._rows("events", [2, 0])
    assert len(rows) == 2
    for index, got in zip([2, 0], rows, strict=True):
        assert [r[0] for r in got] == ["t", "lane", "user", "bytes"]
        assert got[2][1] == f"u{row_of(plot, 'events', index)}"
    # the card's rows, the same
    assert rows[1] == plot._card("events", 0)["rows"]


def test_no_more_than_the_table_lists() -> None:
    plot = Timeline().events(table(TABLE_ROWS + 5), time="t", lane="lane")
    assert len(plot._rows("events", list(range(TABLE_ROWS + 5)))) == TABLE_ROWS


def test_the_widget_answers_rows(monkeypatch: pytest.MonkeyPatch) -> None:
    plot = Timeline().events(table(), time="t", lane="lane")
    sent: list[dict[str, Any]] = []
    monkeypatch.setattr(plot.widget, "send", lambda content, buffers=None: sent.append(content))
    plot.widget._on_msg(
        plot.widget, {"type": "rows", "request": 5, "layer": "events", "indices": [0, 1]}, []
    )
    assert sent[0]["request"] == 5
    assert len(sent[0]["rows"]) == 2
    plot.widget._on_msg(
        plot.widget, {"type": "rows", "request": 6, "layer": "nope", "indices": [0]}, []
    )
    assert "error" in sent[1]
