# 0056: The lanes as a part

- Status: **implemented**, 29 November 2026 (branch `lanes`). R17 of the experience report
  (stage 3), part 4: "`Timeline(lanes=atl.Lanes(height=28, heights={"db": 2}, width=140,
  wrap=True, label="{service}\n{region}"))`". This part: `height`, `width`, `wrap`.
- Changes: `parts.py` (`Lanes`), `plot.py` (`lanes`, `_lanes_changed`), `types.ts`
  (`LanesLayout`), `view.ts` (lane height, auto height, gutter), `drawing.ts` (`laneLines`,
  wrapped names), `image.py` (the same). Tests: `tests/test_lanes_part.py`,
  `interaction.spec.ts`.

## Decision

- **A part, as `Axis` is**, frozen with `replace`; `lanes=None` is the default. In the spec
  as `lanes.layout`; a new `Lanes` on a showing plot replaces only that entry.
- **`height` is the lanes' height whatever the room.** Without `Timeline(height=)` the
  plot fits its lanes, up to 560 px of them as before (more scroll); with it, the lanes
  keep their height and either scroll or leave room below. At least 6 px: below the
  smallest lane that has room for a name, a plot of many lanes can still be dense, with
  `lane_names=False`. A tree's compact lanes give way to it. A picture shows every lane.
- **`width` is the names' column**, whatever the names; linked plots still take the
  widest of their group, so their axes line up.
- **`wrap`** breaks names at spaces with the stems' `wrapText` (the twins already agree
  on it), on as many lines as the lane has room for (1.25 × the text size each), the
  last ending in "…". Without room for two lines a name stays on one. A tree's headers
  (bold) and a folded lane's "+N" stay on one line.
- **The existing settings stay** (`lane_order`, `sort`, `lane_names`): they are about
  which lanes and in what order, and are used as plain values; `Lanes` is about how they
  look.

## Not in this change

- **`heights=`** (lanes of their own heights, by name or weight): every part of the plot
  that finds a lane from a y (drawing, the renderers' shaders, picking, folding, measures,
  find, scrolling) assumes one height; a lane-offset table is its own change, next.
- **`label=`** (a template of the lanes' columns, as `"{service}\n{region}"`): next too.
