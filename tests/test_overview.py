"""The overview strip's setting (``Timeline.overview``): checked, synced and in pages. The
browser draws the strip (interaction.spec.ts)."""

from __future__ import annotations

import json

import numpy as np
import pytest

from anytimeline import Timeline, page

T0 = np.datetime64("2026-10-12T08:00", "ns")


def plot(**kw) -> Timeline:
    t = T0 + (np.arange(5) * 60e9).astype("timedelta64[ns]")
    return Timeline(**kw).events({"t": t, "lane": list("abcab")}, time="t", lane="lane")


def test_auto_by_default_and_checked() -> None:
    p = plot()
    assert p.overview == "auto"
    p.overview = True
    assert p.overview is True
    p.overview = np.bool_(False)  # ty: ignore[invalid-assignment]
    assert p.overview is False
    assert plot(overview=True).overview is True
    for bad in ("always", 1, None):
        with pytest.raises(ValueError, match='True, False or "auto"'):
            p.overview = bad  # ty: ignore[invalid-assignment]


def test_synced_with_the_widget_and_in_a_page() -> None:
    p = plot()
    p.overview = False
    assert p.widget.overview is False
    p.widget.overview = True  # as the browser would
    assert p.overview is True
    assert json.loads(page.data(p))["overview"] is True
