# 0065: Zoom limits

- Status: **accepted**, 29 November 2026. R14 of the experience report (stage 3), part 1 of
  4: "`zoom_min=` and `zoom_max=` limit how far the user can zoom".

## R14 in four parts

1. **`zoom_min=` and `zoom_max=`** (this one). The others zoom through the same camera,
   so they keep to the limits as they come.
2. **`ranges=`**: buttons for preset ranges ("15min", "1h", "1d", "all").
3. **A double-click between two ticks** zooms to that interval.
4. **A typed range** in the axis' context row ("14:00 to 14:30", "last 2 h", "Oct 12").

## Decision

- **Spans, not scales**: a limit is the time range the view shows (`zoom_min="1min"`),
  not a zoom factor, so it means the same at any plot width. The camera turns the spans
  into scales for its width (`setSpans`), alongside its own limits (1 ns per pixel at
  most, 50 × the data at least).
- **Durations as measures take them** (`"200ms"`, `"15min"`, `"1.5 h"`, `"7d"`, a
  timedelta), or numbers on a plot of numbers. A plain number on a plot of times raises,
  as nanoseconds are seldom meant. `"15m"` raises too: minutes are `"min"`, as in measures,
  so `m` is never read as months or meters.
- **Checked twice**: the kind of value when it is set; against the data's kind, and
  `zoom_min < zoom_max`, when the plot has data. A wrong pair raises and leaves the
  setting as it was.
- **Outside the limits, the view keeps its middle**: Home, a view set from Python, or a
  range dragged on the overview strip grows or shrinks about its center. The wheel keeps
  the point under the pointer, as it always does, and stops at the limit.
- **On the Time scale only**: the Order scale's places are events, not time, so it has no
  limits. Back on Time, they hold again.
- **Pictures keep to them** (`_zoom_range`, the camera's rule), so a view set from Python
  draws the same in the plot and in a picture.
