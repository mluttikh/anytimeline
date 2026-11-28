# 0021: Where a measure goes, and levels that hold while zooming

- Status: **implemented**, 1 November 2026 (branch `measure-places`). Stage 1 of the report
  "More control over measurements in anytimeline" (1 November 2026); its recommendations were
  accepted as they stood.
- Changes: `parts.py` (`Measure.at`, `level`, `nudge`, keyword-only; `ValueAt`, `value`),
  `types.py` (`MeasurePlace`), `notes.py` (`at_of`, the payload's `at`, `level`, `nudge`;
  `measured`'s `at`, `lane`, `level`), `plot.py` (`measure(at=, level=, nudge=)`, the values
  layers in the notes' context), `image.py` (`place_measures`, `lane_levels`, `band_height`,
  the frame's `head_h`, `foot_h`, the bands); in the browser `notes.ts` (`placeMeasures`,
  `measureGeoms`, `bandHeight`, `laneLevels`), `view.ts` (`measureBands`, `plot()`),
  `measure.ts` (`labelAt` on a line without a label, `asPython` with the place), `input.ts`;
  tests in `test_notes.py`, `test_twins.py` (`measures`), `measure.test.ts`,
  `twins.test.ts`, `interaction.spec.ts`.

## Context

The layout chose every measure's lane, height and label, and stacked them in pixels on
every frame: no measure could be moved, levels spilled into the next lane, and zooming
could move a measure to another level when its label changed from on the line to beside it.

## Decision

- **`at=`**: `"auto"` (default), `"top"`, `"middle"`, `"bottom"`, `"between"` (the border under
  its lane), `"header"`, `"footer"`, or `atl.value(v, layer=None)` (a height on a values
  layer). `lane=` places the line also with edges. `level=` pins a level (a required place;
  the automatic stacking goes around it). `nudge=` moves the line in pixels after the layout.
- **Levels on the scale shown, not in pixels.** Per place and row, measures without a level
  take, by their earlier end, the first level where they overlap none (touching ends share
  one). Zooming never changes a level. A label goes on its line where it fits, else beside
  it where that is free on its level, else nowhere until the measure is hovered or selected.
- **Overflow.** `"auto"` measures that the lane's top cannot hold (`laneLevels`) continue in
  the header, after the header's own measures. A measure with no row shown (two times) goes
  to the header (it was drawn over the top lane).
- **Bands take room.** The header band sits between the axis and the lanes, the footer under
  them; `plot()` starts lower and ends higher by `bandHeight(levels)`. What a band holds
  depends on the lanes' height, which depends on the bands: the view lays out again when the
  levels change (non-increasing on both sides, so it settles), pictures iterate.
- **The layout is a twin** (`placeMeasures` / `place_measures`), checked on the cases of
  `twins.json`. The report proposed that Python send the levels; the overflow depends on the
  lanes' height, known only where the plot is drawn, so both sides lay out from the same
  rules instead.

### Not done (later stages)

- Dragging a line, a Place menu and keys; label positions, ticks and dots, extension lines
  through all lanes; measures by rule; `kind="value"`.

## Consequences

- Breaking: stacking order and labels of overlapping measures differ from 0.5.
- `plot.measured` has `at`, `lane`, `level`; Copy as Python writes the place.
