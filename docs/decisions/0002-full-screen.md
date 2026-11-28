# 0002: Full screen, and lanes that fill the height

- Status: **accepted and implemented**, 11 October 2026
- Changes: adds the full-screen button (key `f`). Lanes now fill the plot's height at any
  height (they were capped at 44 px), and dodging may use up to 31 sub-rows (it was 9).

- Update, 11 October 2026: dodging used up to 31 sub-rows at a fixed 0.6 of a mark apart, so
  in full screen the marks of a burst still overlapped (283 of 312 in view) while more than
  half of each lane stayed empty. The sub-rows are now as far apart as the lane allows (a mark
  and a pixel when there is room, 0.6 of a mark at the closest, a margin at the lane's edges),
  up to 101; the same burst in full screen has no overlapping marks. The Display panel (text
  size, mark size, spreading on/off) replaces the text-size popover.

## Context

A timeline has no aspect ratio to keep in full screen; the question is what to do with the
extra width and height. An
experiment drew the scenes at 1600 × 1000 px with three rules:

1. **Lanes capped at 44 px** (the first version): five lanes used a quarter of the screen,
   three quarters stayed empty.
2. **Lanes up to 160 px**: balanced, but dodging stopped at 9 sub-rows, so the burst of
   requests at 08:35 stayed a solid bar of overlapping events.
3. **Lanes fill the height, and dodging uses it**: the burst spreads into a column whose
   size can be read. Full screen then shows more, not only bigger.

Charts with many lanes (30 at about 31 px) already fit a screen without scrolling.

## Decision

| | In the notebook | Full screen |
| --- | --- | --- |
| Time range | as zoomed | the same range: the extra width is more detail (no reset) |
| Lane height | fills the plot height; at least 18 px, else the lanes scroll | the same rule, on the screen's height |
| Dodging | as many sub-rows as a lane holds (now up to 101, spaced to fit; see the update) | the same |
| Marks and text | sizes in pixels | unchanged |
| Wheel | zooms after a click into the plot | zooms at once |

- **One rule at every height**: lanes fill the height, so `Timeline(height=900)` gets the
  same benefit; full screen is the largest case. The automatic height (no `height`) gives
  about 30 px per lane, so inline plots look as before.
- When lanes do not fit at 18 px they keep that height and scroll; a change of height keeps
  the top lane in view.
- Leaving full screen restores the lane heights (they follow the height) and keeps the time
  range zoomed to.
- **Where full screen is not allowed** (`document.fullscreenEnabled` is false, e.g. an
  iframe without `allow="fullscreen"`; VS Code notebooks are untested) the button is hidden.
- **marimo** puts widgets in a shadow root: the view tests `root.matches(":fullscreen")`,
  not `document.fullscreenElement` (the shadow's host there).
- **Esc** in full screen is the browser's: it leaves full screen and never reaches the page,
  so it cannot also clear the selection there; the Clear button does.

## Consequences

- Inline plots with a fixed `height` and few lanes now have taller lanes than before (a
  360 px plot of 5 lanes: 52 px instead of 44).
- Tests: `interaction.spec.ts` enters and leaves full screen and checks that the stage fills
  the screen, the lanes fill its height, the time range stays, and the lane height returns.
