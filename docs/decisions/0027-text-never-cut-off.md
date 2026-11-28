# 0027: Text that is never cut off

- Status: **implemented**, 28 November 2026 (branch `bar-text`). R3 of the report "What would
  make anytimeline the best timeline library" (15 November 2026), stage 1.
- Changes: `bars.ts` (`besideMilestone`, `inkFor`, `progressTint`, `MIN_CUT`, `fit`,
  `BarLayer.inkOn`), `drawing.ts` (`drawAxis`: context labels), `image.py` (`beside_milestone`,
  `ink_for`, `MIN_CUT`, `_fit`, `_ink_on`, the context row); `scripts/make_scenes.py` writes
  every scene's notes; tests in `core.test.ts`, `twins.test.ts` (`inks`), `test_image.py`,
  `test_twins.py`.

## Decision

- **A milestone's name flips.** Right of the diamond when it fits before the plot's right
  edge, else left of it; when it fits on neither side, cut on the side with more room. A
  milestone outside the plot has no name drawn (as the picture already did).
- **Context labels whole or not at all.** "Nove" at the right edge reads as a word; the
  boundary tick stays, the label goes. The pinned label at the left edge is unchanged.
- **Cut text keeps four letters** (`MIN_CUT`), else it is left out: "R…" says nothing, and the
  tooltip has the whole text. Text that fits whole is shown however short.
- **Ink by contrast with what is under the text.** Dark (`#1b2430`) or white, whichever has
  the higher lowest WCAG contrast over the colors the text covers: the bar's, and past the
  progress point the lighter tint (the bar's color mixed 45/55 with the background). Before,
  the choice was a luminance threshold on the bar's color alone, so a task not started (all
  tint) had white text on a pale bar. WCAG contrast gives dark text on mid-tone colors such
  as orange and green, where white is near 3:1.
- **Twins.** The browser's `inkFor` and Python's `ink_for` are checked on the same cases
  (`twins.json`, `inks`); the milestone placement is tested on each side, as text widths
  differ (canvas measurement against Helvetica widths).
- **Scenes carry their notes.** Notes moved to their own state (`_notes`) and only the
  measure scenes passed them, so the Gantt scene had lost its "today" line without the
  screenshot test noticing (a dashed line is under its 1% tolerance). `write()` now always
  includes them. All scene baselines are made again; most differed within the tolerance since
  the palette change (0026).

## Not done

- Reserving room at the right for the last tick label and milestone names when the layout
  is computed: the flip makes it unnecessary for now.
