# 0034: A description the plot writes itself

- Status: **implemented**, 28 November 2026 (branch `describe`). R22 of the experience
  report (stage 1, "First impression").
- Changes: `describe.py` (new), `plot.py` (`describe()`, `alt`, `_description`),
  `widget.py`, `page.py`, `image.py` (`<title>`, `<desc>`), `view.ts` (`role="figure"`,
  `aria-label`, `setDescription`, `aria-describedby`), `widget.ts`, `standalone.ts`,
  `widget.css` (`.atl-description`); `scripts/make_scenes.py`; tests in `test_describe.py`,
  `test_image.py`, `interaction.spec.ts`; `images.md`.

## Decision

- **What it says**, from all the data (not the part in view, so it does not change while
  panning): the kind of chart; how many marks (layers of the same marks counted together,
  bars by their layer's name, as the header does); the lanes (up to 6 named, the rest
  counted; "in a tree"); the time covered, as precise as the span needs and in the plot's
  time zone; the counts per color category in the legend's order (more than 8 categories:
  only their number, as ids tell little); a values layer's range; and the lane with the
  most marks, when one leads and there are 3 or more lanes.
- **The kind of chart** is guessed from the layers: events, Gantt (links, progress, or
  `gantt()`'s "tasks"), trace (a tree with durations), flame, states, intervals, line, area,
  step; mixed layers are a "Timeline". A wrong guess costs little, and `alt=` corrects it.
- **Numbers for listening**: whole numbers with commas ("2,256"), not the thin spaces the
  plot draws; American dates ("October 12, 2026").
- **`alt=` replaces it** in the plot, the page and pictures; `describe()` keeps returning the
  plot's own text, so an author can start from it. `alt` is not synced: Python sends the text
  the plot carries as `_description` (alt, else the description), updated with the data.
- **In the browser** the plot's root is a `figure` (role description "timeline") named by
  its title (else "Timeline"), described by the subtitle, the description and the caption,
  in that order. The description is in a visually hidden element, not drawn.
- **In an SVG**: `<desc>` holds the subtitle, the description and the caption; a picture
  without a title takes the description's first sentence (the kind of chart, or alt's) as
  its `<title>`, so every SVG has one. `<desc>` is allowed next to `<title>` in the elements
  slide apps import: they are read, not drawn.
- Rejected for now: describing the part in view as it changes (a live region would talk
  while panning; R23's keyboard tree is the place for that), and translations.
