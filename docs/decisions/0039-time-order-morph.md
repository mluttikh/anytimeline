# 0039: Between Time and Order the marks move

- Status: **implemented**, 28 November 2026 (branch `morph`, on `motion`). R6 of the
  experience report (stage 1), its second part, after 0038 (the camera glides).
- Changes: `motion.ts` (`MORPH_MS`, `MORPH_MARKS`), `view.ts` (`morphFrom`, `finishMorph`,
  `screenXs`; `xsrc` and `setXScale`), `bars.ts` (`morph`, `ends`, `longest`), `plot.py`
  (`animate`'s docstring); a test in `interaction.spec.ts`; `explore.md`.

## Decision

- **What moves**: the switch changes the scale and the camera at once, as before; then each
  event and bar moves on screen from where it was to where it goes, in 450 ms with an ease in
  and out (a move of its own, not a camera's ease-out). Its x for each frame is written
  where `xsrc` and `BarLayer.ends` read it, so drawing, picking, culling, dodging and
  measures all see the mark where it is drawn. The order of the marks in a lane holds at
  every step (between two orders that agree), so culling's binary searches stay right.
- **What does not move**: the axis, layers sent as levels, values, and notes take their new
  places at once. They are the frame the marks move into.
- **When it cuts**: `animate=False`, reduced motion, a hidden page, and more than 200,000
  marks (moving them would stutter). A new switch, a glide, a wheel or a pointerdown
  finishes a move under way.
- **Not done: folding.** Lane rows are whole numbers throughout (bands, names, values,
  notes, levels, culling by row), and the lanes that appear on unfold have no row to start
  from. Moving rows smoothly would touch all of these for a small gain, since compact trees
  already keep the lanes above in place. Left for later, if readers ask.
