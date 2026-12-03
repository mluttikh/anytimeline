# Changelog

All notable changes to anytimeline. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- **Planned against actual**: `gantt(baseline_start=, baseline_end=)` (and `intervals()`)
  draws each task's plan as a thin gray bar under it, and `deadline=` a tick where it must
  end, red when the task ends after it. The tooltip says the plan, how much later the task
  ends than planned, its deadline and how late it is. Plans and deadlines count in the
  axis' extent, and move with `align="start"` and `fold="day"`. The plot and pictures both
  show them.
- **Status words**: `gantt(status=)` (and `intervals()`) colors tasks by a column of states
  (done, active, late, Mermaid's `crit`, ...) in the status palette, with the late ones
  hatched. `status="auto"` works each task's state out on `today=` (by default now) from
  its progress, deadline and plan: done, active, at risk, late or planned.
- **Summary bars**: in `gantt(parent=)`, a task with sub-tasks is drawn as a bracket from
  its first sub-task's start to its last one's end, so its own times may be missing. With
  `progress=`, it is as far done as its sub-tasks, weighted by their length.
  `gantt(summary=False)` keeps the old bars, and `intervals(summary=True)` turns it on
  there.

### Changed

- `gantt(parent=)` draws tasks with sub-tasks as summary brackets spanning them, not as
  bars of their own times: `summary=False` for the old look.

## [0.11.0] - 2026-12-03

Calendar time: weekends, nights and maintenance windows tinted behind the marks
(`shade=`) or taken out of the axis (`skip=`), each day laid over one 24-hour axis
(`fold="day"`), and a line at now with a view that follows it (`now=`, `follow=`). The
overview strip's window is easier to grab when zoomed in far. Nothing is removed or
renamed.

### Added

- **Shaded stretches of time**: `Timeline(shade="weekends")` tints weekends behind the
  marks. It also takes `"nights"` (18:00 to 06:00), hours of every day (`"22:00-06:00"`), a
  `(start, end)` tuple, a table with `start` and `end` columns (maintenance windows,
  outages), or a list of them. Days and hours follow the plot's time zone, summer time
  included. The plot, saved pages and pictures all show it, but not on the Order scale.
  Weekends and hours are left out when zoomed so far out that their stripes would be
  narrower than 4 px. See "Weekends, nights and now" in the how-to guides.
- **Skipped stretches of time**: `Timeline(skip=["weekends", "18:00-08:00"])` takes those
  stretches out of the axis between the data's first and last time, with a break mark at
  each. It takes what `shade=` takes. Marks in a skipped stretch are drawn at its break,
  and bars across one are drawn shorter. Tick labels, tooltips, the cursor, `plot.view` and
  `zoom_to` read times as before. Durations are elapsed time: a measure from Friday 17:00
  to Monday 09:00 says 2 d 16 h, and so do bar durations, `limit=`, `measure_gaps(min=)`,
  the summary panel and the Order scale's gaps. Linked plots line up by time, each with its
  own breaks, and the overview strip marks the breaks. The plot and pictures both show it.
- **Days folded over one axis**: `Timeline(fold="day")` lays each day over one 24-hour
  axis, a group of lanes per day, on the local clock. The axis reads 00:00 to 24:00, a
  tooltip says the day and the time of day, and a bar past midnight ends after 24:00.
- **A line at now**: `Timeline(now=True)` draws a red line at the current time, labeled
  "now", moved by the reader's clock (a saved page shows the reader's now). Pictures draw
  it at the time they are drawn.
- **Follow now**: `Timeline(follow=True)` keeps now in sight. The whole timeline (Home,
  the range buttons) reaches now. While now is in view, the view moves with it. Pan it out
  of view to look back, and press Home to follow again. New data keeps the view.

### Changed

- **The overview strip zoomed in far**: its window is drawn at least 16 px wide, and its
  middle always moves it. Before, a narrow window was all right edge, so a press resized it
  instead of moving it. Grips beside a narrow window move its edges. An edge drag then zooms
  gradually (16 px zooms about 2.7 times) instead of by the whole view per px of the strip.
  A finger gets a wider reach on the edges.

## [0.10.1] - 2026-12-01

A fix for WebGPU and WebGL2: the marks of hidden lanes and of lanes under a folded one are
no longer drawn over the first lane.

### Fixed

- **Hidden and folded lanes' marks drawn over the first lane**: with WebGPU or WebGL2, the
  marks of a hidden lane (`plot.hidden_lanes`) or of a lane under a folded one showed on the
  first lane, over its own. They are not drawn now, as with Canvas2D. (Folding had this
  since 0.9.0, when lanes got heights of their own.)

## [0.10.0] - 2026-12-01

For everyone, with any number of lanes: the plot by keyboard and screen reader (one Tab
stop for the toolbar, a tree of groups, lanes and marks to move through with the arrows,
and a live region that says where you are), the marks as a table under the plot, and lanes
you can hide, pin to the top or filter by name. Nothing is removed or renamed; the toolbar
and the legend's entries are now one Tab stop each, reached with the arrow keys.

### Added

- **The marks by keyboard**: a stop of Tab right after the plot, where the arrows move
  through the plot, its groups, their lanes and each lane's marks as a tree (↓ in, ↑ out,
  ← → beside, Home and End). A ring shows where the keyboard is and the mark in focus
  shows its tooltip; Enter selects it, Space folds a group, Esc goes back to the plot. A
  screen reader hears each place: "auth, 400 events, 2 of 5"; a mark as its tooltip shows
  it, with its place in the lane ("time 08:00:10, level info, 1 of 793").
- **Show as table** in the ⋯ menu: the selected marks, else those in the time range shown,
  as a table under the plot with the tooltip's columns (in a notebook, every column of each
  row), sorted by a click on a column's name. A click on a row shows its mark; **Copy**
  copies the rows tab-separated. At most 500 rows, with a count; in saved pages too.
- **Hide lanes**: a right-click on a lane (Shift+F10 among the marks) opens its menu, which
  hides it; the header's "2 hidden" shows them again. `plot.hidden_lanes` names them (a
  group's lane hides its lanes), the plot sets it, and pictures, saved pages and `code()`
  leave them out. Finding a lane or a mark in one shows it again.
- **Pin lanes to the top**: "Pin to the top" in a lane's menu puts the lane first, where it
  stays while the others scroll under it; a click on its pin unpins it. `plot.pinned` names
  them in order, the plot sets it, and pictures, saved pages and `code()` keep them on top.
