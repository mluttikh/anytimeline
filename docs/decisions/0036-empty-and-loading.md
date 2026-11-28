# 0036: An empty view and data on its way say so

- Status: **implemented**, 28 November 2026 (branch `empty-state`). R7 of the experience
  report (stage 1), its empty and loading states; the rest of R7 is decision 0035.
- Changes: `rendering.ts` (what a frame found), `view.ts` (`showStatus`, `emptyText`),
  `time.ts` (`formatRange`), `levels.ts` (`waiting` on `Detail`, `ValueDetail`,
  `BarDetail`), `values.ts` (`draw` counts the samples in view), `widget.css`; tests in
  `interaction.spec.ts`.

## Decision

- **Empty**: when a frame draws no events, bars or samples (a line crossing the view counts),
  the plot shows "No events between 08:00 and 09:00 on Oct 12, 2026" in the middle of the
  plot area (not over the lane names or the axis), on the background so that grid lines and
  a story's line do not cross the text. The marks are called as in the header: events, a bars
  layer's name ("tasks"), samples, or "marks" for several kinds. On the Order scale there are
  no times to name: "No events in view". **Show all** (the Home action) is there when the
  view is zoomed or scrolled.
- **Loading**: each layer sent as levels says, per frame, whether it is waiting (the level the
  view wants is not loaded yet, or a window was asked for and has not come); the plot then
  shows **Loading…** at the plot's bottom right. Waiting is not empty: the empty message waits
  for the data.
- **Not at once**: both show after 350 ms and hide at once, so panning through a gap, or a
  window that comes quickly, shows nothing. Both are `role="status"`, so screen readers hear
  them once they show.
- **Not in pictures**: they are HTML over the stage, so a PNG or SVG of an empty range is
  empty, as it was. A picture is made on purpose; the message is for someone exploring.
- **Tested** with a stand-in level source in the harness (which has no Python to answer
  windows), so the delay and both states are checked without timing a real window.
