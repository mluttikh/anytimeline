"""The current time (``Timeline(now=True, follow=True)``): a line at now that the browser's
clock moves, and a view that follows it. Python sends whether to draw it and to follow
(``spec.time.now``); pictures draw the line at the time they are drawn (``now_ns``)."""

from __future__ import annotations

import time
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from anytimeline.timebase import TimeBase


def now_ns() -> int:
    """The current time, ns since the epoch (UTC). Tests replace it."""
    return time.time_ns()


def spec(now: bool, follow: bool, base: TimeBase | None) -> dict[str, Any] | None:
    """``spec.time.now``: ``{"follow": ...}`` when a line at now is drawn (``follow`` draws
    it too), else None."""
    if not (now or follow) or base is None:
        return None
    if base.kind != "datetime":
        name = "follow" if follow else "now"
        raise TypeError(
            f"{name}=True needs a plot of datetimes, and this one's times are {base.kind}s: "
            "there is no current time on that axis"
        )
    return {"follow": bool(follow)}