- **Filter lanes by name**: `lane:` and a part of names in the find box shows only the lanes
  whose names hold it (in groups, with their group, opened) while the box is open; Enter
  keeps it by hiding the other lanes.

### Changed

- **The toolbar is one stop of Tab**, its buttons reached with the arrow keys (Home and End
  too; the down arrow on ⋯ opens its menu), as the ARIA toolbar pattern has it; so is each
  group of the legend's entries. Tab passes a plot in a few presses instead of one per
  button and category, and comes back to the button or entry last in focus. The plot's
  marks are a stop of their own, between the plot and the toolbar.

## [0.9.0] - 2026-11-30

Making the plot yours: themes from Python (built in, or your own colors, fonts, palettes and
bars), the time axis and the lanes as parts you set (position, format, language, heights,
names from other columns), patterns, status colors, icons and story images, the plot as
code, and new ways to get to a range: zoom limits, range buttons, a double-click on the
axis, or a range you type. The docs gain a gallery, a cheat sheet and every theme side by
side. Nothing is removed or renamed; pictures (`to_svg`, `save_image`) now draw in the
plot's theme, and bars have rounded corners in every backend.

### Added

- **Themes from Python**: `Timeline(theme=...)` sets the plot's background, text, grid, lane
  bands, accent and font, for the notebook, saved pages and pictures alike. Built in:
  `"auto"` (the default, light or dark as the notebook is), `"light"`, `"dark"`,
  `"minimal"` (no grid, no bands), `"print"` (black on white) and `"high-contrast"`.
  `Theme(base=..., font="Inter", accent="#0b7285", grid=False)` changes some of one, and
  `plot.theme = plot.theme.replace(...)` changes a showing plot. Windows' high contrast
  still wins.

- **Palettes and bars in a theme**: `Theme(palette=..., colormap=...)` colors every layer
  without its own `palette=` or `colormap=` (a layer's own still wins), and a new palette
  on a showing plot colors its layers again. `Theme(radius=..., bar_height=...)` sets the
  bars' corner radius (default 2.5 px) and the tallest a bar gets, in the plot and in
  pictures alike.

- **The time axis as a part**: `Timeline(axis=Axis(...))` sets the tick labels (`format=`,
  a `strftime` format, or one per unit such as `{"day": "%a %-d"}`), times as durations
  from a start (`relative_to="start"` or a time: "T0", "T+5 min", also at the time cursor),
  the day weekly ticks fall on (`week_start="sunday"`) and the grid's lines (`grid="major"`
  or `False`). The plot, pages and pictures draw it alike; a new axis on a showing plot
  keeps its zoom.

- **The axis below the lanes, or on both sides**: `Axis(position="bottom")` or
  `position="both"`, which keeps a time scale in reach on a tall plot. Dragging along
  either axis zooms, the time cursor writes its time on the first one, and pictures draw
  them alike.

- **Month and day names in another language**: `Axis(locale="nl-NL")` writes the axis'
  names and dates as that language does ("ma 12 okt 2026"), in the plot, pages and
  pictures alike, from Babel (`pip install 'anytimeline[locale]'`). A format's `%b`, `%A`
  and `%p` follow it, and the new `%OB`/`%Ob` write a month's name standing alone.

- **The lanes as a part**: `Timeline(lanes=Lanes(height=28, width=140, wrap=True))` sets
  every lane's height (a plot of its own height fits them; pictures show them all), the
  width of the names' column, and wraps long names onto the lines a lane has room for.
  `plot.lanes = plot.lanes.replace(...)` changes a showing plot.

- **Lane names from other columns**: `Lanes(label="{service}\n{region}")` writes each
  lane's name with the first row on it, Python's format codes included (`{hosts:,}`); a
  `\n` starts a second line where the lane has room.

- **Lanes of their own heights**: `Lanes(heights={"db": 3})` makes a lane taller (or, below
  1, lower) than the others: the plot's height is shared out by the weights, and with
  `height=` a lane is its weight × that. Every lane of the name takes it, in each group.
  Its marks spread over the room, its bars, values, stems and measures use it, in the
  plot, pages and pictures alike.

- **Where a bar's text goes**: `intervals(..., label=)` (and `spans()`, `gantt()`) puts
  `text=` in the bar (`"inside"`, as before), `"left"` or `"right"` of it, `"above"` it,
  or `"auto"`: in the bar when it fits whole, else beside it when there is room before the
  next bar. In the plot, pages and pictures alike.

- **Patterns for bars**: `intervals(..., pattern=)` (and `spans()`, `states()`,
  `gantt()`) fills bars with diagonal lines (`"hatch"`), `"dots"` or `"crosshatch"` over
  their color, by a category column or one for all; `patterns=` chooses them. For print
  and for readers who cannot tell the colors apart. The legend shows them, and the plot,
  PNG snapshots and pictures draw them alike.

- **Status colors**: `palette="status"` colors states by what they mean: up, done and
  passed green; active and running blue; degraded and warning yellow; down, failed and
  late red; unknown, pending and skipped gray (Mermaid's `done`, `active` and `crit`
  too). Bars in a bad state are also hatched, so the plot never rests on red against
  green. Also `Theme(palette="status")`.

- **Icons for events**: `symbol="flag"`, `"warning"`, `"deploy"` (an arrow up) and
  `"person"`, one for all events or per value with `symbols=`. A category column still
  gets the geometric symbols by itself. Colored and shaped by one column, the legend shows
  each color with its symbol in one block.

- **Images in story boxes**: `story(..., image="photo")` and `events(..., stems=True,
  image=...)` show each event's image as a square at its box's left, cropped to fill it.
  Files and bytes (PNG, JPEG, GIF, WebP, SVG) are embedded, so saved pages show them
  offline; links load in the browser. The plot, PNG snapshots and pictures show them alike.

- **The plot as code**: `plot.code()` gives the Python that makes the plot as it is now:
  its settings, each layer's call with its arguments, and what was done in the plot (the
  view, rounded as far as it keeps its place; hidden categories; ranges shown; the
  selection; measures and notes; the tool and text size). `data=` names the tables.

- **Zoom limits**: `Timeline(zoom_min="1min", zoom_max="6 h")` limits the time range the
  view shows: zooming in and out stop there, and a range outside them keeps its middle.
  Durations as measures take them, or numbers on a plot of numbers. On the Time scale, and
  in pictures too.

