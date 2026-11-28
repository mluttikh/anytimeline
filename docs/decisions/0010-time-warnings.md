# 0010: Warnings for times that are likely mistakes

- Status: **implemented** in 0.4, 27 October 2026.
- Changes: `timebase.check`; a `TypeError` for durations passed as `end=`.

## Context

The commonest wrong plot is a right plot of wrong times: epoch seconds read as nanoseconds
(all in the first seconds of 1970), or epoch numbers left as numbers (an axis of
1,760,000,000). The plot is drawn, so nothing says what went wrong.

## Decision

- **Warn, and still draw**: datetimes all in January 1970 ("numbers since the epoch read in
  a too fine unit?"), and plain numbers that are all s, ms, µs or ns since the epoch of this
  century (2000 to 2100), naming the column, the unit they look like, the first as a date,
  and the pandas and Polars call that fixes it.
- Warnings point at the user's line (`skip_file_prefixes` of the package), not ours.
- An `end` column of durations with datetime starts is an error that says what to pass:
  `duration="end"`.

## Consequences

- Numbers with `time_unit=` are durations by request and do not warn.
