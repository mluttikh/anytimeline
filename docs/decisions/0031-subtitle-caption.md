# 0031: A subtitle and a caption

- Status: **implemented**, 28 November 2026 (branch `subtitle-caption`). The rest of R2 of
  the report "What would make anytimeline the best timeline library" (15 November 2026).
- Changes: `plot.py`, `widget.py`, `page.py`, `presets.py` (`subtitle`, `caption`),
  `image.py` (`bands`, the SVG's subtitle, caption and `<desc>`), `scripts/make_scenes.py`
  (the Gantt scene has both); in the browser `common.ts` (`bands`), `view.ts` (`setSubtitle`,
  `setCaption`, the layout, `snapshot`, `figureRequest`), `widget.ts`, `standalone.ts`,
  `widget.css`, `bars.ts` (`fit` exported); tests in `test_image.py`, `test_widget.py`,
  `test_twins.py` (`bands`), `interaction.spec.ts`, `snapshot.spec.ts`.

## Decision

- **`subtitle=`** is a muted line under the title, in the header (its own row); **`caption=`**
  a smaller muted line under the plot. Both are text settings like `title`, synced, in
  pages, in `set_defaults`, and in the presets next to `title`.
- **`height=` is the whole plot's.** The subtitle and caption take their room from the
  stage, in the browser (the header's and the caption's height) and in pictures, so a plot
  keeps the height it was given.
- **Pictures**: the title band (`fs × 2.4`) is followed by the subtitle's (`fs × 1.7`), the
  stage, and the caption's (`fs × 2.2`): `bands()` in both, checked as twins. In a picture
  each is one line, cut with … under the four-letter rule of 0027; in the plot they wrap.
- **For screen readers**: the plot's root is `aria-describedby` the two lines; an SVG has
  them in `<desc>` (the title is in `<title>`). This is where R22's `describe()` text can go
  later.
- **Found on the way**: a PNG exported on a screen of normal density (devicePixelRatio 1) had
  no front canvas (axis, names, text, notes). The picture is drawn at twice that density and
  `layout()` then sets the canvases back, which clears the front before it was copied. It is
  now copied first, as the WebGPU path already did. `snapshot.spec.ts` checks that the lane
  names are in the picture.
