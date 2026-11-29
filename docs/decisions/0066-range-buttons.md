# 0066: Range buttons

- Status: **accepted**, 29 November 2026. R14 of the experience report (stage 3), part 2
  of [0065](0065-zoom-limits.md)'s four: "`Timeline(ranges=["15m", "1h", "1d", "all"])`
  adds preset buttons, as in Plotly, Highcharts and Grafana".

## Decision

- **`ranges=`**: a list of spans, or a dict of labels → spans. A span is a duration as
  measures and `zoom_min=` take it (`"15min"`, `"1 h"`, a timedelta), a number on a plot
  of numbers, or `"all"` for the whole timeline. `"15m"` raises, as for `zoom_min=`.
- **A span ends where the view ends, within the data.** From the whole timeline, the
  view's end is the data's end (plus Home's margin, clamped away), so `"15min"` shows the
  data's last 15 minutes, as Highcharts and Plotly do. Further in, it keeps the right edge
  of what is in view, as Plotly's `stepmode="backward"` does. Only when the span would
  start before the data does it start at the data's start instead. One rule covers both,
  with nothing hidden in it.
  - Not relative to the wall clock as Grafana is: a notebook's data is seldom live, and
    a line across the lanes ([0029](0029-red-line-across-lanes.md)) marks now when it matters.
  - Not about the view's middle: from the whole timeline that would show the middle of
    the data, which no one asks a "last hour" button for.
- **Back undoes it**, as any jump of the view; it glides as Home does, and keeps to
  `zoom_min` and `zoom_max`.
- **Pressed** is the button whose span the view shows (within 1 %), or "all" when the view
  is the whole timeline, so the buttons also say how much is in view.
- **At the left of the toolbar**, as a group of text buttons, and **shown with
  `toolbar=False` too**: they are asked for by name, and a report without tools may still
  want them. With `toolbar="hover"`, they come and go with the toolbar.
- **On the Order scale, spans are grayed** (their tip says why); "all" still works.
- **Labels**: a string span reads as written ("1 h" stays "1 h"); a timedelta in its
  largest whole unit ("5min", "90s"); a number as `%g`; `"all"` as "All".
