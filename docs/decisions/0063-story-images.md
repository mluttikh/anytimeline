# 0063: Images in story boxes

- Status: **accepted**, 29 November 2026. R18 of the experience report (stage 3), part 4
  of [0059](0059-bar-text.md)'s list: "`image=` for story boxes: a thumbnail beside the
  text".

## Decision

- **`image=` on `events()` with `stems=True`, and on `story()`**: a column of images.
  Without stems it raises: only story boxes have room for an image (a tooltip or the card
  could show one later, with the same column).
- **A square, three lines of text high, at the box's left**, cropped to fill it
  (`object-fit: cover`; `preserveAspectRatio="xMidYMid slice"` in pictures). A fixed square
  keeps the layout the same in the browser and in Python without knowing any image's size,
  so both twins lay out boxes before an image has loaded, and a loading image never moves
  a box. Every box of a layer with any image is that high, as every box already shares
  the height of the layer's tallest text; boxes without an image are not wider.
- **What an image is**: a file (a path) or bytes, embedded as a `data:` URL (PNG, JPEG,
  GIF, WebP, SVG; at most 2 MB each, each distinct image sent once); an `http(s)` link,
  loaded by the browser; or a `data:image/` URL. Anything else (`javascript:`, `file:`, a
  missing file, bytes of another kind) raises with the row. Missing values: no image.
- **Links load with CORS** (`crossOrigin = "anonymous"`), so drawing them never taints the
  canvas and PNG snapshots keep working. A server that does not allow it gets a tinted
  square, as an image still loading has; the plot draws again when an image arrives.
- **Pictures include the images** as `<image>` elements: the one exception to pictures
  using only shapes that slides import well, since slide tools import an image as a
  picture. A plot without `image=` still has none.
- **Constants as twins**: `IMAGE_LINES` (3) and `NO_IMAGE` in `stems.ts` and `stems.py`.

## Next

- **`plot.code()`**: part 5, the Python that makes a plot as it shows now.
