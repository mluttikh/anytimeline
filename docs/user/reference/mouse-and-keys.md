# Mouse and keys

Press **?** in a plot to see this list there. Keys work while the plot has focus (after a
click into it). The [cheat sheet](cheat-sheet.md) has the ones used most on one page.

## Tools

The toolbar's first four buttons choose what a drag does (the hint under the toolbar says
it for a few seconds when the tool changes); `plot.tool` sets it from Python.

| | Pan (default) | Zoom | Select | Measure |
| --- | --- | --- | --- | --- |
| Drag | move through time and lanes | zoom to the time range | select the events in a box | measure from one mark's start or end to another's |
| Shift + drag | zoom to a time range | the same | add what is in the box | measure to or from a free time |
| Click | nothing | zoom in 2× | select the event | nothing |
| Shift / Ctrl / ⌘ + click | add or remove the event | — | add or remove the event | — |
| Alt + click | remove the event | zoom out 2× | remove the event | — |
| Alt + drag | — | — | remove what is in the box | — |
| Double-click | the whole timeline | — | — | measure the bar's length |

Select is offered while something can be selected (`selection_mode` is not `"none"`) and a
notebook is running.

## Every tool

| Gesture | Effect |
| --- | --- |
| Wheel | zoom time (after a click into the plot, in full screen, or with Ctrl/⌘) |
| Shift + wheel | scroll the lanes |
| Hold Space + drag | pan |
| Drag on the time axis | zoom to that range (with Select: select that range in all lanes) |
| Double-click on the time axis | zoom to the interval between its two ticks there (08:10 to 08:20); Back undoes it |
| Click the axis' date (its row of dates) | type a range to go to: `14:00 to 14:30`, `last 2 h`, `Oct 12`, `all` |
| Hover | the event's details |
| Click a legend entry | hide its marks; again to show them (Alt + click or double-click: only that category) |
| Hover a measure's time | both ends' times, and the time between exactly |
| Click (or right-click) a measure's time | select it, with its menu beside it: its place, back to automatic, its text, remove (a rule's measure: the rule's place and text, remove the rule) |
| Drag a measure's time | move it at once to another level, place or lane, or into the band above or below the lanes (no menu in the way) |
| Drag a selected measure's end | to another mark's start or end |
| Drag a selected measure's line | as its time: to another level, place, lane or band |

## Lanes

| Gesture | Effect |
| --- | --- |
| Right-click a lane (its name or its row; a long press on a touch screen) | its menu: pin it to the top (or unpin it), hide it, or show the lanes hidden again |
| Click a pinned lane's pin | unpin it |
| Click "2 hidden" in the header | show the lanes hidden again |

