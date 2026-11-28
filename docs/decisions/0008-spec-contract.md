# 0008: The spec's contract: a schema from types.ts, and properties

- Status: **implemented** in 0.4, 27 October 2026.
- Changes: `tests/fixtures/scene-schema.json` (`npm run schema`), `js/test/schema.test.ts`,
  `tests/test_spec_contract.py`, `tests/test_properties.py`, `tests/test_inputs.py`.

## Context

Python writes the spec and TypeScript reads it; nothing checked that they agree. A field
Python sends that the browser does not declare (a typo, a renamed key) is silently ignored,
and the tests of each side pass. The audit for this record found two such fields: a top-level
`t` and a `rank` buffer sent for values layers that the browser never read.

## Decision

- **`types.ts` is the contract.** `ts-json-schema-generator` makes a JSON Schema of
  `SceneSpec` with `additionalProperties: false`; a vitest fails when the stored schema is
  out of date, and pytest validates the spec of a plot of every kind against it. A failure
  names the path and the most specific branch of a union (the generic `best_match` points at
  the wrong one).
- **Random plots** (Hypothesis): any layers with any options on any plot settings must match
  the schema, serve every buffer the spec names, save as a page with all its data, and select
  each drawn row exactly once with a box over the plot.
- **Every kind of table** gives the same spec, the same buffers and the same selected rows:
  a dict of arrays, Polars eager and lazy, PyArrow, pandas with NumPy, nullable and Arrow
  dtypes, DuckDB, each with missing values in time, lane, color, size and tooltip columns.

## Consequences

- A change to the spec is a change to `types.ts` first, then `npm run schema`.
- One tree layer per plot is a documented limit; the random plots respect it.
- `scripts/check.py` runs CI's Linux jobs locally; CI runs the Python job on Windows too.
