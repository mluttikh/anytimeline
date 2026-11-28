# 0003: Dodging by the lane's height, and the Display panel

- Status: **accepted and implemented** in 0.2.0, 11 October 2026. Recorded afterwards (0.4);
  the experiment behind it is in [0002](0002-full-screen.md)'s update.
- Changes: dodging spaces sub-rows by the lane's height instead of a fixed 0.6 of a mark;
  `Timeline(mark_scale=, dodge=)`; the Display panel replaces the text-size popover.

## Context

Dodging put tied events on sub-rows 0.6 of a mark apart, at most 31. In full screen a burst
still overlapped (283 of 312 marks in view) while most of each lane stayed empty: the lane
had room the layout did not use. In dense data the opposite need comes up: marks smaller, or
no dodging at all, to see the density rather than count marks.

## Decision

- **Sub-rows as far apart as the lane allows**: a mark and a pixel when there is room, never
  closer than 0.6 of a mark, a margin at the lane's edges, up to 101 sub-rows. One spacing per
  layer, so columns compare between lanes. Plots of normal size look as before; tall ones
  spread bursts out.
- **One panel for how the plot is drawn**: text size, mark size (`mark_scale`, 0.25 to 4) and
  spreading on or off (`dodge`, key `d`), each synced with Python. A panel, not three
  buttons: the toolbar was full, and these are set rarely and together.

## Consequences

- Layers with `overlap="overlay"` never spread; `dodge=False` draws every event on its line.
- Dodging is recomputed when the zoom, lane height or mark size changes, over three view
  widths so panning needs no new pass.