See [pin lanes](../how-to/lanes.md#pin-lanes-to-the-top) and
[hide lanes](../how-to/lanes.md#hide-lanes).

## Lanes in a tree

For spans ([`spans`](../how-to/traces.md)) and tasks with sub-tasks (`parent=`):

| Gesture | Effect |
| --- | --- |
| Click a name with a triangle | fold or unfold the lanes under it |
| Alt + click a name | the same, with every level under it |
| Double-click a name | zoom to it and everything under it |
| <kbd>[</kbd> <kbd>]</kbd> | fold all, unfold all |

## Keys

| Key | Effect |
| --- | --- |
| <kbd>p</kbd> <kbd>z</kbd> <kbd>s</kbd> | Pan, Zoom, Select |
| <kbd>t</kbd> | Time / Order |
| <kbd>0</kbd> or <kbd>Home</kbd> | the whole timeline (<kbd>0</kbd> with a measure selected: put it back where the layout would) |
| <kbd>Backspace</kbd> | the previous view |
| <kbd>+</kbd> <kbd>−</kbd> | zoom in, out |
| <kbd>←</kbd> <kbd>→</kbd> | move through time |
| <kbd>↑</kbd> <kbd>↓</kbd> | scroll the lanes (with a measure selected: move it a level up, down) |
| <kbd>Enter</kbd> | with a measure selected: edit its text |
| <kbd>d</kbd> | spread overlapping events, or draw them on the lane's line |
| <kbd>l</kbd> | show or hide the legend |
| <kbd>f</kbd> | full screen |
| <kbd>g</kbd> | go to a range you type: `14:00 to 14:30`, `last 2 h`, `Oct 12`, `all` (also a click on the axis' date) |
| <kbd>/</kbd> or <kbd>Ctrl</kbd>/<kbd>⌘</kbd> <kbd>F</kbd> | find text and lanes; <kbd>Enter</kbd>, <kbd>Shift</kbd> <kbd>Enter</kbd>: the next, the previous match. `lane:` and a part of names: only those lanes show; <kbd>Enter</kbd> hides the others |
| <kbd>.</kbd> <kbd>,</kbd> | the next, the previous mark of the lane |
| <kbd>F</kbd> | fit the view to that mark |
| <kbd>a</kbd> | annotate: then drag over a time range, or click a time, and type its text |
| <kbd>c</kbd> | on a mark, then on another: an arrow between them |
| <kbd>m</kbd> | at one end, then at the other: measure the time between (an end snaps to a mark's start or end near the pointer) |
| <kbd>M</kbd> | on a bar: measure its length |
| <kbd>&gt;</kbd> <kbd>&lt;</kbd> | move the selected (else the newest) measure's second end to the next, the previous edge in its lane |
| <kbd>Delete</kbd> | remove the selected measure |
| <kbd>Ctrl</kbd>/<kbd>⌘</kbd> <kbd>Z</kbd> | undo a change of the selection (with <kbd>Shift</kbd>: redo) |
| <kbd>e</kbd> | the Export menu: copy, download or save an image (<kbd>↑</kbd> <kbd>↓</kbd> move through it, <kbd>Esc</kbd> closes it) |
| <kbd>?</kbd> | this list |
| <kbd>Tab</kbd> | from the plot to its marks (see [Marks by keyboard](#marks-by-keyboard)), the toolbar, then the legend's entries: one stop each |
| <kbd>Esc</kbd> | cancel a box being drawn or a measure being made, unselect a measure, close the search box, drop the mark found, else clear the selection; in full screen, leave it |

See [Summarize, find, measure and annotate](../how-to/explore.md).

## Marks by keyboard

The plot's marks are a stop of <kbd>Tab</kbd> of their own, right after the plot, where
the arrows move through them as a tree: the plot, its groups (with `group=`), their lanes,
and each lane's marks. A ring shows where the keyboard is, and a mark shows its tooltip as
under the pointer.

| Key | Effect |
| --- | --- |
| <kbd>↓</kbd> | in: from the plot to the groups and lanes (the first in sight), from a group to its lanes (unfolding it), from a lane to its marks (the first from the view's left edge) |
| <kbd>↑</kbd> | out: from a mark to its lane, from a lane to its group, then to the plot |
| <kbd>←</kbd> <kbd>→</kbd> | the previous, the next group, lane or mark in the lane |
| <kbd>Home</kbd> <kbd>End</kbd> | the first, the last of them |
| <kbd>Enter</kbd> | on a mark: select it (<kbd>Shift</kbd> <kbd>Enter</kbd>: add it or take it out); elsewhere as <kbd>↓</kbd> |
| <kbd>Space</kbd> | fold or unfold the group or lane in focus |
| <kbd>Shift</kbd> <kbd>F10</kbd> (or the context-menu key) | the menu of the lane in focus (of the mark's lane): pin it, hide it |
| <kbd>Esc</kbd> | back to the plot, where the arrows pan |

A screen reader says each place as the keyboard comes to it: the plot's title and counts
("Requests through services, 2 256 events, 5 lanes"), a group or a lane with its marks and
its place among the others ("auth, 400 events, 2 of 5"; "web-1, group, 5 lanes, 5 602
events, open, 1 of 2"), and a mark as its tooltip shows it, with its place in the lane
("time 08:00:10, level info, event received, 1 of 793"). Messages such as "No later mark in
this lane" are said too.

The lanes of a tree of spans are read as they show, top to bottom; fold and unfold them
with <kbd>Space</kbd>. The plot's other keys work here too: <kbd>t</kbd>, <kbd>f</kbd>,
<kbd>m</kbd> on the mark in focus, and so on. <kbd>Tab</kbd> comes back to where the
keyboard was.

## Touch

A plot waits for a tap: before it, a finger scrolls the page. After it, one finger pans and
two pinch to zoom, until you tap outside the plot.

## The toolbar

From left to right: Pan, Zoom, Select, Measure · Time, Order · the whole timeline · Clear
the selection (while there is one) · Full screen (f) · ⋯. When the plot is narrow, the counts beside the title shorten
before the toolbar wraps to a second row.

The ⋯ menu holds the rest, each with its key: Previous view (Backspace) · Legend (l) ·
Display (text size, mark size, spreading, measures shown) · Show as table (the marks
listed under the plot; see [the marks as a table](../how-to/explore.md#the-marks-as-a-table)) · Export image (e: copy, download
or save an image; see [Make images for slides](../how-to/images.md)) · Mouse and keys (?). Arrow keys move through it, Esc closes it. The Mouse and keys panel
also names what draws the plot (WebGPU, WebGL2 or Canvas 2D); `plot.dev.perf` has it in
Python.

Each button's tip (its name, key and gestures) shows when the pointer rests on it for a
moment, or when it gets the keyboard's focus. A grayed button's tip says why it is grayed.

From the keyboard the toolbar is one stop of <kbd>Tab</kbd>: the arrows <kbd>←</kbd>
<kbd>→</kbd> move between its buttons, <kbd>Home</kbd> and <kbd>End</kbd> go to the first
and the last, and <kbd>Enter</kbd> or <kbd>Space</kbd> presses one. <kbd>↓</kbd> on ⋯ opens
its menu. The next <kbd>Tab</kbd> goes to the legend, whose entries are one stop too: the
arrows move between them, <kbd>Space</kbd> hides or shows one, <kbd>Alt</kbd>
<kbd>Enter</kbd> shows only it. Tab comes back to the button or entry last in focus. The
plot's keys work from the toolbar and the legend as well.

`Timeline(toolbar=...)` chooses the toolbar: `True` (the default), `"hover"` (shown while the
pointer is over the plot or it has the focus), `False` (none), or a list of the buttons to
show:

```python
Timeline(toolbar=["pan", "zoom", "home"])  # "select", "measure", "scale" (Time and Order),
                                           # "clear", "fullscreen", "menu" (⋯)
```

The keys work in every case, and their menus (such as the Export menu, ++e++) open where
the ⋯ button would be.
