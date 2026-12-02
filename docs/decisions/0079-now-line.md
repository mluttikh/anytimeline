# 0079: Calendar time, part 2: a line at now, and a view that follows it

- Status: **proposed**, 2 December 2026. R13 of the experience report, part 2 of
  [0078](0078-shade-time.md)'s four: "`now=True`: a line at the current time that moves,
  and `follow=True` to keep it in view (vis-timeline's rolling mode). `gantt(today=...)`
  stays as the fixed form."

## Decision

- **`Timeline(now=True)`** draws a line at the current time across all lanes, labeled
  "now", in the theme's `over` red like the other lines across lanes
  ([0029](0029-red-line-across-lanes.md)). It is **solid** where those are dashed, because
  it is the one line that moves. It comes after the notes, so it is drawn over them.
- **The browser's clock moves it**, not Python. A saved page keeps showing the reader's
  now, and a notebook does not have to send anything. The line moves as often as it would
  move a pixel: every 200 ms at the most and every minute at the least. The plot draws a
  frame for it only while the line is in view or the view is following.
- **Datetimes only.** On durations, numbers or an order, `now=` and `follow=` raise: there
  is no current time on those axes. On the Order scale the line sits after the last event
  before now, as a note at a time does.
- **`follow=True`** keeps now in sight, and implies `now=True`:
  - **The whole timeline reaches now.** Home, the first view, `"all"` and the range
    buttons ([0066](0066-range-buttons.md): a span ends where the view ends, within the
    timeline) all treat the data's extent as stretched to now, so a range button shows the
    last 15 minutes up to now.
  - **While now is in view, the view moves with it** and keeps its span and now's place
    in it. There is no state to switch: to look back, pan now out of view; to follow
    again, bring it back (Home does). A zoom with the wheel around the pointer keeps
    following, since now stays in view.
  - **It waits while you drag, and during a glide**: the view never moves under the
    pointer.
  - **New data keeps the view.** When a following plot gets data whose extent changed (a
    live notebook updating the plot), the view keeps its span and now's place instead of
    going back to the whole timeline, as it does without `follow`.
  - **Only on the Time scale.** On the Order scale the view stays where it is.
  - **`plot.view` and `on_view`** get the followed view at most every 5 seconds, so a
    callback does not run every second. A move you make yourself is reported as before.
- **Pictures** (`to_svg`, `save_image`) draw the line at the time they are drawn. With
  `follow=True`, their whole timeline reaches that time too.

## Not done

- **A "Now" button or key** to go back to following. Home does it already, since with
  `follow` the whole timeline reaches now, and so does a range button pressed from the
  whole timeline.
- **Ticks that update with now**, such as "5 min ago". `Axis(relative_to=)` counts from a
  fixed time, and a moving origin would change every label every second.
- **A line at now in Python's own clock** (a kernel's time instead of the reader's): for
  a page read later, the reader's now is the one that matters.
