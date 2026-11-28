# 0037: Contrast floors, high contrast, and the missing gray

- Status: **implemented**, 28 November 2026 (branch `contrast`). R21 of the experience
  report (stage 1).
- Changes: `widget.css` (`@media (forced-colors: active)`), `view.ts` (`readTheme` resolves
  colors to hex; `forcedMedia`), `toolbar.ts` (`FONT_SIZES.least` and `min`), `styling.py`
  (`MISSING_COLOR`, `MISSING_DARK`, `OTHER_COLOR`, `OTHER_DARK`, `DARK_STEPS`), `plot.py` (`font_size`'s docs); tests in `test_contrast.py`, `test_palette.py`,
  `interaction.spec.ts`.

## Decision

- **Floors, tested**: `test_contrast.py` reads the theme from `widget.css` (light, dark, and
  the copy for the OS's dark mode, which must equal dark) and checks it equals the SVG twin's
  (`image.THEMES`). Text and muted text are at least 4.5:1, and the selection, accent and the
  red line at least 3:1, on the background and on the lane bands. The missing and "other"
  grays are at least 3:1 too, and apart from each other.
- **The palette's light steps are left as decision 0026 set them**: aqua, yellow and magenta
  are under 3:1 on white, with symbols, labels and tooltips as their second cue. The test pins
  exactly those three, so a change to the palette shows here. Reaching 3:1 would make yellow an
  ochre and aqua and magenta darker, and close the gaps that separate the hues for color-blind
  readers; that is a palette decision to take on its own if wanted.
- **The two grays get steps**, like the palette's colors. "Missing" (no value) must stay
  the quieter gray and at least 15 apart (ΔE) from "other" (categories past the palette),
  and both must reach 3:1. With one color for both themes that cannot be done: on white 3:1
  needs a gray no lighter than about L 0.64 and on dark no darker than about L 0.52, a window
  too narrow for two grays 15 apart. So on light, missing `#a8adb3` (2.3:1) becomes `#878d94`
  (3.35:1) and other `#6b737c` becomes `#4b525a` (7.9:1), 20 apart; on dark both keep their
  colors as dark steps (`#a8adb3` 8:1, `#6b737c` 3.75:1, 19 apart). The steps are sent and
  swapped as the palette's are (`DARK_STEPS`, `dark_steps`), the missing one now included.
  Rejected for now: an open symbol or a hatch for missing values; a hatch needs pattern fills
  in three renderers, and an open symbol in a light gray is fainter still.
- **Text size**: the Display panel steps down to 11 px, not 8. `font_size=` still takes 8 and
  up (small multiples choose it), and the panel never steps such a size up when going down.
  Rejected: a warning below 12, which would fire for a deliberate choice.
- **Forced colors** (Windows high contrast): the theme's variables become system colors
  (Canvas, CanvasText, GrayText for the grid, Highlight for the selection, accent and red
  line). `readTheme` resolves each to `#rrggbb` with a probe that opts out of forcing, since
  the drawing code parses hex, and re-reads them when the mode changes. The data keep their
  colors: the canvas is not forced, and the legend's icons, its color bar and the summary's
  swatches opt out (`forced-color-adjust: none`). Patterns for states are left for later.
