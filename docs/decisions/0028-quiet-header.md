# 0028: A quiet header

- Status: **implemented**, 28 November 2026 (branch `quiet-header`). R2 of the report "What
  would make anytimeline the best timeline library" (15 November 2026), stage 1, without
  `toolbar=`, `subtitle=` and `caption=` (a later change). Words on the tools when wide:
  chosen by the user on 28 November 2026.
- Changes: `toolbar.ts` (`wordButton`, `menuItem`, the ⋯ menu, `flashHint`, `HINT_MS`,
  `words`, `menuOpen`, `closeMenus`), `icons.ts` (`more`), `view.ts` (`fitHeader`, the hint on
  a tool change and the first focus, `toolbarMenuOpen`), `input.ts` (Esc closes the menus),
  `rendering.ts` (the counts without the renderer), `help.ts` (`Drawn with …`), `widget.css`;
  tests in `interaction.spec.ts`, `tips.spec.ts` and the specs that open Export or Display
  (`menu.ts`: `choose`).

## Decision

- **Visible: the tools, Time/Order, the whole timeline, Clear (while there is a
  selection), Full screen, ⋯.** These are what a reader uses all the time (Full screen kept
  visible at the user's wish, 28 November 2026). The rest goes into ⋯: Previous
  view, Legend (a check when shown), Display…, Export image…, Mouse and keys,
  each with its key. Display and Export open under ⋯, in its place. Every key still works.
- **Words when they fit, icons when not.** No icon for an order scale is conventional, and
  "Measure" reads faster than a dimension line. The header measures itself (`fitHeader`, on
  a change of width or counts): words are kept while the toolbar fits in the title's row and
  the counts show whole; else icons. Rejected: a fixed width (a long title or many counts
  wrap anyway); words always (they do not fit beside a title under about 700 px).
- **The counts give way first.** They take the room between title and toolbar and shorten
  with "…" before the toolbar wraps to a second row, as the hint did before.
- **No renderer in the header.** "webgl2" is a developer's fact. It is at the foot of the
  Mouse and keys panel (`Drawn with …`, the renderer's description) and in `plot.dev.perf`.
- **The hint shows, then fades.** For 2.6 s (`HINT_MS`) when the tool changes and when the
  plot first gets the focus; under the toolbar, taking no room, `aria-hidden` (the buttons'
  names and tips say the same). Without motion when the reader asks for reduced motion.
  The pressed button and the cursor say which tool is active the rest of the time.
- **Screenshots** of every scene are made again: the header changed in all of them.

## Not done (later)

- `Timeline(toolbar="auto" | "always" | "hover" | False)` and a list of buttons;
  `subtitle=` and `caption=` (the rest of R2).
