# 0069: A gallery

- Status: **accepted**, 29 November 2026. R27 of the experience report (stage 3), the
  last: "one page of thumbnails, each linking to code, in both themes ... Add a one-page
  cheat sheet of gestures and a page showing each theme."

## Decision

- **An example is a short script** in `docs/gallery/`: a docstring (its title, then a
  description in Markdown) and code that makes `plot`. It runs as it is, on the example
  data of `anytimeline.synthetic` or a few lines of NumPy, so a reader can copy it whole.
- **`scripts/make_gallery.py` makes the pages each build** (`build_docs.py` runs it), into
  `docs/user/gallery/`, which git ignores: a page per example with the live plot and its
  code under it, and the gallery's page, a grid of thumbnails. Nothing made is committed,
  so a thumbnail can't fall behind the library.
- **Thumbnails are pictures drawn in Python** (`to_svg`, 640×400, the grid's 16:10), not
  screenshots: no browser is needed to build the docs, and they are drawn in light and
  dark. The site shows the one of its scheme. A plot with a theme of its own keeps it in
  both.
- **The order is the nav's**: the Gallery section of `zensical.toml` lists every example,
  and the build stops when it and `docs/gallery/` differ, so an example is not left out
  of the menu by mistake.
- **The scenes of the visual tests are the material**, reworked to read at a thumbnail's
  size: fewer events where they crowded, an Order scale where routes overlapped in time.
  The tests keep their scenes; the gallery has its own copies, written to be read.
- **The cheat sheet** (`reference/cheat-sheet.md`) is the gestures and keys used most, in
  four groups side by side (two per row, also in print), linking to "Mouse and keys" for
  the rest. The legend's click and double-click are added to that reference too.
- **Every theme** is a section of "Colors and fonts: themes": one plot as a picture in
  each built-in theme, and in dark where the theme has one. Pictures rather than live
  plots, since seven widgets on a page would be slow for a comparison.

R27 is done with this, and with it stage 3.
