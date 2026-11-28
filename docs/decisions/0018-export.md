# 0018: An Export menu: PNG from the browser, SVG from Python

- Status: **implemented**, 1 November 2026 (branch `export-menu`).
- Changes: `js/src/core/export.ts` (new), `toolbar.ts` (the Export button and menu),
  `view.ts` (`figureRequest`, `exportImage`, the folds in the view report), `input.ts` (key
  `e`, Esc), `help.ts`, `widget.ts` (`figure` and `save-image` requests), `widget.py`,
  `plot.py` (`_figure`, `_save_export`, `_folds_shown`), `image.py` (`folds`);
  `tests/test_export.py`, `js/test/export.test.ts`, `snapshot.spec.ts`, `saved.spec.ts`;
  the how-to "Make images for slides". Report: "Exports and borrowed features for
  anytimeline" (1 November 2026), whose recommendations the user accepted.

## Context

The toolbar's Save as PNG button downloaded the browser's snapshot. Slides want an image
on the clipboard, and often a vector one; VS Code blocks downloads; `save_image` drew SVGs
in Python (0014) but only from code. A sibling widget has an Export menu that copies,
downloads or saves, with every picture drawn as SVG by Python.

## Decision

- **The Save as PNG button becomes Export** (same icon, key `e`), a menu built when it opens
  that lists only what works here: Copy image, Copy as vector, Download PNG, Download SVG,
  Save PNG / SVG next to the notebook. Arrow keys move through it, Esc and a click outside
  close it.
- **PNG from the browser, SVG from Python.** The snapshot is the screen (folds, story boxes,
  fonts), needs no kernel or `resvg-py`, and is quick at millions of marks. Porting the SVG
  drawing to TypeScript would double `image.py`. So a saved page offers the PNG entries,
  and a PNG and an SVG of one view can differ in 0014's small ways.
- **Copy as vector** puts the SVG and a PNG drawn from that SVG on the clipboard: the same
  picture whichever the app takes. Shown only where `ClipboardItem.supports("image/svg+xml")`.
- **The clipboard is claimed during the click**, the pictures passed as promises (Safari
  requires it; Python draws meanwhile). A refused copy says to download or save instead.
- **The SVG is the view as shown**: a `figure` request with the plot's width, its stage
  height plus the title, the time range (ticks), the lanes in sight, the open lanes of the
  tree and the theme (light or dark, from the background's luminance). Python answers with
  `to_svg`'s SVG for that. 60 s timeout (a busy kernel answers after its cell).
- **The browser reports folds with the view** (`open`), kept as `_folds_shown`, so
  `save_image` after a fold also folds as shown. Folds of another tree (the plot changed)
  are ignored. A copy or pickle forgets them, as it forgets the view shown.
- **Save next to the notebook**: `save-image` with the PNG as a buffer, or for SVG the view
  (Python draws it). A plain file name in the working folder, `.png` or `.svg`, written
  with `open("xb")` so nothing is overwritten (`-2`, `-3`, …); the notice gives the path.
- **Theme: the plot's own**, as on screen. `save_image` stays light by default.
- **No new public API.** `save_png`, `save_image` and `to_svg` stay.

### Not done

- Download SVG in saved pages (an SVG made at save time): only the saved view, and every
  page would grow.
- A More menu for a narrow toolbar: the toolbar wraps by design.

## Consequences

- Pictures from Python depend on what the browser last showed (folds), as `plot.view`
  already did for the range.
- Notices can stay longer: `flashNotice(text, ms)`.
