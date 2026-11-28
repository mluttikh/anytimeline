# 0024: Measures by rule, and limits

- Status: **implemented**, 1 November 2026 (branch `measure-rules`). Stage 4 of the report
  "More control over measurements in anytimeline" (1 November 2026).
- Changes: `parts.py` (`MeasureRule` and `MeasureEach`, `MeasureGaps`, `MeasureChain`,
  `MeasureFrom`; `Measure.limit`; the checks shared in `_check_look`), `measuring.py`
  (`check_duration`, `duration_ns`), `notes.py` (`rule`, `rule_parts`, `_each`, `_gaps`,
  `limit_ticks`, `MAX_RULE`; `columns_of` for many ends at once; `part` and `over` in the
  table), `plot.py` (`measure_each`, `measure_gaps`, `measure_chain`, `measure_from`,
  `measure(limit=)`, `_marks_in`, `_kind_of`, `_row_texts`; a rule changed as a whole),
  `defaults.py` (`takes_defaults(also=True)`), `image.py` (groups in `_stack`, the `over`
  color); in the browser `notes.ts` (groups in `stack`, `isSelected`, the preview of a
  rule's change), `measure.ts` (rules: no end handles, their lanes kept, a group's level),
  `input.ts` (Remove the rule), `view.ts` (`selectedPart`, `theme.over`), `widget.css`
  (`--atl-over`); tests in `test_notes.py`, `twins.test.ts` (groups), `interaction.spec.ts`,
  and the scene `measure_rules`.

## Decision

- **One note per rule**, as the report recommended: `plot.notes` stays readable and a rule
  follows `plot.update`. Python works it out each time the notes are sent; its measures go
  to the browser with the rule's index (`id`) and their own `part`.
- **Four classes** with one base (`MeasureRule`) rather than one class with a `kind`: each
  has only the fields that mean something for it, and its repr shows what was set.
- **Gaps** are idle time: in each lane (or `by=` group), sorted by start, from the latest end
  so far to the next start, when that is later. Marks that overlap have none between them;
  gaps of no time are left out unless `min=` says otherwise.
- **Chains and baselines are groups** in the layout twin: a group is placed as one unit at the
  first level free for all its members, each at that level plus its offset (a chain's all 0,
  a baseline's by length, shortest 0). With a `level=`, Python pins each part instead.
  Their measures share one lane (the given one, else the upper of all their ends').
- **In the plot**: a click selects one measure of a rule (`selectedPart`); its changes go to
  the rule (each and gaps keep their marks' lanes; a group's level is the selected one's
  less its offset); its ends cannot be dragged; Remove removes the rule.
- **`limit=`** on any measure and rule: over it, the theme's new `over` color (red, both
  themes) instead of the measure's color, and `over` in `measured`. Durations are text
  (`"200ms"`) or timedeltas; a plain number only on a plot of numbers.
- **At most 20,000 measures per rule**: more raises when the rule is added and is cut (with a
  warning) when the data grows past it.

### Not done (later stages)

- `kind="value"`, `"both"` (stage 5).
- Copy as Python of a rule's measure copies that one measure, not the rule.
