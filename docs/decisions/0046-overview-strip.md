# 0046: The overview strip

- Status: **implemented**, 28 November 2026 (branch `overview`). R12 of the experience
  report (stage 2): "An overview strip (a minimap with the density of all marks and a
  draggable window)."
- Changes: `overview.ts` (new: the strip's place, density, drawing and drag), `view.ts`
  (`overview`, `overviewH`, `setOverview`, `strip()`, the strip in `layout` and `plot()`,
  "auto" in `renderFrame`), `input.ts` (press, drag, click, double-click, wheel, cursor),
  `camera.ts` (`limits`), `levels.ts` (`Detail.coarsest`), `rendering.ts`, `help.ts`,
  `widget.ts`, `standalone.ts`; `plot.py` (`overview`), `widget.py`, `page.py`; tests in
  `interaction.spec.ts`, `tests/test_overview.py`; the baselines of the five scenes that
  start zoomed in.

## Decision

- **Under the lanes, not under the axis**: the report sketched it under the time axis. At
  the bottom, as Plotly's range slider and Highcharts' navigator have it, the axis stays
  next to the lanes it labels, and two scales (the view's and the whole range's) are not
  side by side. Under a measure band when there is one.
- **`overview="auto"` by default** (chosen with the user at the start of stage 2): it shows
  once the view leaves marks out (its range inside the data's by more than 0.2%) and in full
  screen; it goes again when everything shows (Home, a double-click). It never takes room
  from a plot that shows everything. `True`: always; `False`: never.
- **Height**: about 2.4 lines of text and a 6 px gap. A plot of its own height grows by it;
  within `height=` the lanes give it room, as for a legend band.
- **What it counts**: events where they are, bars over the columns they cover (a running
  sum), not marks hidden by the legend; a layer sent as levels counts its coarsest bins, so
  the strip costs no data. Values layers are not counted (their samples are even). The
  height is the square root of the count, so a burst does not flatten the rest. Made again
  only when the marks, the scale, what is hidden or the strip's width change.
- **The Order scale**: each place holds one event, so a density is flat; the strip is an
  even band with a notch at each of the 40 longest gaps the axis knows. A line of time over
  place was tried first: one long gap at the start of a log made it a step and a flat line.
- **Gestures**: drag the window (pan), an edge within 6 px (zoom that side), elsewhere
  (that range); a click outside the window centers the view there with its span kept, and
  a second click within 300 ms shows everything. Each drag and jump is one step of Back. The
  wheel over the strip zooms around the view's middle. The window is at least 6 px wide, so
  a view of one second in an hour can still be found; its grips show from 18 px.
- **Selected marks** show as ticks along the top in the selection's color (at most 4,000),
  from the browser's marks or, for a layer sent as levels, the places Python sends. Found
  marks are not shown yet.
- **Not in this change**: the Back history as breadcrumbs on the strip, and the strip in
  pictures (`to_svg`, the PNG export); both later.