- **Range buttons**: `Timeline(ranges=["15min", "1 h", "all"])` puts buttons for spans
  of time at the left of the toolbar. A span ends where the view ends, within the data, so
  from the whole timeline it shows the data's last 15 minutes; `"all"` is the whole
  timeline. Labels with a dict: `ranges={"Shift": "8 h", "All": "all"}`.

- **Double-click on the time axis** zooms to the interval between its two ticks there
  (08:10 to 08:20, a day between two midnights); again for the next level down. Back
  steps out.

- **Type a range**: a click on the time axis' date, or the key `g`, opens a box: `14:00 to
  14:30`, `last 2 h`, `Oct 12`, `2026-10`, `T+5min to T+10min`, `all`. In the plot's time
  zone and the axis' locale; durations and numbers on plots of them; in saved pages too.

- **Docs**: a **gallery** of 17 plots, each a thumbnail in the site's light or dark theme
  that links to the live plot and its code; a one-page **cheat sheet** of gestures and keys;
  and every built-in theme side by side in "Colors and fonts: themes".

### Fixed

- A layer drawn again over the same data with other symbols, sizes, patterns or colors (a
  spec changed in the browser) kept its old buffers in WebGL2 and WebGPU.
- A states layer's `end=` now reaches the time axis: the axis ran only to the last change,
  so the lanes' last states ended at the plot's edge.
- A saved page (`save_html`) no longer scrolls by a few pixels: the plot fills the window
  inside the page's padding.

### Changed

- `save_image` and `to_svg` draw in the plot's theme by default (light when it follows the
  notebook, as before); `theme=` also takes a theme's name or a `Theme`.

- Bars have the same rounded corners in every backend and in pictures: Canvas2D and SVG
  drew them square, WebGPU and WebGL2 rounded. `Theme(radius=0)` draws them square.

## [0.8.0] - 2026-11-29

Reading and steering the plot: a legend you can click (hide, show only, point to bring a
category forward, search, place, count, brush a color bar), an overview strip once zoomed
in, tooltips from templates and a card a click leaves with every column and a link,
callbacks for clicks, hovers and the view, focus on one route, tree or chain, and a time
cursor at the pointer. Nothing is removed or renamed; a click on a mark now also leaves its
card (`Timeline(card=False)` keeps clicks as they were).

### Added

- **A time cursor**: a hairline follows the pointer down the lanes, with its time in a label
  on the axis, as precise as the view tells apart (the date only when the view spans more
  than a day). `Timeline(cursor=False)` turns it off; touch screens and pictures have none.

- **Focus on one thing**: point at an event on a route and its route stays while the other
  routes fade; point at a span and its ancestors and descendants stay; point at a task and
  the tasks before and after it along `depends=` stay. A click keeps it while the pointer
  moves on; Escape or a click on empty space lets it go.

- **The card a click leaves**: click a mark and its details stay beside it, every column of
  its row with its times to the last digit, as text to select, with Copy. `href=` on
  events, intervals, spans and states (a column or a template such as
  `"https://tracing.example/trace/{trace_id}"`) puts a link on it. Escape, its × or a click
  on empty space closes it; `Timeline(card=False)` leaves none.

- **Tooltips from a template**: `tooltip="{request} · {bytes:,} B\n{user}"`, Python's
  format fields, in every layer (a list of columns works as before).
- **Tooltips read better**: the mark's text or lane on top, its time as precise as the view
  tells apart, a bar's duration in the units measures use, and what its color stands for
  with a chip of the color. Numbers are grouped and set right. The first tooltip waits
  0.2 s; from one mark to the next it follows at once.

- **An overview strip** under the lanes once you zoom in: the density of all marks over
  the whole time range, with a window that is the view. Drag the window to pan, an edge to
  zoom, elsewhere to show that range; a click goes there and a double-click shows
  everything. Selected marks show as ticks on it; on the Order scale it marks the long gaps.
  `Timeline(overview="auto" | True | False)`.

- **Callbacks for clicks, hovers and the view**: `plot.on_click(fn)` and
  `plot.on_hover(fn)` call `fn` with a `PointerEvent` (the mark's layer, its table row and
  the row's values, the time and lane under the pointer, the keys held);
  `plot.on_view(fn)` calls `fn` with the `View` when what the plot shows changes. All
  `on_` methods, `on_select` too, return the callback, so they work as decorators. In
  marimo, `anytimeline.marimo.clicked`, `hovered` and `view` give them as state.

- **Show a range of numbers from the legend**: drag across a color bar to show only the
  marks whose number is in that range, at once; a click, a double-click or Escape shows
  them all again, and the arrow keys move the range's ends. `plot.shown` (e.g.
  `{"latency": (100, 500)}`) holds it, synced both ways, and works as `plot.hidden` does:
  every layer colored by that column, saved pages, find and box selection, pictures and
  `describe()`.
- **A search box in the legend** of a color with more than 16 categories: type to find
  the others, then click one to hide it or show only it.
- **The legend's place**: `legend="right" | "top" | "bottom"`; with `True` it goes above the
  plot when the plot is too narrow for a column beside it, instead of over the marks.
  `legend_counts=True` writes each category's count beside its entry. Pictures follow.
- **Point at a legend entry to bring its category forward**: the marks of the other
  categories fade (their text, routes, links, lines and story boxes too) while the pointer
  or the keyboard's focus is on it.
- **Hide categories from the legend**: a click on a color's entry hides its marks at once,
  a double-click (or Alt-click) shows only it, and Space and Alt+Enter do the same from the
  keyboard. The browser does it, so it is instant and works in saved HTML pages too.
  `plot.hidden` (e.g. `{"level": ["info"]}`) holds it, synced both ways; every layer
  colored by that column hides them (trees of bars too), the axis, the lanes and the order
  stay, find and box selection pass over them, pictures leave them out, and `describe()`
  says what is hidden.

## [0.7.0] - 2026-11-28

A better first impression: anytimeline's own color palette, tested contrast in light, dark
and Windows high contrast, a quieter header, text that is never cut off, a finer axis, plots
that describe themselves to screen readers, an empty or loading view that says so, and views
that glide instead of jumping. Also subtitles and captions, `toolbar=`, measures by rule,
and limits on measures. **Every plot with categories looks different**: see New default
colors below for how to get the earlier look back.

### Added

- **Motion**: jumps of the view (zoom to a range, Whole timeline, Previous view, a lane, find
  and step, + and −) glide for 200 ms with an ease-out, keeping in place the point that
  stays in sight; the wheel and drags stay direct and stop a glide. `Timeline(animate=False)`
  cuts, as does a reader's `prefers-reduced-motion`.
- **Time ↔ Order moves the marks**: each event and bar moves from its place on one scale to
  its place on the other (450 ms, ease in and out); plots with more than 200,000 marks, and
  `animate=False` or reduced motion, switch at once.
- **An empty view says so**: "No events between 08:00 and 09:00 on Oct 12, 2026", with
  **Show all** when zoomed in; the marks are called as in the header (tasks, samples).
  **Loading…** shows while levels or windows of a large layer are on their way. Both wait a
  moment before they show, so panning through a gap or a quick answer does not flicker.
- **`plot.describe()`**: the plot describes itself from all its data, in a few sentences
  ("Event chart. 2,256 events on 5 lanes (…) from 08:00 to 09:00 on October 12, 2026.
  Colored by level: info 2,233, error 10, and warning 13. Most events: gateway (793).").
  Screen readers read it with the plot, which is now a figure named by its title, and an
  exported SVG carries it in its `<desc>`; an SVG without a title takes the kind of chart as
  its `<title>`. `Timeline(alt=...)` gives a text of your own instead.
- **Measures by rule**: `plot.measure_each` (each bar's length; `rows=` for some),
  `plot.measure_gaps` (the gaps between marks in each lane or `by=` group; `min=`, `max=`),
  `plot.measure_chain` (A to B to C on one level) and `plot.measure_from` (from one origin to
  each end, a level apart). Each is one note (`MeasureEach`, `MeasureGaps`, `MeasureChain`,
  `MeasureFrom`) worked out again when the data changes; `plot.measured` has a row per
  measure it makes, with `part`. In the plot, its measures are selected one at a time and
  change, move and are removed as the rule. They take the `measure` defaults.
- **`limit=`** on a measure and a rule: a measure longer than it is drawn red (the theme's
  new `--atl-over` color), and `plot.measured` has `over`.
- **`kind=`** on a measure between two samples of one values layer, and on
  `measure_chain`/`measure_from`: `"value"` draws the change as a vertical dimension line
  beside the later sample (`level=` steps it right), `"both"` an L from the earlier sample
  (the time along, the change up), each at its values on the later sample's lane's scale.
  `"time"` (the default) is as before. In the plot such a measure is selected by its label
  and has no Place; `plot.measured` has `kind`. `kind` cannot have a default.

- **`subtitle=` and `caption=`** on `Timeline` and on `gantt`, `story` and
  `compare_traces`: a line under the title, and one under the plot (its source, a note). In
  the plot, in pages, and in PNG and SVG images; `height=` stays the whole plot's. Screen
  readers read them with the plot (`aria-describedby`; in an SVG, `<desc>`).
- **`toolbar=`** on `Timeline`: `True` (the default), `"hover"` (shown while the pointer is
  over the plot or it has the focus), `False` (none, for a plot in a report), or a list of
  the buttons to show (`["pan", "zoom", "home"]`; `anytimeline.types.ToolbarButton` lists
  them). The keys work in every case.
- **Named palettes**: `palette="tab10"` (the colors before this release), `"okabe-ito"`,
  `"petroff10"` and `"anytimeline"`; `anytimeline.types.PaletteName` lists them.

### Changed

- **Contrast in every theme**, tested: text at least 4.5:1 and lines, rings and the
  selection at least 3:1, on the background and the lane bands, light and dark. On light backgrounds
  rows **without a color value** are a darker gray (`#878d94`, 3.3:1 on white; it was 2.3:1
  and nearly vanished), and categories past the palette's colors ("other") a darker one still
  (`#4b525a`), so the two stay apart; on dark both keep their colors. The Display panel's text size steps down to **11 px** (it went to 8;
  `font_size=` still takes 8 and up). In **Windows high contrast** (forced colors) the plot
  takes the system's colors for its background, text, lines and focus, and the data keep
  their own, in the legend too.
