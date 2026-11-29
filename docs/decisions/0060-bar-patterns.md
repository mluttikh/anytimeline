# 0060: Patterns for bars

- Status: **accepted**, 29 November 2026. R18 of the experience report (stage 3), part 2
  of [0059](0059-bar-text.md)'s list: "`pattern=` for bars, hatched or dotted, for print
  and as a second cue beside color".

## Decision

- **`pattern=` and `patterns=`**, on `intervals()`, `spans()`, `states()` and `gantt()`,
  as events have `symbol=` and `symbols=`: a category column, or one pattern for all; a
  column's categories get the patterns in order, or `patterns=` (a list, or a dict whose
  missing values are solid). The names: `"solid"`, `"hatch"`, `"dots"`, `"crosshatch"`
  (`anytimeline.PATTERNS`, the type `Pattern`).
- **Four patterns.** Enough to tell a few states apart without color; more (vertical,
  horizontal, sparse and dense) read as noise on 16 px bars.
- **The ink is the background's color** at 0.6 over the bar's, so a pattern reads on any
  color, light or dark, in every theme, and on the lighter part past a bar's progress.
- **One lattice for the whole canvas** (lines 6 px apart at 45°, dots on a 6 px grid), not
  one per bar: neighbors' patterns line up, and a bar's pattern does not shimmer as its
  ends move. As in matplotlib's hatches, it stays put while bars pan under it.
- **Drawn per pixel in WebGL2 and WebGPU** (`PATTERN_GLSL`, `PATTERN_WGSL`), from a byte
  of each bar's flags; **as lines and dots in Canvas2D and pictures** (`patternMarks`,
  `pattern_marks`, twins). Canvas2D clips them to the bar. Pictures use no clip paths
  (slides import them badly): their lines stop at the bar's box inset by the corner's
  curve, and a milestone's pattern fills the square inside its diamond.
- **The legend**: patterned by the column the bars are colored by, each color's entry
  shows its pattern; by another column, a block of the patterns in the layer's color. The
  same in the plot, PNG snapshots and pictures.
- **Merged bars** (a level's) take their longest bar's pattern, as they take its color.

## Found on the way

- A bar layer built again over the same bars (a new spec with other patterns) kept its
  buffers' keys and versions, and WebGL2 and WebGPU did not upload its flags again: each
  bar layer's buffers now start at versions past any layer built before.
- PNG snapshots drew legend icons with only the muted color resolved; every theme
  variable in an icon is now resolved.

## Next

- **The status palette** (up, degraded, down; done, active, late) from
  [0052](0052-theme-palettes-and-bars.md), its worst state patterned: its own pull
  request, on top of this one.
