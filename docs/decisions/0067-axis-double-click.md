# 0067: A double-click on the time axis

- Status: **accepted**, 29 November 2026. R14 of the experience report (stage 3), part 3
  of [0065](0065-zoom-limits.md)'s four: "double-click between two ticks zooms to that
  tick interval (KronoGraph)".

## Decision

- **A double-click on the axis band shows the interval between the two minor ticks around
  the pointer**, from the tick at or before it to the next one: "08:10" to "08:20", or a
  day between two midnights. The new view has new ticks, so double-clicks go down one
  step at a time (hours, ten minutes, minutes, ...), as KronoGraph's do. Back steps out,
  and the view glides and keeps to `zoom_min` and `zoom_max`.
- **Anywhere in the band, both rows**: the context row (the date) zooms to the minor ticks
  too. The date in it is for part 4, a typed range, and a double-click there should not
  mean something else. Past the first or last tick in view, the interval is one step of
  the ticks beyond.
- **The minor ticks, not a fixed factor**: the result is a round interval that reads as
  one ("08:10–08:20"), which a ×2 zoom about the pointer never is.
- **The Order scale too**: its ticks are places in the order, so a double-click shows the
  events between two of them.
- **A single click on the axis still does nothing**, and a drag on it still zooms to (or
  with Select, selects) the dragged range. A double-click is two clicks that do not move,
  less than 300 ms and 6 px apart (as a double-click on a lane's name).
- Browser only: Python has no gesture for it (`plot.view` sets any range).
