"""anytimeline in marimo notebooks: the selection, the last click, the mark under the
pointer and the view as marimo state.

marimo is not a dependency of anytimeline: this module imports it when used.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from anytimeline.plot import Timeline
    from anytimeline.view import PointerEvent, View


def selection(plot: Timeline) -> Callable[[], dict[str, list[int]]]:
    """The plot's selection as marimo state: a getter of
    [`selection`][anytimeline.Timeline.selection].

    A cell that calls the getter runs again when the selection changes, in the plot or from
    Python, and on nothing else. A cell that reads ``mo.ui.anywidget(plot).value`` instead
    runs again on every change in the plot: a pan, a tool, the text size.

    ```python
    get_selection = anytimeline.marimo.selection(plot)
    ```

    ```python
    get_selection()  # this cell runs again when the selection changes
    plot.selected("events")
    ```

    Calling it again (its cell run again) replaces the plot's earlier state.

    Args:
        plot: The plot.

    Returns:
        The getter: layer name → sorted table rows.
    """
    import marimo as mo

    get, set_ = mo.state(dict(plot.selection))
    for old in plot._watchers.get("selection", []):
        if getattr(old, "_marimo", False):
            plot._unwatch("selection", old)

    def changed(change: dict[str, Any]) -> None:
        set_(dict(change["new"]))

    changed._marimo = True  # ty: ignore[unresolved-attribute]
    plot._watch("selection", changed)
    return get


def clicked(plot: Timeline) -> Callable[[], PointerEvent | None]:
    """The last click in the plot as marimo state: a getter of the
    [`PointerEvent`][anytimeline.PointerEvent] that
    [`on_click`][anytimeline.Timeline.on_click] gives (None before the first click).

    A cell that calls the getter runs again on every click in the plot.

    ```python
    get_click = anytimeline.marimo.clicked(plot)
    ```

    ```python
    event = get_click()  # this cell runs again on every click
    event.data if event and event.row is not None else "Click an event"
    ```

    Calling it again (its cell run again) replaces the plot's earlier state.

    Args:
        plot: The plot.

    Returns:
        The getter.
    """
    return _state(plot, "click", None)


def hovered(plot: Timeline) -> Callable[[], PointerEvent | None]:
    """The mark under the pointer as marimo state: a getter of the
    [`PointerEvent`][anytimeline.PointerEvent] that
    [`on_hover`][anytimeline.Timeline.on_hover] gives (its ``layer`` None once the pointer
    has left the mark; None before the first). A cell that calls the getter runs again
    each time the pointer reaches another mark or leaves one, up to 20 times a second.

    Args:
        plot: The plot.

    Returns:
        The getter.
    """
    return _state(plot, "hover", None)


def view(plot: Timeline) -> Callable[[], View]:
    """What the plot shows as marimo state: a getter of
    [`view`][anytimeline.Timeline.view]. A cell that calls the getter runs again when the
    view changes (zooming, panning, scrolling), once it settles.

    ```python
    get_view = anytimeline.marimo.view(plot)
    ```

    ```python
    shown = get_view()  # this cell runs again when the view changes
    df.filter(pl.col("time").is_between(shown.start, shown.end))
    ```

    Args:
        plot: The plot.

    Returns:
        The getter.
    """
    return _state(plot, "view", plot.view)


def _state(plot: Timeline, kind: str, first: Any) -> Callable[[], Any]:
    """marimo state set by the plot's ``on_<kind>`` callbacks (one per plot and kind: an
    earlier one is unregistered)."""
    import marimo as mo

    get, set_ = mo.state(first)
    for old in list(plot._handlers[kind]):
        if getattr(old, "_marimo", False):
            plot._register(kind, old, remove=True)

    def changed(value: Any) -> None:
        set_(value)

    changed._marimo = True  # ty: ignore[unresolved-attribute]
    plot._register(kind, changed, remove=False)
    return get
