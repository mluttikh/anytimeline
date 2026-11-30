# 0076: Filter lanes by name in the find box

- Status: **accepted**, 30 November 2026. R11 part 3 (plan: [0074](0074-pin-and-hide-lanes.md)).

## Decision

- **The prefix is `lane:`** (any case), the find box's only one: readable, and unlikely at
  the start of a search for a mark's text. What follows is a part of names, ignoring case,
  as the find box matches lane names already. No patterns: a part of a name is what the
  find box does elsewhere.
- **A filter, not a search**: only the lanes it keeps show, as you type (the find box's
  150 ms), and the marks are not searched (Python is not asked). The status says how many
  lanes match ("4 of 30 lanes · Enter keeps them"), and is read out (`aria-live`).
- **In groups**: a lane is kept when its name holds the text, when it is under one that
  does (a group's name shows its lanes), or when one under it does (its group, opened while
  the filter lasts, as the find box unfolds what it finds).
- **It lasts while the box is open**: Esc, or closing the box, shows every lane again,
  folded as they were. It does not touch `hidden_lanes`: a look, not a change.
- **Enter keeps it**: the other lanes are hidden (`hidden_lanes`, decision 0074 part 1:
  the names no lane kept has, since a name hides every lane of it), the groups it opened
  stay open, and the box closes. The header's "hidden" shows them again.
- **Browser only**: the filter is the browser's, in notebooks and saved pages alike;
  Python hears of it only when Enter keeps it (`hidden_lanes`).
