# 0025: Measures of a change in value (kind=)

- Status: **implemented**, 1 November 2026 (branch `measure-values`). Stage 5 of the report
  "More control over measurements in anytimeline" (1 November 2026).
- Changes: `types.py` (`MeasureKind`), `parts.py` (`Measure.kind`, `MeasureRule.kind`,
  checked in `_check_look`), `notes.py` (a kind other than "time" needs a change: checked in
  `_shown` and, for each of a rule's measures, in `check`; `kind` in the payload and the
  table), `plot.py` (`kind=` on `measure`, `measure_chain`, `measure_from`), `defaults.py`
  (`kind` cannot have a default), `image.py` (`_value_shape`, `_value_measure`,
  `_dimension_line`, `VALUE_STEP`); in the browser `notes.ts` (`valueShape`, `dimension`,
  `drawValueMeasure`; only "time" measures go to the layout), `measure.ts` (`ofChange`: not
  editable, no line drag or level step; `asPython` writes `kind=`), `input.ts` (no Place);
  tests in `test_notes.py`, `measure.test.ts`, `interaction.spec.ts`, and the scene
  `measure_values`.

## Decision

- **Three kinds**, as the report recommended and as stock charts' x, y and xy measures do:
  `"time"` (the default, as before: the time along a level, the change in the text),
  `"value"` (the change: a vertical dimension line) and `"both"` (an L: the time along, the
  change up).
- **Drawn at their values, not laid out.** A change has a height on a value scale, so it is
  not a level of a lane: "value" and "both" measures stay out of the levels layout (and the
  header and footer bands) and are drawn on the later sample's lane's scale. `at=` and
  `nudge=` are for "time".
- **"value" is right of the later sample**, 10 px, with dashed extension lines from both
  samples to it (across the plot for `extend="lanes"`). `level=` moves it 12 px further
  right per level (`VALUE_STEP`) so two changes ending at one sample can be kept apart. Its
  label is beside the line at mid-height, flipped left when there is no room; with no text,
  "Δ" and the change.
- **"both" is an L from the earlier sample**: the horizontal at the earlier sample's height
  with the time label above it (below for `label="below"`), the vertical at the later
  sample's time with the change label beside it.
- **Only between two samples of one layer.** Anything else (a bar's edge, a time, a gap) is
  an error at once, for a measure and for each measure of a chain or baseline; in a list set
  directly on `plot.notes` it is left out, as other notes that cannot be drawn.
  `measure_each` and `measure_gaps` measure bars and gaps, so they have no `kind=`.
- **No default.** A `measure` default of `kind="value"` would make every measure of bars,
  and every measure made in the plot between bars, an error, so `kind` is each measure's
  own, as its ends are.
- **In the plot**: selected by its label; its menu has Label, Edit text, Copy as Python and
  Remove, but no Place; ↑/↓ do nothing and its line and ends are not dragged (its position
  follows the data).
- **A twin**: the picture's `_value_shape` and `_value_measure` follow `valueShape` and
  `drawValueMeasure`; the scene `measure_values` shows all three kinds in each renderer.
