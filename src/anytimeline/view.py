"""What a plot shows (its time range and the lanes in sight), and where the pointer clicked
or rests."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any, Literal


@dataclass(frozen=True)
class View:
    """What a plot shows: [`plot.view`][anytimeline.Timeline.view], read or set.

    Args:
        start: The first time shown, of the data's kind (a datetime, ISO text, a duration or a
            number). ``None``: from the first time of the data.
        end: The last time shown. ``None``: to the last time of the data.
        lanes: The names of the lanes in sight, top to bottom. Set, the plot scrolls so the
            first of them is at the top, unfolding what it is in. ``None``: from the top.

    Read from a plot that is shown, ``start`` and ``end`` are the range in sight and
    ``lanes`` the lanes in sight; before that, what was set. Lane names repeat across
    groups (``group=``); a name stands for its first lane.
    """

    start: Any = None
    end: Any = None
    lanes: Sequence[str] | None = None
    """A tuple, once made (a list or one name is turned into one)."""

    def __post_init__(self) -> None:
        if self.lanes is not None:
            if isinstance(self.lanes, str):
                object.__setattr__(self, "lanes", (self.lanes,))
            else:
                object.__setattr__(self, "lanes", tuple(str(n) for n in self.lanes))


@dataclass(frozen=True)
class PointerEvent:
    """A click in a plot, or the mark under the pointer: what
    [`on_click`][anytimeline.Timeline.on_click] and
    [`on_hover`][anytimeline.Timeline.on_hover] callbacks are given.

    Attributes:
        kind: ``"click"`` or ``"hover"``.
        layer: The name of the layer of the mark, or ``None``: no mark there (a click on
            empty space, or the pointer has left the mark it was on).
        row: The mark's row in its layer's table (as in
            [`selection`][anytimeline.Timeline.selection]), or ``None``: no mark, or a bin of
            many events or of merged bars (zoom in to reach one).
        data: The mark's row: column name → value, or ``None`` with no row.
        time: The time under the pointer, of the data's kind (a datetime64, a timedelta64
            or a number), or ``None`` on the Order scale.
        lane: The name of the lane under the pointer, or ``None``.
        keys: The keys held during a click: ``"shift"``, ``"alt"``, ``"ctrl"``, ``"meta"``.
    """

    kind: Literal["click", "hover"]
    layer: str | None = None
    row: int | None = None
    data: dict[str, Any] | None = None
    time: Any = None
    lane: str | None = None
    keys: tuple[str, ...] = ()
