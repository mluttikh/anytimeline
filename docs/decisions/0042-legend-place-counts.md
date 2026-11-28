# 0042: The legend's place, and counts beside its entries

- Status: **implemented**, 28 November 2026 (branch `legend-place`). R8 of the experience
  report (stage 2), its third part: "Position: right, top, bottom or False, moving to the
  top by itself when the plot is narrow", and "counts beside each entry, optional".
- Changes: `plot.py` (`legend` takes a place, `legend_counts`), `types.py` (`LegendPlace`),
  `widget.py`, `page.py`; `view.ts` (`legendPlace`, `placeLegend` before the heights,
  `legendBand`, `setLegendCounts`, the PNG export and `figureRequest`), `legend.ts`
  (`LegendOptions`, `legendSetting`, counts, the ramp as one piece), `widget.ts`,
  `standalone.ts`, `widget.css` (`.atl-legend-band`); `image.py` (`legend_where`,
  `_band_layout`, `_legend_entry`). Tests: `test_legend.py`, `interaction.spec.ts`.

## Decision

- **`legend=` takes the place**: `True`, `False`, `"right"`, `"top"`, `"bottom"`. The report
  proposed `legend="counts"` too; counts are their own setting, `legend_counts=`, as a
  place and counts go together (`legend="bottom", legend_counts=True`).
- **`True` puts it right of the plot when that leaves the plot 360 px (as before), else
  above it.** It used to float over the marks on a narrow plot; a band above them hides
  nothing. This changes narrow plots' look, not their API.
- **A band is outside the stage**, between the header and the stage (top) or the stage and
  the caption (bottom), as the title and caption are. Nothing inside the canvas moves; a
  set `height=` gives the band its room from the stage, and so does full screen. The view
  decides the place before it measures the header, from the width and the lane names'
  gutter, which need no height.
- **In a band the entries flow and wrap** (`display: contents` on each block): a title, its
  entries 12 px apart, the next block 10 px further. The continuous color bar with its
  ends is one entry. The SVG twin lays the band out with the same numbers.
- **The key `l` and the ⋯ menu keep the place**: hiding sends `False` to Python, showing
  sends the place again (`True` when it was automatic).
- Counts are the layer's (each legend item's `count`, sent since 0040), not those in view;
  a hidden category keeps its count, struck through with its name.
