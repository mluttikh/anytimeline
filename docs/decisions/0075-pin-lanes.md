# 0075: Pin lanes to the top

- Status: **accepted**, 30 November 2026. R11 part 2 (plan: [0074](0074-pin-and-hide-lanes.md)).

## Decision

- **Pinned rows are the first rows**, in the order pinned (`plot.pinned`'s order; lanes of
  one name in theirs), then the others as before. A lane pinned in a folded group shows:
  it was pinned to be seen. A hidden lane (or one under a hidden lane) is not pinned: hiding
  wins.
- **They stay at the top** while the others scroll under them (Perfetto's pinned tracks).
  The rows are laid out as before (`rowPlace`, the content that scrolls); where rows are
  seen (`rowTop`, `rowMid`, `rowAt`, which everything that draws and picks asks) adds the
  scroll to a pinned row's top, so it stays put. A row any of which is under the pinned
  ones is not seen: its top is far above the plot (`rowCovered`). The renderers need
  nothing new: they place rows from the row table, which follows the scroll while lanes
  are pinned.
- **Not partly**: a row half under the pinned rows is not drawn at all, rather than cut,
  since one draw call draws every row's marks and the pinned rows have no clip of their
  own. Under the pinned rows there may be a gap of up to a row.
- **The rows seen** (`rowsIn(r0, r1)`): the pinned rows, then those not under them. The
  marks in view are counted, culled and dodged over these, so rows out of sight neither cost
  a frame nor use up the label budget.
- **Scrolling to a lane** (finding it, `View.lanes`, a zoom to a lane) puts it right under
  the pinned rows (`scrollToRow`); a pinned lane is always in sight. `View.lanes` lists the
  pinned lanes first; the lane at the top is the first of the others.
- **A box** across pinned and scrolled rows selects in the rows seen (`shown`, as with
  folded lanes).
- **Pins**: a push pin left of each pinned lane's name, its name with 6 px less room
  (`PIN_ROOM`, twinned); a click on it unpins the lane. A line under the pinned rows, with a
  shadow once rows scroll under them. "Pin to the top" and "Unpin" lead the lane's menu.
  No pin on hover to pin a lane: the name's column has the fold triangles and long names,
  and the menu is one right-click away.
- **Python**: `plot.pinned` is a setting the plot sets, by name, in order. Pictures put the
  pinned lanes first; scrolled (`View.lanes`), they leave out the rows under them, so the
  picture is the plot as seen, and the scroll bar shows the scroll. Saved pages carry it,
  `code()` writes it.