- **A finer axis and focus**: a tick at a larger unit's start (midnight, the 1st, January)
  is in the text color and medium weight and the others are muted, in the plot and in
  pictures; the axis draws digits of equal width, so the date pinned at its left does not
  jitter while panning, and tooltips and counts use tabular figures too. The plot reached by
  the keyboard shows a 2 px ring in the accent color; a click still focuses it quietly.
- **Moving a measure**: a drag from a measure's time moves it at once, and a click (or
  right-click) opens its menu. Before, pressing it opened the menu, which then covered the
  lanes it was dragged over, and the first drag did nothing. The menu opens beside the label
  and closes when a drag starts.
- **New default colors.** Categories get anytimeline's own palette instead of matplotlib's
  tab10: eight hues (blue, orange, aqua, yellow, magenta, green, violet, red), each with a
  step for light backgrounds and one for dark ones. The plot picks the step from the
  notebook's theme, and so does `to_svg(theme="dark")`. Neighbors in the order are at least
  8 ΔE apart for colorblind readers, and a test measures this. With more than eight
  categories, colors no longer repeat: the seven most frequent keep theirs and the rest are
  gray. Every plot with categories looks different. To get the earlier look back:
  `set_defaults(events={"palette": "tab10"}, intervals=..., states=..., values=...)`
  (see Colors, symbols and sizes in the docs).
- The theme's accent (a layer in one color, measures, notes) is the palette's blue
  (`#2775d4`, `#3987e5` on dark), and the selection's rings are in the text color instead of
  orange, so they show around marks of any color. The colors of a trace comparison come from
  the palette too: added green, removed red, slower yellow, faster blue.
- **A line across all lanes is red** by default (the theme's `--atl-over`, `#e03131`, dark
  `#ff6b6b`), as a deadline or "today" in a Gantt chart usually is; `color=` still sets it.
  It took the selection's color, which is the text's since the new palette.
- **A quieter header.** Previous view,
  Legend, Display, Export image and Mouse and keys move into a ⋯ menu, each with
  its key; the keys are unchanged. The counts no longer end with the renderer's name (the
  Mouse and keys panel and `plot.dev.perf` have it), and shorten before the toolbar wraps.
  The hint for the active tool shows under the toolbar for a few seconds when the tool
  changes and when the plot first gets the focus, then fades.
- **Text that is never cut off.** A milestone's name goes left of it when it would cross the
  plot's right edge, and is shortened only when it fits on neither side. A month or other
  context label at the axis's right end is shown whole or not at all (no more "Nove"). Text
  shortened with … keeps at least four letters; shorter, it is left out and the tooltip has
  it. Text on a bar is dark or white by its contrast with every color under it, including
  the lighter part past a task's progress (a task not yet started had white text on a pale
  bar). The same in `to_svg`.
