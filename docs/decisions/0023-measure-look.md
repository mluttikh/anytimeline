# 0023: A measure's text and look

- Status: **implemented**, 1 November 2026 (branch `measure-look`, on `measure-drag`). Stage 3
  of the report "More control over measurements in anytimeline" (1 November 2026).
- Changes: `measuring.py` (new: `fill`, `format_number`, `format_time`, `check`,
  `fill_columns`), `axis.py` (`rate`, `format_rate`), `parts.py` (`Measure.label`, `ends`,
  `extend`; the text's formats checked), `types.py` (`MeasureLabel`, `MeasureEnds`,
  `MeasureExtend`), `notes.py` (`columns_of`, the payload's `label`, `ends`, `extend`, `raw`;
  `Context.row_text`), `plot.py` (`measure(label=, ends=, extend=)`, `takes_defaults`,
  `_row_text`, `note_change` takes `label`, `ends`, `extend`), `defaults.py` (`measure`,
  `NOT_DEFAULTS_OF`, words of a Literal in a union), `image.py` (labels by mode, `ly`, ends,
  extension lines, the text from `measuring`); in the browser `fields.ts` (new, the twin),
  `time.ts` (`rate`, `perNs` public), `notes.ts` (`placeMeasures` by label mode, `ly`, drawing),
  `measure.ts` (`labelAt` on `ly`, `asPython` with the look and the raw text), `input.ts` (the
  menu's Label row); tests in `test_notes.py`, `test_twins.py` (`fields`,
  `number_formats`, `ly`), `measure.test.ts`, `twins.test.ts`, `interaction.spec.ts`, and the
  scene `measure_looks`.

## Decision

- **Fields**: `{time}`, `{events}`, `{change}` as before; `{rate}` (the change per unit of
  time, as the tooltip has it), `{a}` and `{b}` (the ends' times, exactly), and `{a.col}`,
  `{b.col}` (a column of an end's row). The browser and pictures fill the first six from one
  twin (`fields.ts` / `measuring.py`, checked on `twins.json`); Python fills the columns when
  it resolves the notes, with Python's own format (`{a.start:%H:%M}`), since only it has the
  tables. The payload keeps the text as written in `raw` (to edit it, and for Copy as Python).
- **Formats**: a time takes a unit and/or significant digits (`{time:ms}`, `{time:s.2}`); a
  number takes a sign, `,`, digits and `f`, `e`, `%` or `g`. These follow Python's
  format mini-language, but rounding is JavaScript's (half up on the exact value), so the
  plot and pictures agree. `g` and no type mean "that many digits as the plot writes
  numbers", not Python's `g` exactly. Formats are checked when a measure is made.
- **`label=`**: `"auto"` (stage 1's rule), `"on"`, `"above"`, `"below"`, `"start"`, `"end"`,
  `"hover"`. Labels with a fixed place are placed first and take their room on their level;
  the automatic ones then go around them. Laid measures carry `ly`, the label's top.
- **`ends=`**: `"arrows"`, `"ticks"` (an oblique stroke, ±4 px), `"dots"` (radius 3), `"none"`.
- **`extend=`**: `"mark"`, `"lanes"` (through the lanes and the bands), `"none"`. Samples
  keep their dot.
- **Defaults**: `set_defaults(measure={...})` for everything but the ends (`a`, `b`).
  `at` is checked as a word when it is text, since its type is a Literal or `ValueAt`.

### Not done (later stages)

- Measures by rule (`measure_each`, `measure_gaps`, `measure_chain`, `measure_from`,
  `limit=`); `kind="value"`, `"both"`.
