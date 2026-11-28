# 0001: Tools in a toolbar: Pan, Zoom, Select

- Status: **accepted and implemented**, 11 October 2026; amended the same day: Time and
  Order are icons, and a text-size control (Aa) joins the toolbar (see the end).
- Changes: replaces the first version's gestures (a click always selected, Shift-drag drew
  a selection box, a double-click selected and reset). Adds `Timeline.tool`, the toolbar,
  the hint line, the view history, the Mouse and keys panel.

## Context

In version 0.1 a plain click selected an event, so a click to focus the plot, or a stray
click while panning, replaced the selection. Box selection was reachable only through a
hidden Shift-drag, and the first click of a double-click (reset) also selected.

## Decision

Three rules: **navigating never selects and selecting never navigates**,
**the default tool cannot change the selection by accident**, and **the active tool shows**
(a pressed button, the cursor, the hint line).

| | Pan (default) | Zoom | Select |
| --- | --- | --- | --- |
| Drag | pan time and scroll lanes | zoom to the time range | select the events in a box (time × lanes) |
| Shift + drag | zoom to a time range | same | add what is in the box |
| Click | nothing | zoom in 2× at the pointer | select the event (a miss changes nothing) |
| Shift/Ctrl/⌘ + click | add or remove the event | — | add or remove the event |
| Alt + click | remove the event | zoom out 2× | remove the event |
| Alt + drag | — | — | remove what is in the box |
| Double-click | the whole timeline | — | — |

In every tool: holding Space pans; the wheel zooms time (after a click into the plot, in
full screen, or with Ctrl/⌘), Shift+wheel scrolls lanes; a **drag on the time axis** zooms to
that range (with Select: selects that range over all lanes).

- **Zoom is in time only.** A timeline's two axes are not alike: time is continuous and
  zoomable, lanes are rows. A zoom box is a band over all lanes (drawn in the text color,
  with the length of the range), not a rectangle.
- **No lasso.** Lanes are discrete rows, so a box of time × lanes covers what a lasso would.
- **Select only when something can be selected**: with `selection_mode="none"` the Select
  tool is not offered.
- A box under 8 px is a click.

### Toolbar

One row of icons on the header's right: Pan · Zoom · Select | Time · Order | Back · Home |
Clear (only while something is selected) | Legend | Full screen | Mouse and keys. The icons
(`core/icons.ts`) each have an `aria-label` and a
tooltip with its key. A narrow plot wraps the toolbar to a second row rather than hiding
buttons. The **hint line** beside the counts says what a drag does with the active tool; it
is the first thing to shrink (with an ellipsis) when the header gets narrow.

### Keys

`p` `z` `s` tools · `t` Time / Order · `0` or Home: whole timeline · Backspace: previous
view · `+` `−` zoom · ← → pan · ↑ ↓ scroll lanes · `l` legend · `f` full screen · `?` help ·
Esc: cancel a box, else clear the selection · Space (held): pan. Handled keys stop there, so
JupyterLab's command-mode shortcuts do not also fire.

### View history

Back (Backspace, ↶) returns to the previous view, up to 20. A step is remembered before a zoom
box, a zoom click, Home, `zoom_to`, a pan drag, keyboard zooms and the first wheel event of a
burst (events less than 500 ms apart). Views of the other scale (Time / Order) are skipped.

### Python

`Timeline.tool` (`"pan"`, `"zoom"`, `"select"`, synced both ways) and `Timeline(tool=...)`.
Gestures still reach Python through `_pick` (click, box, clear), unchanged.

## Amendment: icons for Time and Order, and the text size

- **Time and Order** are icons, like the other buttons: event ticks on an axis, with gaps
  that grow (Time: events at their time) or evenly spaced (Order). Chosen from four
  candidate pairs drawn at toolbar size: dots on a line merged into blobs at 16 px, ticks
  with symmetric gaps read as a pause button, ticks of varied heights as a bar chart, and a
  clock for Time had no matching picture for Order.
- **Text size**: `Timeline(font_size=12)` (8 to 24 px, synced both ways) sets the size of all text: lane names at that size; the time axis, event
  labels and gap labels 1 px smaller; header, legend, tooltip and help through the CSS
  variable `--atl-font-size`. The axis grows with it (44 px at 12 px text), ticks keep their
  labels apart at any size, and lanes are at least 1.5 × the text size. In the plot: the Aa
  button opens − size + and Reset.
- Axis labels are shown whole: at the plot's edges a label moves inward as long as it still
  covers its tick (the first version cut "08:00" in half at the left edge).

## Consequences

- A plain click in Pan no longer selects: selecting is a Shift/Ctrl/⌘-click, or the Select
  tool. The notebook-connection test now selects with the Select tool.
- Tests: `interaction.spec.ts` covers each tool, the axis drag, Back, Clear, Esc, the
  legend switch, help, and a tool set from Python.
