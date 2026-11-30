# 0072: What a screen reader hears

- Status: **accepted**, 30 November 2026. R23 of the experience report (stage 4), part 3,
  the last, of [0070](0070-tab-stops.md)'s three: "each stop is announced through a live
  region".

## Decision

- **One live region per plot** (`div.atl-announce`, `role="status"`, polite and atomic,
  not seen), filled as the keyboard moves through the marks
  ([0071](0071-marks-by-keyboard.md)). Polite, so a reader finishes what it is saying; the
  text is set once the keys have been quiet for 150 ms, so holding an arrow says where it
  ends, not every place on the way.
- **What each place says**:
  - the plot: its title, the counts beside it ("2 256 events, 5 lanes", or the groups and
    then the lanes), and "down arrow goes into them";
  - a group: its name, "group", its lanes and marks, open or folded, its place ("1 of 2");
  - a lane: its name, the lanes under it (a tree of spans), its events and bars, open or
    folded, its place ("2 of 5");
  - a mark: the rows of its tooltip, as it shows them (with the columns Python adds, said
    again once they come), without its lane, which was said on the way in; and its place
    among its layer's marks in the lane ("3 of 412").
- **Counts are what the browser can count exactly**: events and bars held, a layer sent as
  levels by its coarsest bins (each counts its events). Bars sent as levels merge short
  bars, so their lanes say no count rather than a wrong one, and a mark's place is said
  only when the browser holds all of its lane.
- **Notices are said too**: "The last", "No later mark in this lane", "Marks are not
  selected here". The same text twice is said twice.
- **Screen-reader users get the marks by default** in the sense the report asks: they are
  the first Tab stop after the plot, and a reader announces the stop as an application
  with its keys in its name. No reader is detected; nothing differs for them.

R23 is done with this.
