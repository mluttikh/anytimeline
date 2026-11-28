# 0007: Sharing: one page with everything, and HTML in the notebook

- Status: `save_html` and PNG **accepted and implemented** in 0.1.0 (recorded afterwards);
  `display="html"` and `to_html` **implemented** in 0.4, 27 October 2026.
- Changes (0.4): `Timeline(display="html")`, `Timeline.to_html(full_html=)`, a text repr,
  marimo's `_display_`; `save_html` writes `to_html()`'s page.

## Context

A widget is drawn by the notebook's frontend from saved widget state, which most places that
show a notebook do not have: GitHub, nbviewer, nbconvert and Quarto exports, a notebook
reopened without its kernel. There the reader sees `Timeline(...)`, or nothing.

## Decision

- **A page needs nothing else**: `save_html` puts the spec, the buffers (base64), the tooltip
  columns, `standalone.js` and `widget.css` in one file; no network, no CDN, no Python. What
  needs Python (selecting) is off there; everything else works.
- **The same in a notebook output** (`display="html"`): the output is an HTML fragment, its
  CSS, its data as JSON and the drawing code, so a saved or exported notebook shows the plot.
  Each fragment carries the script (an earlier output may be cleared or never run), and a page
  runs **each version of the script once** (`window.anytimelineEmbeds`, keyed by a hash of
  it), so a tab that drew plots before an update keeps them and draws new ones with the new
  code.
- The data's JSON escapes every `<`, so no value can end its `<script>`.
- **Where scripts do not run** (JupyterLab's untrusted notebooks, GitHub) the fragment shows
  a note: the plot's repr and what to do. The widget's `text/plain` says how to get HTML.
- In marimo, `display="html"` is the page in an iframe (marimo runs output scripts only
  there); the default stays `mo.ui.anywidget`.
- Above 20 MB of data, showing a plot as HTML warns: the notebook file holds all of it.

## Consequences

- Outputs inside JupyterLab lose its HTML styling (`jp-RenderedHTMLCommon` is removed from
  their own output only), so they look as the widget does.
- Selecting in an HTML output does nothing; a change in Python shows when the plot is shown
  again.
- Tests: `html_display.spec.ts` (an exported page, outputs inserted as JupyterLab does, a cell
  run again, an nbconvert export, a marimo export), `tests/test_html.py`.
