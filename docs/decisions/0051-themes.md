# 0051: Themes from Python

- Status: **implemented**, 29 November 2026 (branch `themes`). R16 of the experience report
  (stage 3), part 1: "Colors, font, grid and bands from Python, as one theme for the widget,
  saved pages and pictures; a few named themes." Part 2 adds palettes and sizes.
- Changes: `themes.py` (new: `Theme`, the built-in themes), `plot.py` (`theme`, `_theme`,
  `save_image`/`to_svg`), `image.py` (`picture_theme`, `resolve`), `widget.py`, `page.py`,
  `theme.ts` (new: `applyTheme`), `view.ts` (`setTheme`, the font), `drawing.ts`,
  `common.ts`, `widget.ts`, `standalone.ts`, `widget.css`. Tests: `tests/test_themes.py`,
  `tests/test_contrast.py`, `interaction.spec.ts`.

## Decision

- **A frozen `Theme` value**, kept as the setting's value even when a name is given, so
  `plot.theme.replace(grid=False)` always works. It starts from a built-in theme (`base`)
  and changes fields of it; None keeps the base's. A setting rather than a set of plot
  arguments, so defaults, `update` and pages take it as they take every other.
- **Two sets of colors, one scheme.** Each theme has a light and a dark set; `scheme`
  chooses: `"auto"` takes the set of the host's look, as the plot did before, so the
  default theme changes nothing. Colors a reader gives apply to both sets: one name for one
  color reads better than `light_background=` and `dark_background=`, and a reader who
  wants different colors per look keeps one scheme.
- **The browser gets both sets** (`_theme`: scheme, light, dark, font) and sets the active
  one as inline CSS variables on the plot. For `"auto"` it first takes the inline values
  off and reads the stylesheet's background, so the host's look (its own attributes,
  `prefers-color-scheme`) decides as before; the watchers that redraw on a host change
  apply the theme again. Inline values are not `!important`, so Windows' forced colors
  still win: the reader chose them.
- **`themes.py` is the one table.** The default sets are widget.css's (a test holds them
  equal), and pictures build their colors from the same theme, so a picture and the screen
  agree. Pictures draw an `"auto"` theme light, as before; `theme="dark"` draws the plot's
  theme dark, and a name or a `Theme` draws in that one. The Export menu sends the screen's
  scheme.
- **Built-in themes keep the contrast floors** in both sets (text 4.5:1, marks 3:1 against
  the background and the bands); `"high-contrast"` text 15:1, its lines 3:1. "No grid" and
  "no bands" are the background's color, so nothing in the drawing code changes.
- **The font** goes before the system's stack (`"Inter", system-ui, ...`), in the canvas,
  the HTML parts and pictures. A changed font lays the plot out again, since text widths
  change. Names are checked to letters, digits, spaces, quotes, commas, dots and dashes,
  since they go into CSS and SVG.

## Not in this change

- Palettes (categorical, sequential, status) and sizes (bar height, lane padding, corner
  radius): part 2.
- Loading a web font: the reader's page or notebook does that; the theme names it.
- A theme picker in the plot's menu: the notebook's look and Windows' high contrast cover
  the reader's side.
