# 0026: A default palette with light and dark steps

- Status: **implemented**, 28 November 2026 (branch `default-palette`). R1 of the report
  "What would make anytimeline the best timeline library" (15 November 2026), with the part
  of R7 about the selection color. Approved by the user on 28 November 2026.
- Changes: `styling.py` (`PALETTE`, `PALETTE_DARK`, `DARK_STEPS`, `PALETTES`, `OTHER_COLOR`,
  `named_palette`, `_assign`, `dark_steps`), `types.py` (`PaletteName`), `plot.py` and
  `presets.py` (`palette=` takes a name), the layers (`steps` in a layer's color spec),
  `image.py` (`Theme.dark`, `_stepped`, the legend's swatches), `traces.py`
  (`CHANGE_COLORS`); in the browser `scene.ts` (`Tint`, `toStep`, `stepped`), `view.ts`
  (`Theme.dark`, `refreshTheme`, `rebuildLegend`, the summary's swatches), `bars.ts`,
  `values.ts`, `levels.ts`, `legend.ts`, `summary.ts`, `widget.css`; tests in
  `test_palette.py` (with `colorcheck.py`), `core.test.ts` and `theme.spec.ts`.

## Decision

- **Eight hues in a fixed order**: blue `#2a78d6`, orange `#eb6834`, aqua `#1baf7a`, yellow
  `#eda100`, magenta `#e87ba4`, green `#008300`, violet `#6250d6`, red `#e34948`, each with
  a dark step (`#3987e5`, `#d95926`, `#199e70`, `#c98500`, `#d55181`, `#0ca30c`, `#9085e9`,
  `#e66767`). Measured (OKLab ΔE × 100, Machado 2009 simulation at full severity): neighbors
  are at least 9.1 apart for protanopes and deuteranopes on light, 8.4 on dark, and at least
  19 with normal vision. The light steps of aqua, yellow and magenta are under 3:1 on white,
  so symbols, labels and tooltips stay a second cue; every dark step is above 3:1.
- **Not every pair is far apart.** On an event chart any two colors can meet, and no eight
  colors separate every pair for every reader (orange and green are 3.2 apart for a
  protanope). Accepted: the order keeps neighbors apart, and the docs suggest `symbol=` on
  the same column.
- **Python stays light, the browser steps.** Colors are decided in Python as RGBA bytes, but
  light or dark is the host's (JupyterLab, VS Code, marimo, the system) and can change while
  the plot is open. So Python sends each layer's pairs `[light, dark]` (`color.steps`), and
  the browser swaps those bytes in place when the theme turns dark, and back. It does this
  where it already filled the accent for one-color layers: marks, bars, value lines, bins,
  windows, the legend and the summary's swatches. `to_svg(theme="dark")` does the same.
  Rejected: sending two buffers (twice the bytes); one step for both backgrounds (yellow and
  magenta are then too light on dark).
- **The swap back is exact.** A pair is left out when its dark step is also a color of its
  own in the layer (a dict palette that names it), so swapping back never changes a color
  the user chose. A color the user gives that is a light step of the palette also gets its
  dark step.
- **Colors never repeat.** Past eight categories, the seven most frequent keep their colors,
  in their order, and the rest are gray `#6b737c` (apart from the `#a8adb3` of missing
  values). The legend still lists each. The same applies to the categories a dict palette
  leaves to the default. A palette given by name or as a list is used as given, and repeats.
- **Named palettes**: `"anytimeline"`, `"tab10"` (the look before), `"okabe-ito"` (without its
  black, which disappears on dark) and `"petroff10"` (matplotlib 3.10's). Typed as
  `PaletteName`, so `set_defaults` refuses a misspelled name.
- **Accent `#2775d4` (dark `#3987e5`)**: the palette's blue, a shade deeper on light (ΔE 0.9)
  so that measure and note text in it reaches 4.5:1 (the blue itself is 4.42:1). Making the
  palette's blue that deep was rejected: it moves blue toward violet.
- **The selection's rings in the text color** (`#1b2430`, dark `#e5e9ed`) instead of orange:
  the old `#e8590c` is 3.2 from the new orange, so a selected orange mark would show no ring.
  The text color is at least 25 from every palette color in both themes.
- **Trace comparison**: added green, removed red, slower yellow, faster blue (same: gray).
  Of the palette's hues these four are furthest apart together (7.2 for colorblind readers,
  17.2 normal); green, red, orange and blue would be 3.2 and 7.1.
- **Checked in CI**: `test_palette.py` measures the band, chroma, neighbors' distances,
  contrast, the accent and selection colors, and that `widget.css` and `image.THEMES` agree.

## Not done (later)

- A symbol per category by default past four categories (the report: "worth trying").
- A fixed status palette for states (up, degraded, down) with a pattern for the worst one.
- Span events in trace plots are a fixed `#222222`, nearly invisible on dark.
