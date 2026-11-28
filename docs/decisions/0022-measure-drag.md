# 0022: Moving a measure in the plot

- Status: **implemented**, 1 November 2026 (branch `measure-drag`, on `measure-places`).
  Stage 2 of the report "More control over measurements in anytimeline" (1 November 2026).
- Changes: `plot.py` (`_note_change_from`), `widget.py` (`note_change`); in the browser
  `measure.ts` (`lineAt`, `placeAt`, `changeMeasure`, `stepLevel`, `toAuto`, `editText`,
  `changeable`), `input.ts` (the `line` drag, the menu's Place group, keys ↑ ↓ 0 Enter),
  `view.ts` (`onNoteChange`, `lineDrag`, `measuresHidden`, `showMeasures`, `MenuItem`),
  `notes.ts` (`MeasureChange`, `measuresShown` with the drag's preview, `askText` with a
  value), `values.ts` (`valueAtY`), `toolbar.ts` (Show measures), `help.ts`, `widget.css`;
  tests in `test_notes.py`, `measure.test.ts`, `interaction.spec.ts`.

## Decision

- **One message, `note_change`**: the note's index and what changed (`at`, `lane` as an
  index, `level`, `text`). Python replaces `plot.notes[i]` with `dataclasses.replace` and
  checks it as any note, so a change in the plot is the `at=`, `lane=`, `level=` or text one
  would write. A page changes its own measures.
- **Drag the selected measure's line** (or its label). The pointer's height says where: above
  the lanes the header, below them the footer, at the level under it; in a row the nearest of
  its top levels, middle, bottom levels and the borders under and over it, with the row's
  lane when that is another. A measure at a value takes the value there, rounded to about a
  pixel. The level is pinned: a measure stays where it is put. The preview is the layout of
  the change itself, so what is shown while dragging is what it becomes. A press without a
  move opens the menu again.
- **Keys** while a measure is selected: ↑ ↓ move it a level up or down the plot (a place's
  levels go down from a top, band or value, up from a bottom or border; an "auto" one starts
  from where it is laid), 0 back to automatic (instead of the whole timeline), Enter edits
  its text. Without a selected measure they do what they did.
- **Menu**: a Place row (Top, Middle, Bottom, Between, Header, Footer; the one in effect
  checked), Automatic (when it is not), Edit text, Remove, Copy. A Place choice keeps the
  measure selected, to go on with the keys.
- **Automatic** sets `at="auto"`, `level=None`, and `lane=None` when an end is a mark's (a
  measure of two times keeps its lane: without it, it would go to the header).
- **Show measures** in the Display panel hides them all and the bands they take; nothing is
  sent to Python, and a new measure shows them again.

### Not done (later stages)

- Label positions (`label=`), `ends=`, `extend=`, text fields and formats; measures by rule;
  `kind="value"`.
