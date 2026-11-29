# 0057: Lane names from other columns

- Status: **implemented**, 29 November 2026 (branch `lanes-label`). R17 of the experience
  report (stage 3), part 5 of [0056](0056-lanes.md): `Lanes(label="{service}\n{region}")`.
- Changes: `parts.py` (`Lanes.label`), `plot.py` (`_lane_label`, the column check,
  `_lanes_changed` makes the lanes again for a new label), `scene.py` (`_labeled`,
  `lanes.labels`), `drawing.ts` (`linesOf`), `view.ts` (the gutter by the widest line),
  `image.py` (`lane_lines`). Tests: `tests/test_lanes_part.py`, `tests/test_twins.py`
  (`lane_lines` cases), `interaction.spec.ts`.

## Decision

- **The first row on a lane fills the template**, in the layers' order. A lane is one
  value of `lane=`, so its other columns are usually the same on every row (a service's
  region); when they are not, the first row is the one a reader can predict. A lane with
  no row of its own (a group's header) keeps its name.
- **Python fills it** with the tooltips' `fill`: `{name}` writes a value as a tooltip
  does, `{name:format}` as Python's `format` does. A column no layer has is an error,
  naming the columns there are; a layer without it writes "–".
- **Two lists in the spec.** `names` is each name on one line (the lines joined by a
  space): tooltips, find, the lane menu, focus and `describe()` write that. `labels`, only
  when a name has more than one line, is what the names' column draws. Nothing else had
  to learn about lines.
- **Lines and wrapping together** (`linesOf` / `lane_lines`, twins): a name's own lines
  in order, each wrapped (`wrap=True`) or cut, up to the lines the lane has room for; the
  last ends in "…" when text is left over. A tree's bold headers stay on one line, in the
  browser as in pictures (the browser wrapped them before; now neither does).
- **The lanes stay the `lane=` values**: `lane_order`, `sort`, `zoom_to(lanes=...)` and
  the selection take those, not the labels.
- **A new label makes the lanes again** (the names are part of the lane plan), and rolls
  back when it fails; other `Lanes` changes still only replace `lanes.layout`.

## Not in this change

- **`heights=`**: lanes of their own heights, next.
