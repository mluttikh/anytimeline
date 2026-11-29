# 0058: Lanes of their own heights

- Status: **in progress**, 29 November 2026. R17 of the experience report (stage 3), the
  last part of [0056](0056-lanes.md): `Lanes(heights={"db": 2})`, "lane heights by name
  or weight; today lanes share the height equally, and a values lane often deserves more
  than an events lane".
- Stage 1 (#68): the row geometry, no change in what is drawn.
- Stage 2 (branch `lane-heights-render`): the browser draws lanes of their own heights
  from the spec (`lanes.layout.heights`); nothing in Python sends it yet.

## Why in stages

Every lane is `laneH` high, and about 160 places count on it: drawing, picking, folding,
measures, notes, find, scrolling, pictures, and the three renderers' shaders, which place
a mark at `laneTop + (lane + 0.5) × laneH` from two uniforms. Changing them at once would
leave a diff too big to review and a bug hard to find.

1. **The row geometry.** The view answers where a row is (`rowTop`, `rowMid`, `rowH`),
   which row is at a y (`rowAt`, `rowEdge`) and how high the rows are (`rowsH`);
   pictures' `_Frame` has the same (`row_top`, ...). Everything that places a row or
   finds one goes through them. Every row is still `laneH` high, so nothing drawn
   changes, and the existing tests show it.
2. **The renderers and the sizes.** A row table (top and height per row) for the shaders
   (a texture in WebGL2, a storage buffer in WebGPU, an array in Canvas2D), and the sizes
   that follow the lane's height read their own row's: dodging, bars, values, stem
   levels, measure levels, rings.
3. **The API.** `Lanes(heights=...)`: weights by lane name, the plot's height shared out
   by them (and with `Lanes(height=)`, multiples of it); the pictures (`image.py`, with
   twin cases of rows of other heights); docs and tests.

## Stage 2: what was settled

- **The spec.** `lanes.layout.heights`: a weight per lane, in the order of the names (1 for
  a lane of the usual height). Weights, not pixels: the plot's height is shared out by
  them, and `Lanes.height` (`layout.height`) is a unit's height. No weights, or all 1:
  the view keeps no table of tops, and every row is `laneH` apart as before.
- **The unit.** `laneH` is now a unit's height; a row is its lane's weight × `laneH`. The
  smallest row still has room for its name: the unit is at least the smallest lane's
  height ÷ the smallest weight (when that is under 1). A tree's folded row has the weight
  of the lane it shows.
- **A row table, not per-mark data.** Each event and bar keeps its row number; the
  renderers read the row's top and height from one table per frame (`FrameDraw.rows`):
  a two-float texture in WebGL2 (1024 rows a line), a read-only storage buffer in WebGPU,
  the array itself in Canvas2D. Folding or a resize changes a few hundred floats, not a
  number per event; and nothing per event depends on the weights.
- **Sizes follow the row.** Bars' sub-row pitch, values' bands, the dodging of marks (the
  sub-rows each lane holds, and their spacing), stems' levels, how many measure levels a
  lane holds, the rings of found and marked events, and the hover line of a value: each
  from its own row's height. Dodging still counts one number of sub-rows for the whole
  layer, so a column of marks compares between lanes of the same height.
- **Tested** in the browser: per renderer, the bars and marks of uneven lanes have ink
  where the view says they are (a row table ignored by a renderer fails it); hover and
  `rowAt` find the mark in a tall lane and below it.
