# 0030: Which toolbar a plot shows

- Status: **implemented**, 28 November 2026 (branch `toolbar-setting`). Part of R2 of the
  report "What would make anytimeline the best timeline library" (15 November 2026);
  `subtitle=` and `caption=` follow on their own.
- Changes: `types.py` (`ToolbarButton`), `plot.py` (`toolbar`, `_toolbar`,
  `TOOLBAR_BUTTONS`), `widget.py`, `page.py`, `scripts/make_scenes.py`; in the browser
  `toolbar.ts` (`ToolbarShow`, `configure`), `view.ts` (`setToolbar`), `widget.ts`,
  `standalone.ts`, `widget.css`; tests in `test_widget.py` and `interaction.spec.ts`.

## Decision

- **`toolbar=True | "hover" | False | [buttons]`**, a setting like `legend` (synced, in pages,
  in `set_defaults`). The buttons: `"pan"`, `"zoom"`, `"select"`, `"measure"`, `"scale"`
  (Time and Order together: one choice), `"home"`, `"clear"`, `"fullscreen"`, `"menu"` (⋯).
  Checked when set, so a misspelled button raises.
- **The report's `"auto"` and `"always"` are left out.** `"always"` is `True`; `"auto"` had no
  rule that could be stated simply (shown in a notebook, hidden in a page?). A report sets
  `False` or `"hover"` for all its plots with `set_defaults`.
- **The keys work in every case.** With `False` the buttons go but the toolbar's menus stay:
  the Export menu (key e) and the Display panel open where ⋯ would be. Without the menu
  button the same holds.
- **`"hover"`**: shown while the pointer is over the plot or anything in it has the focus
  (a keyboard reader, and a tap on a touch screen, which focuses the plot). It fades, without
  motion when the reader asks for reduced motion. It keeps its room in the header, so
  nothing moves when it shows.
- **A list** shows the buttons in the toolbar's own order, not the list's: the order is part
  of the design (tools, scale, view, ⋯).