- **American spelling** in the documentation, docstrings and messages: color, gray, center,
  labeled. Error messages that said "colour" now say "color"; code that matches on the text
  of an error needs the new word. `"grey"` is still accepted as a color name.

### Fixed

- **A measure made in the plot of data with an order only** (`time=None, order=...`) was
  dropped. It is kept now; there each end is the nearest mark (there are no times to measure
  to), and the label counts the events between. The key `a` says annotations need times.
- **A note the plot cannot keep** (an end that is no mark, a place that is none) is no
  longer dropped without a word, or raised in the kernel's log: the plot shows why.
- **Exported PNGs had no axis, lane names or text** on a screen of normal pixel density: the
  picture is drawn at twice the screen's resolution, and setting the plot back to the
  screen's cleared those before they were copied (retina screens were not affected).

## [0.6.0] - 2026-11-01

More control over measures: put a measure's line where you want it (in its lane, in a band
above or below the lanes, or at a value), move it in the plot with the mouse, its menu or
the keys, and choose its text, label position, ends and extension lines. Levels no longer
change while zooming.

### Added

- **Where a measure goes**: `plot.measure(..., at=...)` puts its line at the top, middle or
  bottom of its lane, on the border under it (`"between"`), in a band above or below the
  lanes (`"header"`, `"footer"`; a band takes room only when used), or at a value on a values
  layer (`at=atl.value(80)`). `level=` keeps it on a level, and `nudge=` moves it a few
  pixels. `lane=` places it also when its ends are marks. `plot.measured` has `at`, `lane`
  and `level`; a measure's Copy as Python writes them.
- **Move a measure in the plot**: drag a selected measure's line to another level, place,
  lane, or into the header or footer band; its menu has Place, Automatic and Edit text; with
  a measure selected, ↑ and ↓ move it a level, 0 puts it back to automatic and Enter edits
  its text. Each change replaces the measure in `plot.notes`. **Show measures** in the
  Display panel hides them all.
- **A measure's text and look**: fields `{rate}`, `{a}`, `{b}` and a column of an end's row
  (`{b.service}`, `{a.start:%H:%M}`), and formats (`{time:ms}`, `{time:s.2}`,
  `{change:+.2f}`, `{events:,}`). `label=` puts the text on, above or below the line, before
  or after it, or only on hover; `ends=` ends the line in arrows, ticks, dots or nothing;
  `extend=` draws the extension lines from the marks, through every lane, or not. The
  measure's menu has a Label row. `set_defaults(measure={...})` sets them for every measure.

### Changed

- **Breaking:** measures stack by their times, not their pixels: zooming and panning no
  longer move one to another level. A label that has no room beside its line shows when the
  measure is hovered or selected, instead of lifting it a level. Measures the top of a lane
  has no room for continue in the header band, and a measure of two times goes there (it was
  drawn over the top lane).

### Fixed

- A measure's extension lines start at the mark it measures: at a bar's own sub-row when bars
  of a lane overlap, and at an event moved aside by `overlap="dodge"`. They started at the
  lane's middle. The tick on the edge a measure would take is on the bar too.

## [0.5.2] - 2026-11-01

An Export menu: copy, download or save the plot as PNG or SVG. And defaults per method,
`plot.update`, an import without the widget, the drawing code once per page
(`html_script`), and toolbar tips that show at once.

### Added

- **An Export menu** in the toolbar (key `e`) replaces the Save as PNG button: Copy image,
  Copy as vector (SVG with a PNG beside it, in Chrome, Edge and VS Code), Download PNG,
  Download SVG, and Save PNG or SVG next to the notebook (Python writes the file and never
  overwrites one). The PNG is the plot as on screen; the SVG is drawn by Python for the same
  view, size, folded lanes and theme. A saved page (`save_html`, `display="html"`) offers the
  PNG entries. See the new how-to "Make images for slides".
- **Defaults per method**: `anytimeline.set_defaults(plot={...}, events={...}, ...)` sets
  arguments for every `Timeline(...)` and `events`, `intervals`, `states`, `values` and
  `spans` call made afterwards; the call's own arguments win. They are checked when set.
  `anytimeline.defaults(...)` sets them inside a `with` block only; `get_defaults()` and
  `reset_defaults()` list and remove them. New how-to "Set defaults, and change a layer".
- **`plot.update(name, **changes)`** calls a layer's method again with its last arguments
  and the changes (also `data=`), keeping the layer's name and place; a lazy table is not
  read again. **`plot.arguments(name)`** gives what a layer was made with.
- **`anytimeline.html_script()`** and **`to_html(full_html=False, script=False)`**: a page
  with many plots carries the drawing code and styles once (put `html_script()` in its
  `<head>` or `<body>`), and each plot only its data, about 250 KB less per plot. A plot
  put in the page later draws after `window.anytimelineEmbed.add()`.

### Changed

- Pictures from Python (`save_image`, `to_svg`) fold lanes as the plot shows them, once it
  was shown; before, as the plot starts.
- `import anytimeline` no longer loads anywidget, ipywidgets or traitlets: pictures, pages,
  the selection and `on_select` work without them (`pip install --no-deps anytimeline numpy
  narwhals` on a server). Showing the widget without anywidget says what to install.
  ipywidgets and traitlets are no longer direct dependencies (anywidget still brings them).
- `on_select` callbacks: one that raises no longer stops the others; its traceback shows in
  the notebook, else in the `anytimeline` log.
- The toolbar's tips show 0.15 s after the pointer comes to a button, and on keyboard
  focus, instead of the browser's own tooltip a second later. A grayed button's tip says why
  it is grayed (Back: no earlier view yet; Home: the whole timeline is shown).
- Ibis tables are tested: they are read once like other lazy tables, and `selected()` gives
  a PyArrow table of the rows drawn. The docs name them with the other tables.

## [0.5.1] - 2026-10-28

ΔY: measures between two samples of a values layer show the change in value. And cleanup:
bins that fade with a selection, faster packing of bars, tests in Firefox and WebKit.

### Added

- **ΔY**: a sample of a values layer is a mark a measure may end at
  (`plot.measure(atl.start(8, "cpu"), atl.start(20, "cpu"))`, or the Measure tool, whose ends
  snap to samples). Between two samples of one layer a measure shows the change in value
  with the time ("1.5 h · Δ −1.19") and a dot on each sample; its tooltip has both values and
  the rate of change, `{change}` in its text is the change, and `plot.measured` has the
  columns `a_value`, `b_value` and `change`.

