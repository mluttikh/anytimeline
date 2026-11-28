# 0033: A measure's label: a drag moves it, a click opens its menu

- Status: **implemented**, 28 November 2026 (branch `measure-drag-menu`). An issue the user
  found: clicking a measure to move its line often opened its menu, which got in the way.
- Changes: `input.ts` (pointerdown on a label, the `label` drag mode, `contextmenu`, the menu
  closed when a drag starts), `measure.ts` (`labelBox`), `view.ts` (`selectMeasure` places
  the menu beside the label; `pressedMeasure`), `common.ts` (`DragMode`), `help.ts`; a test
  in `interaction.spec.ts`; `mouse-and-keys.md`, `explore.md`.

## Decision

Of the options weighed (A: press selects, drag moves, click opens the menu; B: a grip to
drag; C: the menu only on right-click or a key), the user chose **A**, the pattern of drawing
tools:

- **A press on a measure's label selects it** and opens nothing. A drag from there moves the
  line at once (another level, place, lane or band), as a drag from the selected measure's
  line did. Before, the press opened the menu, the first drag did nothing, and on the second
  the menu covered the lanes the measure was dragged over.
- **A click (a release without moving) opens the menu**; so does a right-click on the label.
  A measure that cannot move (a change between samples) opens its menu on a click too.
- **The menu opens beside the label** (right of it, else left), its top at the label's, not
  under the pointer over the lanes.
- **A drag closes an open menu** as it starts (a line or an end).
- **Only the label grabs a measure that is not selected**; its thin line does once it is
  selected, so a pan that starts near a measure still pans.
