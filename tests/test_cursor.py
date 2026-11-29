"""The time cursor setting: synced with the widget, carried by pages, and a default. The
browser draws the cursor (interaction.spec.ts, core.test.ts)."""

from __future__ import annotations

import json

import numpy as np

import anytimeline as atl
from anytimeline import Timeline, page


def events() -> dict[str, object]:
    t0 = np.datetime64("2026-10-12T08:00", "ns")
    return {"t": t0 + (np.arange(3) * 1e9).astype("timedelta64[ns]"), "lane": ["a", "b", "a"]}


def test_on_by_default_synced_and_in_a_page() -> None:
    plot = Timeline().events(events(), time="t", lane="lane")
    assert plot.cursor is True
    assert json.loads(page.data(plot))["cursor"] is True
    plot.cursor = False
    assert plot.widget.cursor is False
    plot.widget.cursor = True  # as the browser would
    assert plot.cursor is True
    off = Timeline(cursor=False).events(events(), time="t", lane="lane")
    assert json.loads(page.data(off))["cursor"] is False


def test_a_default_for_the_session() -> None:
    with atl.defaults(plot={"cursor": False}):
        assert Timeline().cursor is False
    assert Timeline().cursor is True
