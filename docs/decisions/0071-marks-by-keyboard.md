# 0071: The marks by keyboard

- Status: **accepted**, 30 November 2026. R23 of the experience report (stage 4), part 2
  of 3 ([0070](0070-tab-stops.md)).

## Decision

- **A Tab stop of its own** (`div.atl-marks`, first in the plot, so Tab goes plot →
  marks → toolbar → legend). The arrows pan the plot when it has the focus; in the marks
  they move through them. This is the report's "mode", entered with Tab and left with Esc
  (or Tab). The stop is not seen: rings on the plot show where the keyboard is. A screen
  reader reads it as an application (it takes the arrows), with its keys in its name.
- **A tree of four levels**, after Zong and colleagues (2022): the plot; its groups
  (`group=`, the header lanes) and the lanes in none; a group's lanes; a lane's marks.
  `↓` goes in, `↑` out, `←` `→` to the previous and next sibling (no wrap: a tree's ends
  are its ends), `Home` and `End` to the first and the last.
- **A tree of spans is read as its rows**, top to bottom, as it shows: the four levels
  stay four, and `Space` folds or unfolds a lane with lanes under it (a group too). Going
  into a folded group unfolds it.
- **The marks are those `.` and `,` step through** ([0049](0049-focus.md)): the same
  step, asked of Python when the browser has a window of the data, so every mark is
  reached. Going into a lane starts at its first mark from the view's left edge (else its
  last before the right edge); the view glides to a mark as `.` does.
- **The mark in focus has its ring and its tooltip**, as if the pointer rested on it
  (the time cursor too, and Python's `on_hover`). `Enter` selects it (`Shift` `Enter`
  adds or removes it), as a click does.
- **The plot's other keys work in the marks** (`t`, `f`, `m` on the mark in focus …): only
  the arrows, `Home`, `End`, `Enter`, `Space` and `Esc` are the marks' there.
- **Tab comes back to where the keyboard was**, a group, a lane or the mark.

What a screen reader hears at each stop ("auth, 412 events") is part 3.
