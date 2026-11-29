# 0055: Month and day names in another language

- Status: **implemented**, 29 November 2026 (branch `axis-locale`). R17 of the experience
  report (stage 3), part 3 of [0053](0053-axis.md): `Axis(locale="nl-NL")`.
- Changes: `locales.py` (new: `locale_spec`, `cldr_to_strftime`), `parts.py`
  (`Axis.locale`), `plot.py` (`_axis_spec`), `axis.py` and `time.ts` (names from the spec,
  the default labels from its patterns, `%Ob`/`%OB`), `types.ts` (`AxisLocale`),
  `pyproject.toml` (the `locale` extra). Tests: `tests/test_axis_options.py`,
  `tests/test_twins.py` with locale cases in `twins.test.ts` from
  `tests/fixtures/locales.json`.

## Decision

- **Resolved in Python, sent in the spec.** Python looks the locale up once and sends
  its names (months from January, weekdays from Sunday, AM/PM) and four date patterns in
  `time.axis.locale`. The browser's axis and the pictures' write labels from the same
  data with the same code, so the notebook, a saved page and a picture agree, whatever
  the browser or the machine's own locale. The browser's `Intl` was the other way; it
  would leave pictures (drawn in Python) in English, or different.
- **Babel, as an extra** (`anytimeline[locale]`). Python's standard library has no
  month names but the machine's (`locale.setlocale`, process-wide and often missing).
  Babel has CLDR's data for every language; without it, `Axis(locale=...)` raises with
  the command to install it. `Axis` checks the locale when it is made, so a typo fails
  where it is written.
- **The labels the axis writes itself follow CLDR's patterns**: weekly day ticks
  (`MMMd`), the context row at hours (`yMMMEd`), at days (`yMMMM`) and under a second
  (`yMMMd` and the time, joined as the locale joins a date and a time). The patterns are
  turned into the axis' strftime codes (`"E d MMM y"` → `"%a %-d %b %Y"`); a field with
  no code (an era, a quarter) is left out.
- **`%Ob` and `%OB`** (as glibc's strftime) write a month's name standing alone: Russian
  and other languages decline a month in a date ("12 октября") but not alone
  ("октябрь 2026"). Month ticks use them. In English they are `%b` and `%B`.
- **Times stay 24-hour**, as the default axis is: hour ticks are the same in every
  language but a few, and those can give a format with `%-I %p`, whose `%p` follows the
  locale.
- **Babel's shared tables.** Babel 2.18 shares a parent's nested tables between locales
  and writes resolved aliases into them, so names of one locale could appear in another
  (fr-CA's stand-alone months were Japanese after Japanese was loaded). `locale_spec`
  loads into an empty cache under Babel's lock and puts the cache back after.
- **The twin cases** take the locales from `tests/fixtures/locales.json`, what Python
  resolves; a Python test checks it still is, and is the place to rewrite after a Babel
  update that changes CLDR's data.

## Not in this change

- Tooltips, cards, measures and `describe()` keep their ISO times and English words:
  they are read and copied, not scanned along an axis.
- Numbers (thousands separators, decimal commas) on number axes and in measures.
- Right-to-left scripts: the labels are written left to right.