### Changed

- Bars are packed into sub-rows about three times as fast (0.08 s for a million bars that
  rarely overlap, from 0.33 s); runs of many bars that all overlap take as long as before.
- The browser tests run in Firefox and WebKit too (the scenes, interactions, linked plots
  and pages).

### Removed

- The errors that named the new spelling of what 0.4.0 renamed or removed (`plot.range`,
  `plot.perf`, `plot.observe`, `plot.clear_markers()`, `xscale="sequence"`,
  `selection_mode="none"`, `expand=None`, `states(text=False)`, `label=` of `intervals` and
  `spans`, `labels=`, `stem_shape=` and `label_width=`): they now fail as any unknown name
  or value does. The errors for what 0.5.0 removed stay for a release.

### Fixed

- A selection fades the bins of events too (a layer of many events zoomed out), except the
  bins that hold a selected event, in the plot and in pictures.
- The plot laid itself out inside the browser's resize callback, which Safari reported as
  "ResizeObserver loop completed with undelivered notifications" when the toolbar wrapped.

## [0.5.0] - 2026-10-28

Traces in depth: flame charts, flame graphs of many traces, two traces compared, and traces
from Jaeger and from Chrome's trace format. And measuring: the time from one mark's start or
end to another's, made in Python or in the plot, with all notes in one list.

### Added

- **Measures**: `plot.measure(a, b)` draws the time between two ends as a dimension line
  with the time at its middle (and, on the Order scale, the events between). An end is a
  mark's start or end, `atl.start(row)` or `atl.end(row, layer)` (an `Edge`), or a time, so
  a measure spans a gap, start to start, a bar's own length, or a time to a mark.
  `plot.measured` is a table of them: both times, the time between as a duration, the
  events between, and the mark and side of each end.
- **The Measure tool** (`plot.tool = "measure"`, the ruler in the toolbar): a drag from one
  mark to another measures between their nearest starts or ends (Shift: a free time); a
  double-click measures a bar. The keys `m` (one end, then the other), `M` (the bar under
  the pointer) and `>` `<` (move the second end to the next or previous edge) work with any
  tool. A measure's label shows both times exactly when hovered; clicked, it selects the
  measure, whose ends can then be dragged and which `Delete` removes. Measures made in the
  plot come to Python; a page keeps its own until it is closed, and offers each one as
  Python to copy.
- Connections and annotations take edges too: `plot.connect(atl.start(3), atl.start(4))`
  draws start to start (and end to end, start to end), and
  `plot.annotate(atl.start(3), atl.end(3))` stays on a mark.

- **Flame charts**: `spans(..., layout="flame")` puts the spans on a lane per depth, each
  under the span that called it and named in its bar, so a deep trace stays a few lanes
  high. Spans of one depth that ran at the same time go to sub-rows, each under its parent
  where it can; `group="trace_id"` gives each trace its own lanes.
- **Flame graphs of many traces**: `anytimeline.traces.merge(spans)` adds up the spans of
  one trace or many by their path (the service and name of each span from the root down),
  the heaviest first, with each path's count, total and own (self) time. Plot it with
  `spans(merged, layout="flame")`.
- **Two traces compared**: `compare_traces(before, after)` colors each span of the second
  trace by what changed (added, removed, slower, faster, the same; `threshold=` 10%), with
  the first trace's span behind it and the change in its bar.
  `anytimeline.traces.compare` gives the table behind it.
- `anytimeline.jaeger.read_jaeger`: Jaeger's JSON (the UI's download, the query API), as
  spans and events with the columns of `read_otlp`.
- `anytimeline.chrome.read_chrome`: Chrome's trace event format (DevTools, `chrome://tracing`,
  Perfetto's JSON, PyTorch's profiler, ...): slices as spans, nested on their thread (async
  slices by their id), instants as events, counters as values, and flows as arrows
  (`depends="follows"`).
- `spans(depends=)`: arrows from the spans a span follows, as `intervals(depends=)` draws
  them.

### Changed

- **Breaking: one list of notes.** `plot.notes` holds the annotations, connections and
  measures, in the order they were made, and replaces `plot.annotations`,
  `plot.connections` and `plot.markers` (each now raises an error that says so).
- **Breaking: markers are annotations.** `Marker` and `plot.marker(time, label)` are gone:
  `plot.annotate(time, text=label)` draws the same line across all lanes, in the selection
  color, its label on top (`gantt(today=)` and `schedule(today=)` make one).
- **Breaking:** a `Connection`'s ends are `Edge`s; `(layer, row)` still means that mark's
  end for `a` and its start for `b`, as `plot.connect(3, 4)` still does.
- `spans()` marks the critical path and writes durations by default in a waterfall only
  (`critical_path=` and `durations=` default to `None`); `height=` defaults to 0.6 in a
  waterfall and 0.9 in a flame chart.
- The lanes of a plot with a tree are titled as the tree names them, not as the first
  layer does.
- The OpenTelemetry reference page is now Traces, with every reader, `merge` and
  `compare`.

### Fixed

- The errors for `expand=None`, `xscale="sequence"`, `selection="none"` and
  `states(text=False)` said these were 0.4's spellings; they were 0.3's.

## [0.4.0] - 2026-10-27

Foundations: plots that show where widgets do not, and checks that Python and the browser
agree. The plot as a Python object, with one name per idea: a release that changes code.
Each old spelling raises an error that names the new one, for this release. And levels of
detail: ten million events, samples or bars in a plot that opens at once. And images and
analysis: pictures drawn in Python, the selection in numbers, search, and notes.

### Breaking changes

- **A plot is a Python object, not a widget.** `Timeline` owns the widget that shows it,
  `plot.widget`, made the first time the plot is shown (pages and images need none). Where
  a widget itself is needed, use `plot.widget`:
  `mo.ui.anywidget(plot.widget)` in marimo, `ipywidgets.VBox([a.widget, b.widget])`;
  `plot.widget.observe(fn, "tool")` instead of `plot.observe`.
- A setting set to a value of the wrong kind raises a `TypeError`, a wrong value a
  `ValueError` (was `traitlets.TraitError`).
- `plot.range` is `plot.view`: a `View(start, end, lanes)` of what the plot shows, which can
  also be set (see Added).
