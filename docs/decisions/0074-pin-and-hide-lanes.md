# 0074: Pin and hide lanes

- Status: **accepted** (part 1; part 2: [0075](0075-pin-lanes.md); part 3:
  [0076](0076-filter-lanes.md)), 30 November 2026. R11 of the experience report (stage 4):
  "A pin on the lane name keeps it at the top; a context menu hides a lane; typing in the
  find box with a prefix filters lanes by name. `plot.pinned` and `plot.hidden_lanes` as
  settings."

## Plan

Three parts, one pull request each:

1. **Hide lanes** (`plot.hidden_lanes`) and the lane's menu, which later parts add to.
2. **Pin lanes** (`plot.pinned`): pinned lanes first, kept at the top while the rest
   scroll under them.
3. **Filter lanes by name** in the find box, with a prefix.

## Part 1: hide lanes

- **The lane's menu**: a right-click on a lane, on its name or anywhere on its row (a long
  press on touch screens, where browsers send `contextmenu`); a right-click on a measure's
  time keeps opening the measure's menu. By keyboard, among the marks (decision
  [0071](0071-marks-by-keyboard.md)): Shift+F10 or the context-menu key, on a lane or a mark (its
  lane). A menu (`role=menu`), its items one Tab stop with the arrows (`roving.ts`), the
  first in focus; Esc or Tab closes it and gives the focus back.
- **Hide** takes the lane's row out, as folding does: the rows close up, and the marks,
  bins and labels of the lane are not drawn, picked, stepped to or listed in the table.
  A group's lane hides the lanes in it.
- **By name**: `hidden_lanes` is a list of lane names, as `View.lanes` and
  `Lanes(heights=)` name lanes. A name hides every lane of that name (names repeat over
  groups); this is what names say from Python, and it keeps the setting readable. Names no
  lane has are kept (layers that have them may come later) and hide nothing, as `hidden`
  keeps categories.
- **Showing them again**: the header says "2 hidden" after the counts (a button; its label
  names the lane when there is one); a click shows every lane hidden. The lane's menu
  offers the same. Finding a lane or a mark in a hidden lane (the find box) shows that
  lane: what is found is shown.
- **The plot's height** does not change when lanes are hidden, as with folding: the lanes
  left take the room.
- **The keyboard among the marks**, on a lane hidden: it moves to the lane now in that row
  (the next one), else to the plot.
- **A box selection** across where hidden lanes were does not select their marks: the box
  names the lanes shown (`shown`, as with folded lanes). A selection made before stays.
- **Python**: `hidden_lanes` is a setting the plot sets (as `hidden`); pictures leave the
  lanes out, saved pages carry it, `code()` writes it.
