# 0070: One Tab stop for the toolbar and the legend

- Status: **accepted**, 30 November 2026. R23 of the experience report (stage 4), part 1
  of 3.

## R23 in three parts

R23 ("marks by keyboard and screen reader") is three changes that stand alone:

1. **One Tab stop per part** (this one): the toolbar and the legend's entries, with the
   arrows inside. The report's "breaking" change of stage 4: the Tab order.
2. **The marks as a tree**: plot, groups, lanes, marks; `↓` enters a level, `↑` leaves
   it, `←` `→` move between siblings; a ring on the mark in focus, its tooltip, `Enter`
   selects it.
3. **What a screen reader hears**: each stop announced in a live region ("auth, 412
   events"; "authorized, 08:14:03, user 4411, 3 of 412").

## Decision

- **The toolbar is one Tab stop** (the ARIA toolbar pattern's roving tabindex,
  `roving.ts`): `←` `→` move between its buttons and wrap, `Home` and `End` go to the
  first and the last. Tab comes back to the button last in focus, else the first. The
  range buttons are part of it; with `toolbar=False` they are all of it.
- **`↓` (or `↑`) on ⋯ opens its menu**, the menu button's keys; the menu's own arrows are
  as before.
- **Each group of the legend's entries is one stop**, a `group` named by its column:
  `↑` `↓` (and `←` `→`, for a legend in a band) move between entries, `Space` hides or
  shows one and `Alt` `Enter` shows only it, as before. A legend's search box and its
  color bar stay stops of their own: they are other controls.
- **Grayed buttons are skipped**, not focused: they stay `disabled`, as clicks expect.
  The pattern allows either; a grayed button's tip still shows under the pointer.
- **The plot's keys work from a button or an entry** (`p`, `z`, `t`, …), since they reach
  the plot; only the arrows, `Home` and `End` are the toolbar's or the legend's there.

From the plot, Tab now takes three presses past a plot with a legend of categories (the
plot, the toolbar, the legend), where it took one per button and category: up to 13 and
up to 12 more.