- `plot.perf` is `plot.dev.perf`.
- `xscale="sequence"` is `xscale="order"`, the name the toolbar gives it.
- `selection_mode="none"` is `selection_mode=None`; `states(text=False)` is `text=None`.
- `intervals(label=)` is `lane=`: with `parent=`, the column that names each bar's lane;
  `spans(label=)` is `lane=` too (default `"name"`).
- `expand=None` (every level of a tree) is `expand="all"`.
- `events(labels="stems")`, `stem_shape=` and `label_width=` (and `story`'s) are one
  argument, `stems=`: `True`, `"curved"`, or a `Stem(shape, width)`.
- Markers are `Marker(time, label, color)` objects in `plot.markers`, a list to set;
  `clear_markers()` is `plot.markers = []`. `plot.marker(time, label)` still adds one.
- The layer modules are in `anytimeline.layers` (`anytimeline.layers.events`, ...).

### Added

- **Pictures drawn in Python**: `plot.save_image("plot.svg")` and `plot.to_svg()` draw the
  plot as the browser does at that size and view, without a browser: in scripts, tests and
  CI. The SVG holds only shapes, lines and text (no clip paths, filters or images), so
  PowerPoint, Keynote and Google Slides import it as shapes. `.png` through the optional
  `resvg-py` (`pip install 'anytimeline[png]'`). `width=`, `height=`, `view=`,
  `theme="dark"`, `scale=`.
- **The selection in numbers**: while something is selected, a panel counts it in total, by
  color category and by lane, with bars' total and mean duration, events' span and values'
  mean, least and greatest. `plot.summary(layer, rows="selected" | "all")` gives the same as
  a table of the type plotted. `Timeline(summary_panel=False)` hides the panel.
- **Find and step**: `/` or Ctrl/Cmd+F finds text and lane names; Enter and Shift+Enter go
  through the matches, bringing each into sight with a ring and its text. `.` and `,` go to
  the next and previous mark of a lane, over layers; `F` fits the view to it. Python answers
  from every mark (layers sent as levels too); a page searches the marks it holds.
- **Annotations**: `plot.annotate(start, end, text, lane=)` (a band, or a line at one time)
  and `plot.connect(a, b, text)` (an arrow from one mark to another), as `Annotation` and
  `Connection` in `plot.annotations` and `plot.connections`. In the plot, `a` then a drag
  or a click makes a note, `c` on two marks an arrow; both come to Python. They show in
  pages and pictures.
- **Undo for the selection**: Ctrl/Cmd+Z and Shift+Ctrl/Cmd+Z, and
  `plot.undo_selection()` / `plot.redo_selection()`; 50 changes kept in Python.
- **Touch waits for a tap**: before it, a finger scrolls the page; after it, one finger pans
  and two pinch to zoom.
- `tzdata` is a dependency on Windows, for time zones.
- **Levels of detail**: a layer of more than 250,000 events, samples or bars is sent as
  levels. Zoomed out, the browser draws counts per lane and bin (bins a factor of 4 apart):
  events as bars from a bin's first to its last event, as tall as it has events, in its most
  frequent color; values from each bin's first, lowest, highest and last sample (spikes and
  gaps stay); bars shorter than a bin merged into a band per lane and bin, as opaque as they
  fill it. Zoomed in, Python sends the marks there (at most 200,000 in view), drawn as any
  layer's. The Order scale has levels of its own. For 10,000,000 events on 100 lanes, the
  browser gets 1.3 MB first instead of 280 MB.
- A bin's tooltip: its count, its range, and its events per color category (from Python).
  `importance=` picks the event that shows a bin.
- Selecting works on bins (a box, or a click on a bin with the Select tool or Shift), and
  the selected events are marked over the bins.
- A page of a plot with levels (`save_html`, `display="html"`) holds every event up to 20 MB,
  else the levels alone.
- In marimo, buffers of 64 KB or more come to the browser as files (binary, over HTTP)
  instead of in messages; if a file cannot be fetched, as messages.
- `scripts/bench_levels.py`: build time, first-frame size and window times of a plot of
  many events, samples or bars.
- **HTML in the notebook**: `Timeline(display="html")` shows the plot as HTML with its data
  in the output, so a saved, exported (nbconvert, Quarto) or shared notebook shows it without
  a kernel. Zoom, pan, hover, Time / Order, folding, full screen and linking work there.
  Where scripts do not run (an untrusted notebook in JupyterLab, GitHub) the output says so.
  In marimo the plot is shown as a page in a frame, which `marimo export html` keeps.
- `Timeline.to_html()`: the page `save_html` writes, as text; `to_html(full_html=False)`: an
  element for a page of your own, any number per page.
- `Timeline.selected(layer)`: the selected rows as a table of the type plotted (pandas keeps
  its index).
- `anytimeline.marimo.selection(plot)`: the selection as marimo state, so a cell runs again on
  a selection and not on every pan, tool or text size.
- **States**: the tooltip lists every lane's state at the pointer's time, and follows the
  pointer.
- **Warnings for times that look wrong**: datetimes all in January 1970 (epoch numbers read
  in a too fine unit), and plain numbers that look like seconds, milliseconds, microseconds
  or nanoseconds since the epoch. An `end` column of durations says to pass `duration=`.
- A text repr: `Timeline(events: 2,256 events; cpu: 1,810 samples)`.
- `plot.view = View(start, end, lanes=["db"])` shows a time range and brings a lane to the
  top, unfolding the lanes it is under; `other.view = plot.view` shows the same in another
  plot, and `plot.view = None` the whole timeline from the top.
- Plots copy (`copy.copy`, `copy.deepcopy`) and pickle: a plot of its own, without the
  widget, links and callbacks.
- `anytimeline.types`: the options of arguments as `Literal` types (`Tool`, `XScale`,
  `LaneSort`, ...), for your own functions; editors complete them and type checkers catch a
  misspelled one.
- `tooltip=` takes one column name as well as a list.
- `plot.dev.benchmark(frames)` times frames in the browser; the result comes in
  `plot.dev.perf`.
- Python 3.15 (tested on 3.12 to 3.15).

### Changed

- Building a plot of millions of rows is faster: sorting by lane and time (no
  `np.lexsort`), missing values found in NumPy, color categories in one pass, and a values
  layer's range per lane without comparing every lane name. 10,000,000 events: 6.5 s
  (13 s before); 10,000,000 samples: 2.4 s (16 s).
- A lazy table (Polars LazyFrame, DuckDB relation) is read once with only the columns its
  layer uses, not every column.
