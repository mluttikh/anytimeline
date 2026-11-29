# 0054: The axis below the lanes, or on both sides

- Status: **implemented**, 29 November 2026 (branch `axis-position`). R17 of the experience
  report (stage 3), part 2 of [0053](0053-axis.md): `Axis(position="top" | "bottom" |
  "both")`.
- Changes: `parts.py` (`Axis.position`), `plot.py` (`_axis_spec`), `types.ts` and `time.ts`
  (`position`), `view.ts` (`axisTopH`, `axisBottomH`, `axisBands`, the plot's rectangle),
  `drawing.ts` (`drawAxis` per band, `axisRows`, gaps, the lanes' title), `cursor.ts`,
  `input.ts` (`onAxis`), `overview.ts`, `image.py` (`_Frame.axis_bands`, `axis_rows`).
  `standalone.ts`: a saved page fits inside its padding. Tests: `tests/test_axis_options.py`,
  `interaction.spec.ts`, `saved.spec.ts`.

## Decision

- **An axis is a band**, above the lanes or below them (under the measures' foot band and
  above the overview strip). The plot's rectangle loses each band's height; nothing else
  in the layout knows about the axis. The browser and pictures share the same band
  geometry (`axisBands` and `axisRows`, `_Frame.axis_bands` and `axis_rows`).
- **Below the lanes the axis is mirrored**: its line and tick marks at its top, the tick
  labels next to the lanes and the context row (dates, the pinned "T0 = ...") at the
  bottom, as an axis under a chart is read.
- **"both" draws the same axis twice.** The time cursor writes its time on the first
  axis only (the top one), and gap labels go in the first one's context row; a second
  copy would only repeat them. The gap marks are on both lines.
- **Dragging along either axis zooms**, as along the top one before. Over the top one
  that is still anywhere above the lanes (also the measures' head band).
- **The lanes' title** goes on the first axis' label row: at the bottom left when the axis
  is only below.
- **A saved page fits inside its padding.** It had set the plot to the window's height,
  so the page scrolled by its 24 px of padding; that hid only blank space with the axis
  on top, but an axis at the bottom lost its dates.

## Not in this change

- **`locale`**: month and day names in another language, next (Babel in pictures, when
  installed).
- A different axis at each side (say, dates above and T+ below): one axis drawn twice
  covers the request; two would need two parts.
