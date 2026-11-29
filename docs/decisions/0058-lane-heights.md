# 0058: Lanes of their own heights

- Status: **in progress**, 29 November 2026. R17 of the experience report (stage 3), the
  last part of [0056](0056-lanes.md): `Lanes(heights={"db": 2})`, "lane heights by name
  or weight; today lanes share the height equally, and a values lane often deserves more
  than an events lane".
- Stage 1 (branch `row-geometry`): the row geometry, no change in what is drawn.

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
   by them (and with `Lanes(height=)`, multiples of it); docs and tests.
