# 0061: The status palette

- Status: **accepted**, 29 November 2026. R18 of the experience report (stage 3), part 2b
  of [0059](0059-bar-text.md)'s list; moved here from
  [0052](0052-theme-palettes-and-bars.md): "a separate, fixed status palette for states
  (up, degraded, down; done, active, late), with a pattern for the worst state so it never
  depends on red against green".

## Decision

- **`palette="status"`**, a palette by name like the others (also `Theme(palette=...)`
  and `PaletteName`), that colors categories by **what they mean**, not their order.
- **Five kinds**: good (green), in progress (blue), warning (yellow), bad (red), and
  states that say nothing (gray: unknown, pending, skipped, maintenance). A gantt's
  "active" task is in progress, not a warning, so it gets a kind of its own.
- **Words, not exact values**: each kind has a list of words (`styling.STATUS`), compared
  in lowercase with `_` and `-` as spaces, so `IN_PROGRESS`, `in-progress` and
  `In Progress` agree. Mermaid's `done`, `active` and `crit` are among them. A value no
  list holds gets one of the default palette's other colors (not blue, green, yellow or
  red: those mean a state here).
- **The colors are the default palette's** green, blue, yellow and red, and the gray of
  a trace comparison's "same" (`traces.CHANGE_COLORS`), so they have dark steps, and a
  tested distance apart. Green and red stay the closest pair for colorblind readers
  (ΔE 7.2), which is why:
- **Bars in a bad state are hatched** (`intervals()`, `spans()`, `states()`, `gantt()`)
  when the layer sets no `pattern=` of its own, by the same column as the color, so the
  legend shows each color with its pattern. Events get no second cue by themselves:
  `symbol=` on the same column gives one.
- **Order**: best first in the legend, unless the column declares its own order (a
  Polars `Enum`, a pandas `Categorical`).

## Found on the way

- States take only their changes' places in the order, and the time axis ran to the last
  change: a states layer's `end=` never reached it, and the lanes' last states ended at
  the plot's edge. The axis now runs to the states' ends too (not the order).