- A widget's plain-text output (what a notebook without the widget shows) says how to show
  the plot as HTML.

### Fixed

- Month and day ticks across a new year counted on from the old year's months ("Oct, Nov,
  Dec, Oct").
- Values layers no longer send an order buffer the browser does not use.
- A flaky browser test of the Display panel waits for the marks to change.

### Development

- Twins: Python's ports of the browser's time axis, level choice, dodging and stem layout
  (for pictures) are tested against the browser's code on the same cases
  (`tests/fixtures/twins.json`, written by `UPDATE_TWINS=1 npm test`).
- The spec Python sends is checked against a JSON Schema generated from the browser's types,
  for a plot of every kind; random plots (Hypothesis) and every kind of table (dict, Polars,
  PyArrow, pandas with NumPy, nullable and Arrow dtypes, DuckDB, with missing values) are
  tested for the same spec and the same selection.
- `scripts/check.py` runs CI's Linux jobs locally; CI runs the Python tests on Windows too.
- Each layer kind is a module of `anytimeline.layers` (reading the table, its layout,
  picking); `widget.py` is only the protocol with the browser, `page.py` the HTML, and
  `scene.py` lays the layers out together.
- The browser's view is split into modules (folding, rendering, drawing, picking, input),
  with no change in what it does.

## [0.3.0] - 2026-10-12

Story timelines: for a few dozen events whose text matters.

### Added

- **Story timelines**: `story(data, text)` and `events(..., labels="stems")` put each event's
  text in a box above or below its lane's line, joined by a stem; the boxes take as many
  levels as they need so none overlap, at every zoom (the more important first). For an
  incident, a release history, a project's history.
- No stem passes behind a box: each stem keeps a corridor through the levels it crosses
  (after labella.js's stubs), and boxes are placed so they do not cover their neighbors'
  stems. Events whose boxes do not fit are counted in badges ("+4") that zoom in when clicked.
- `stem_shape="curved"`: boxes may move aside, their stems bending near the line.
- `label_width=`: long titles wrap onto two lines within the box width (16 × the text size by
  default).
- The boxes' look: stems in the event's color, tinted boxes with a soft shadow, the time in
  the event's color.
- `Timeline(lane_names=False)`: a plot without the column of lane names.
- `synthetic.incident()`: the timeline of an incident, for examples.
- Text templates format datetime columns: `"{time:%H:%M}"`.

## [0.2.0] - 2026-10-11

### Changed

- **Dodging uses the lane's height.** Events that would overlap are spread over sub-rows as far
  apart as the lane allows: a mark and a pixel apart when there is room, so marks no longer
  overlap; closer (down to 0.6 of a mark) only when the rows do not fit otherwise, with a
  margin at the lane's edges and up to 101 sub-rows. In full screen a burst of events now
  spreads out instead of overlapping; plots of normal size look as before.
- The toolbar's text-size button became the **Display** panel: text size, mark size and
  spreading on or off.

### Added

- `Timeline(mark_scale=)`: event marks smaller or larger (0.25 to 4 times the layers' sizes),
  also in the Display panel.
- `Timeline(dodge=)`: spread overlapping events, or draw every event on its lane's line; also
  in the Display panel and the key `d`.
- Example notebooks for every kind of chart: Gantt charts, traces, states and values, groups
  and linked plots, sharing.

### Fixed

- The README's link to the architecture notes (not in the package); it now points to the
  documentation's explanation of how the plot is drawn.

## [0.1.0] - 2026-10-11

The first release: interactive timeline charts for Jupyter, VS Code and marimo notebooks,
drawn with WebGPU, WebGL2 or Canvas 2D.

### Added

- **Event charts** (`Timeline.events`): a mark per event on lanes, colored, shaped and sized
  by columns; overlapping events spread out; routes join the events of a group; labels and
  tooltips. Time can be datetimes in any time zone and century, durations from nanoseconds,
  or plain numbers; the **Order** scale spaces events by the order they happened in.
- **Intervals and Gantt charts** (`Timeline.intervals`, `gantt`): bars from a start to an end,
  packed per lane, with milestones, open bars, progress, dependency arrows and markers.
- **Traces** (`Timeline.spans`, `anytimeline.otel.read_otlp`): spans as a waterfall that folds,
  with each span's duration and the critical path; OpenTelemetry OTLP/JSON reader.
- **States and values** (`Timeline.states`, `Timeline.values`): what state a lane was in, and
  a number over time as a line, area or steps behind the events.
- **Groups** (`group=` on every layer): hosts, days or runs as groups of lanes in one plot;
  `Timeline(align="start")` compares groups from their start.
- **Linked plots** (`Timeline.link`): separate plots that zoom and pan together.
- **Sharing**: `save_html` (one file that works without Python), Save as PNG in the toolbar
  and `Timeline.save_png`.
- Toolbar with Pan, Zoom and Select tools, Time / Order, Back and Home, legend, text size and
  full screen; selections come back to Python as rows of your tables; light and dark themes
  that follow the notebook.
- Synthetic example data (`anytimeline.synthetic`) and documentation with live examples.

[0.11.0]: https://github.com/mluttikh/anytimeline/releases/tag/v0.11.0
[0.10.1]: https://github.com/mluttikh/anytimeline/releases/tag/v0.10.1
[0.10.0]: https://github.com/mluttikh/anytimeline/releases/tag/v0.10.0
[0.9.0]: https://github.com/mluttikh/anytimeline/releases/tag/v0.9.0
[0.8.0]: https://github.com/mluttikh/anytimeline/releases/tag/v0.8.0
[0.7.0]: https://github.com/mluttikh/anytimeline/releases/tag/v0.7.0
[0.6.0]: https://github.com/mluttikh/anytimeline/releases/tag/v0.6.0
[0.5.2]: https://github.com/mluttikh/anytimeline/releases/tag/v0.5.2
[0.5.1]: https://github.com/mluttikh/anytimeline/releases/tag/v0.5.1
[0.5.0]: https://github.com/mluttikh/anytimeline/releases/tag/v0.5.0
[0.4.0]: https://github.com/mluttikh/anytimeline/releases/tag/v0.4.0
[0.3.0]: https://github.com/mluttikh/anytimeline/releases/tag/v0.3.0
[0.2.0]: https://github.com/mluttikh/anytimeline/releases/tag/v0.2.0
[0.1.0]: https://github.com/mluttikh/anytimeline/releases/tag/v0.1.0
