# 0013: Layers of many marks are sent as levels of detail

- Status: **implemented** in 0.6 (unreleased with 0.4 and 0.5), 27 October 2026.
- Changes: `levels.py`, `scene.py` (`Detail`, `ValueDetail`, `BarDetail`, `Scene.window`),
  `layers/events.py` (`encode_marks`), `layers/values.py` (`encode_samples`, `m4`),
  `layers/intervals.py` (`encode_bars`, `merge`), `plot.py` (`_window`, `_bin_tooltip`,
  `_marked`, `_page_data`), `widget.py` (`window`, marimo files), `page.py`; in the browser
  `levels.ts`, `sequence.ts`, and the views, picking and input that use them.

## Context

Every mark went to the browser at once: about 28 bytes per event, so 28 MB for a million
events and 280 MB for ten million, before the first frame. Zoomed out, most of those marks
fall on the same pixels; zoomed in, few are in view. Other tools solve this by sending
less: Perfetto keeps pre-built levels per track and the longest slice per pixel; Datashader
and HoloViews aggregate again on every zoom in Python; plotly-resampler and tsdownsample
keep each pixel's first, lowest, highest and last value (M4); Grafana asks for
`maxDataPoints` and loses short outages; vis-timeline clusters items. Tools that send
everything (jupyter-scatter) stop at a few million.

## Decision

- **Levels in memory, not tiles from disk.** Python keeps the sorted marks and builds a few
  coarse levels when the plot is made. The browser asks for windows when it zooms in. Ten
  million marks fit in a laptop's memory; tables larger than memory are left for later.
- **A threshold, not a switch.** A layer of more than 250,000 marks is sent as levels; a
  smaller one is sent whole, as before. Nobody needs to choose.
- **Bins a factor of 4 apart**, on a grid fixed by the extent (level k: extent / 256 / 4^k),
  so levels, windows and the browser agree on bin edges. Each scale (Time, Order) has its
  own grid: bins of ranks on the Order scale, so it stays exact.
- **What a bin keeps** depends on the kind: events keep the first and last position, the
  count, the most important event and the most frequent color; values keep M4 per run, so
  spikes and gaps show at every zoom; bars keep bars at least a bin long and merge the
  others per lane and bin into one band as opaque as they fill the lane.
- **Levels and windows are specs of the layer's own kind** (plus `index`), so the browser
  decodes and draws them with the code it has: bars of events through the bar renderer,
  samples through `ValueLayer`, bars through `BarLayer`. Indices among the layer's
  (`index`) keep tooltips, clicks and selection exact.
- **The browser decides what it needs** (the level by pixels per bin, a window when finer
  or few in view) and **Python decides what to send** (every mark when few enough, else a
  finer level; at most 1,000,000).
- **Pages** have no Python: every mark up to 20 MB, else the levels alone.
- **marimo** gets large buffers as virtual files, because its messages carry buffers as
  base64 in JSON.

## Consequences

- Ten million events open with about 1.3 MB sent and draw in about 8 ms a frame at any
  zoom; Python's build is 2.4 s to 15 s for ten million marks.
- Python holds every mark (about 170 bytes per event, more for bars) as long as the plot
  lives.
- Zoomed out, bins are drawn instead of events: their tooltip is a count, a range and the
  events per color (from Python), and selected events are marked over them.
- The marimo virtual files use marimo's private API (`marimo._runtime`); a marimo that
  changes it falls back to messages.
- Not done: tables larger than memory, and fading bins when a selection fades the other
  events.
