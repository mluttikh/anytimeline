# 0052: Palettes and bars in a theme

- Status: **implemented**, 29 November 2026 (branch `theme-palettes`). R16 of the
  experience report (stage 3), part 2: "plus font family, corner radius, bar height, lane
  padding and the categorical, sequential and status palettes ... Precedence as in Altair:
  an argument on a layer beats the theme, the theme beats the defaults." Part 1 is 0051.
- Changes: `themes.py` (`palette`, `colormap`, `bar_height`, `radius`), `plot.py`
  (`_palette`, `_colormap`, layers colored again on a new palette), `image.py` (rounded
  bars, the height cap), `theme.ts` (`sizeOf`), `view.ts`, `common.ts`, `drawing.ts`,
  `rendering.ts`, the three renderers. Tests: `tests/test_themes.py`,
  `interaction.spec.ts`.

## Decision

- **A theme's palettes are the fallback of a layer's.** Python colors the marks, so the
  theme's `palette` and `colormap` take effect where a layer's method passes its own:
  `palette=None` takes the theme's. A layer's own argument wins, and so does one from
  `set_defaults(events={"palette": ...})`: the session's layer defaults are layer
  arguments, said for that kind of layer, while the theme speaks for the plot. The report's
  "the theme beats the defaults" holds for the built-in defaults.
- **Named palettes and lists only, not dicts.** A dict names values of one column; that is
  a layer's. A list is kept as a tuple, so a theme stays frozen and comparable.
- **`"anytimeline"` is the default palette itself**, with its dark steps and its gray of
  "other", not a plain list of its colors.
- **A new palette colors the layers again**: each layer is made again from its last call
  (`plot.update(name)`) when the theme's palette or colormap changes, and only then. If one
  fails, the theme and the layers go back to what they were.
- **Bars: `radius` and `bar_height`.** The GPU backends rounded bars by 2.5 px already;
  Canvas2D and pictures drew them square. Now all four round by the theme's radius
  (default 2.5, at most half a bar's height), and the part still to do of a bar with
  progress keeps the rounded end (a clip in Canvas2D, a path in SVG: pictures for slides
  use no clip paths). `bar_height` replaces the cap of 2.2 × the text size; a layer's
  `height=` still says how much of the lane a bar fills.
- **Sizes go to the browser in `_theme`** with the colors (`radius`, `bar_height`), as
  part of the frame: one theme for all bars.

## Not in this change

- **Lane padding**: a layer's `height=` is the share of the lane a bar fills, the rest is
  the padding; a second knob on the theme would say the same thing twice.
- **The status palette** (up, degraded, down; done, active, late) with a pattern for the
  worst state: it needs the status vocabulary of R18, and goes there.
- **A palette for the built-in themes**: `"high-contrast"` keeps anytimeline's palette.
  A palette whose every color stands 3:1 on white and on black, and apart for colorblind
  readers, needs its own measurements.
