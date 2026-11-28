# 0035: Finish: the axis, digits and focus

- Status: **implemented**, 28 November 2026 (branch `finish`). R7 of the experience report
  (stage 1), its first four items; the empty and loading states follow in their own change.
- Changes: `common.ts` (`fillTabular`, `tabularWidth`), `drawing.ts` (`drawAxis`), `input.ts`
  (`atl-pointer`), `widget.css`, `image.py` (`_axis`); tests in `interaction.spec.ts`,
  `test_image.py`; scene screenshots re-made.

## Decision

- **The larger unit stands out**: a minor tick that falls on a context boundary (midnight
  under hours, the 1st under days, January under months) is drawn in the text color at
  weight 500; the other tick labels are muted. Where no boundary is in view (a trace of
  milliseconds) all are muted, and the pinned context label still says where the view is.
  The SVG twin does the same.
- **Tabular digits on the canvas**: canvas text has no `font-variant-numeric`, and the
  system fonts' digits differ in width ("1111" 22 px, "0000" 30 px at 12 px in San
  Francisco). `fillTabular` draws each digit centered in a cell as wide as the widest digit.
  It is used for the axis' tick labels, its context labels and the pinned date, which changes
  in place while panning. HTML text (tooltips, the counts) uses `tabular-nums`. The SVG keeps
  the font's own digits: its layout already assumes equal digit widths (Helvetica's metrics).
- **Focus**: the plot reached by the keyboard gets a 2 px ring in the accent color (4.6:1 on
  white, above the 3:1 asked for non-text contrast), following the root's rounded corners.
  A click focuses the plot from script, which browsers count as keyboard focus, so the plot
  tracks it: a pointerdown marks the focus as the pointer's (`atl-pointer`, the quiet 1 px
  border as before) until a key is pressed in the plot.
- **The selection color** (R7's fifth item) needed no change: it is already neutral (the text
  color) since the palette of R1, with the rest dimmed.
