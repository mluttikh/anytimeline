# 0041: Point at a legend entry to bring its category forward

- Status: **implemented**, 28 November 2026 (branch `legend-hover`). R8 of the experience
  report (stage 2), its second part: "Hover an entry: its marks stay, the rest dim."
- Changes: `hiding.ts` (`Focus`, `setDim`, `dimmedAt`, `binDimmed`, `flagMarks` in place of
  `flagHidden`; `Hide.stamp`), `FLAG_DIM` in `renderer.ts`, both GPU shaders and
  `canvas2d.ts`; `view.ts` (`legendFocus`, `focusCategory`, `applyFocus`), `legend.ts`
  (pointer and keyboard focus on a row), `bars.ts` (labels, links), `values.ts`,
  `rendering.ts` (routes), `drawing.ts` (labels, story boxes). Tests: `hiding.test.ts`,
  `interaction.spec.ts`.

## Decision

- **Dimmed as unselected marks are faded**: a `FLAG_DIM` bit next to `FLAG_HIDDEN`, read by
  the same line of each shader, at the same opacity (0.2 for events, 0.22 for bars).
  Text, story boxes and links of a dimmed mark draw at 0.3, routes at about an eighth.
  Dimming and a selection look alike on purpose: both say "not these".
- **The same record as hiding.** `Hide` carries what is dimmed (per category, and the bit of
  the category in focus for bins: a bin without it is dimmed). Every change bumps
  `stamp`, which drawn layers compare to flag their marks again; only hiding bumps
  `version`, which the story's box layout keys on, so pointing at entries never lays the
  boxes out again.
- **The pointer and the keyboard**: an entry dims the rest while it is under the pointer or
  has the keyboard's focus. An entry hidden in focus dims nothing (nothing would stay
  bright). Pictures do not dim: there is no pointer.
- **Only categories that can be hidden** (the same `hideable` legends): symbols, sizes and
  continuous colors do not dim.
