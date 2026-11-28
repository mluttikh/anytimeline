"""The card a click leaves: every column of the mark's row and its link (``href=``), the
``card`` setting, and what a page carries for it. The browser shows it (interaction.spec.ts)."""

from __future__ import annotations

import json
from typing import Any

import numpy as np
import polars as pl
import pytest

from anytimeline import Timeline, page

T0 = np.datetime64("2026-10-12T08:00:00.123456789", "ns")


def table() -> dict[str, Any]:
    return {
        "t": T0 + (np.arange(3) * 1e9).astype("timedelta64[ns]"),
        "lane": ["a", "b", "a"],
        "trace": ["ab12", "cd34", "ef56"],
        "bytes": np.array([1234567, 0, 42], dtype=np.int64),
    }


def index_of(plot: Timeline, layer: str, row: int) -> int:
    rec = plot._layers[layer]
    return int(np.flatnonzero(rec.rows[rec.perm] == row)[0])


def test_every_column_of_the_row_and_its_link() -> None:
    plot = Timeline().events(
        table(), time="t", lane="lane", href="https://tracing.example/trace/{trace}"
    )
    card = plot._card("events", index_of(plot, "events", 1))
    assert card["rows"] == [
        ["t", "2026-10-12 08:00:01.123456789"],
        ["lane", "b"],
        ["trace", "cd34"],
        ["bytes", "0", "atl-tip-num"],
    ]
    assert card["href"] == "https://tracing.example/trace/cd34"


def test_a_polars_row_keeps_its_nanoseconds_and_a_column_is_a_link() -> None:
    df = pl.DataFrame(table()).with_columns(url=pl.lit("https://x.example/") + pl.col("trace"))
    plot = Timeline().events(df, time="t", lane="lane", href="url")
    card = plot._card("events", index_of(plot, "events", 2))
    assert ["t", "2026-10-12 08:00:02.123456789"] in card["rows"]
    assert card["href"] == "https://x.example/ef56"


def test_no_link_without_href_and_bars_and_states_have_one() -> None:
    plot = Timeline().events(table(), time="t", lane="lane")
    assert plot._card("events", 0)["href"] is None
    t = table()
    bars = Timeline().intervals(
        {
            "start": t["t"],
            "end": t["t"] + np.timedelta64(5, "s"),
            "lane": t["lane"],
            "id": t["trace"],
        },
        lane="lane",
        href="https://x.example/{id}",
    )
    assert bars._card("intervals", 0)["href"].startswith("https://x.example/")
    states = Timeline().states(
        {"time": t["t"], "state": ["up", "down", "up"], "lane": t["lane"], "id": t["trace"]},
        lane="lane",
        href="https://x.example/{id}",
    )
    assert states._card("states", 0)["href"].startswith("https://x.example/")


def test_a_link_that_names_no_column_says_so() -> None:
    with pytest.raises(Exception, match="nope"):
        Timeline().events(table(), time="t", lane="lane", href="https://x.example/{nope}")
    with pytest.raises(TypeError, match="href"):
        Timeline().events(table(), time="t", lane="lane", href=3)  # ty: ignore[invalid-argument-type]


def test_the_setting_is_synced_and_in_a_page_with_the_links() -> None:
    plot = Timeline(card=False).events(table(), time="t", lane="lane", href="https://x/{trace}")
    assert plot.card is False
    assert plot.widget.card is False
    plot.widget.card = True  # as the browser would
    assert plot.card is True
    data = json.loads(page.data(plot))
    assert data["card"] is True
    links = data["tooltips"]["events"]["href"]
    assert sorted(links) == ["https://x/ab12", "https://x/cd34", "https://x/ef56"]


def test_the_widget_answers_a_card(monkeypatch: pytest.MonkeyPatch) -> None:
    plot = Timeline().events(table(), time="t", lane="lane", href="https://x/{trace}")
    sent: list[dict[str, Any]] = []
    monkeypatch.setattr(plot.widget, "send", lambda content, buffers=None: sent.append(content))
    plot.widget._on_msg(
        plot.widget, {"type": "card", "request": 3, "layer": "events", "index": 0}, []
    )
    assert sent[0]["request"] == 3
    assert sent[0]["href"].startswith("https://x/")
    assert [r[0] for r in sent[0]["rows"]] == ["t", "lane", "trace", "bytes"]
    plot.widget._on_msg(
        plot.widget, {"type": "card", "request": 4, "layer": "nope", "index": 0}, []
    )
    assert "error" in sent[1]
