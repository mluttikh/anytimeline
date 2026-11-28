# 0014: Pictures are drawn in Python, as twins of the browser's code

- Status: **implemented** in 0.7 (unreleased with 0.4 to 0.6), 27 October 2026.
- Changes: `image.py` (`svg`, `save`, `png`), `axis.py` (the time axis of `time.ts`),
  `stems.py` (`stems.ts`), `plot.py` (`save_image`, `to_svg`); `tests/test_twins.py`,
  `js/test/twins.test.ts`, `tests/fixtures/twins.json`.

## Context

`save_png` needs the plot on screen: the browser draws it and sends it back. Scripts, tests,
CI and reports built at night have no browser, and slides want shapes, not pixels. Plotly
(Kaleido) and Bokeh (Selenium) run a headless browser for this, a large dependency that
breaks often; matplotlib and Vega (vl-convert) draw without one.

## Decision

- **Python draws an SVG itself**, from the same spec and buffers the browser gets, following
  the browser's layout (gutter, axis height, lane heights, legend column), its time axis,
  level choice, dodging and stem layout line by line.
- **Twins, checked against each other**: the ports (`axis.py`, `stems.py`, the level
  choice and dodging in `image.py`) are tested on the cases of `tests/fixtures/twins.json`,
  which the browser's test writes from the browser's own code (`UPDATE_TWINS=1 npm test`).
  The constants and the themes (from `widget.css`) are checked the same way. A change on one
  side fails a test until the other side follows.
- **SVG that slides import**: only `svg, title, defs, linearGradient, stop, g, rect, line,
  path, text`; no clip paths (shapes are cut to the plot in Python), masks, filters,
  patterns, CSS or images. Text widths come from Helvetica's metrics.
- **PNG through `resvg-py`**, an optional dependency (`anytimeline[png]`): a Rust renderer
  in a wheel, no browser.

## Consequences

- Pictures need no browser, notebook or widget, and are the same for the same plot.
- What differs from the screen: folded lanes are as the plot starts, a story's text goes
  beside its marks (no boxes on stems), and fonts are the viewer's.
- Two implementations of the drawing to keep in step; the twins test catches the shared
  parts, the screenshot comparisons by eye the rest.
- The fix of a bug found by porting (month ticks across a new year) went into both.
