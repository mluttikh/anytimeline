# 0062: Icons for events

- Status: **accepted**, 29 November 2026. R18 of the experience report (stage 3), part 3
  of [0059](0059-bar-text.md)'s list: "`icon=` for events: a small set of named glyphs
  (flag, warning, deploy, person) beyond the geometric symbols".

## Decision

- **Icons are symbols**: `symbol="flag"`, `"warning"`, `"deploy"`, `"person"`, and
  `symbols={"deploy": "deploy", ...}`; no `icon=` argument. R18 is one vocabulary
  across layers: an icon is the shape of a mark, which `symbol=` already sets, with its
  legend, tooltips, hiding and pictures. A second argument for the same encoding would
  ask which wins when both are given.
- **Four icons**, as the report names them. "deploy" is an arrow up (a rocket does not
  read at 14 px). Each is about the area of the circle of its size, and none reaches past
  1.3 times its radius (the mark's quad is now that big, plus the edge).
- **A column never gets an icon by itself**: its categories take the geometric symbols in
  order (`styling.SYMBOL_CYCLE`), as before. An icon says what a value is; an icon picked
  by the order of the categories would say something false.
- **Filled, never open**: they take the indices after the open symbols (13 to 16), so the
  rule "8 and up is open" became "8 to 12".
- **One shape, three renderers**: signed distance functions in the shaders (a triangle,
  boxes, a rounded box and a circle), polygons and arcs in Canvas2D and pictures. The
  outlines are data (`ICON_POLYGONS`, `ICON_PARTS`, `PERSON`), twinned between
  `symbols.ts` and `image.py`; the person's numbers in the shaders come from `PERSON`. A
  browser test compares each GPU renderer's icons with Canvas2D's, pixel by pixel (at
  least 85% of their ink in common). The warning's "!" is a hole wound the other way, so
  it needs no fill rule (pictures for slides keep to the attributes slides import).
- **The legend**: events colored and shaped by one column show each color with its
  symbol, in one block (as bars and patterns since [0060](0060-bar-patterns.md)).

## Found on the way

- Event layers had the bars' stale-buffer problem fixed in 0060: a layer built again
  over the same data (other symbols or sizes) kept its buffers' keys and versions, and
  WebGL2 and WebGPU kept drawing the old ones. Every layer's buffers (bars, events, a
  level's bins) now start at versions past any handed out before (`freshVersion`).
- The legend's path recorder drew any arc as a whole circle in place of the path; it now
  records arcs.

## Next

- `image=` for story boxes, then `plot.code()`.
