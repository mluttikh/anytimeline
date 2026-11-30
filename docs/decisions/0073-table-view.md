# 0073: The marks as a table

- Status: **accepted**, 30 November 2026. R24 of the experience report (stage 4): "'Show as
  table' in the menu: the marks in view, or the selection, as a sortable HTML table under
  the plot, capped at a few hundred rows with a count."

## Decision

- **"Show as table" in the ⋯ menu** (a checkbox item), between Display and Export. The
  table opens under the plot, inside it (its theme, its full screen), and focus goes to
  it; **Close** gives the focus back to the plot. No key: the menu is reached by keyboard.
- **Which marks**: the selection when there is one (as `plot.selected()`), else the marks
  in the time range shown, in the lanes shown (not folded away), without what the legend
  hides. Events and bars; samples (values layers) are lines, not rows. It follows the
  view, the selection and what is hidden, 250 ms after they stop changing.
- **At most 500 rows** (`TABLE_ROWS`, twinned with Python), in time order, and a count of
  all ("500 of 2 256 marks in the time range shown"). Selected marks the browser does not
  hold (a window's) are counted, with "zoom in on them"; a layer drawn as bins is named,
  to zoom in on.
- **Columns**: a tooltip's rows, exact (`markRows`), so the table says what the plot says;
  then, per layer, one question for the rows listed: in a notebook Python answers every
  column of each row, as the card ([0048](0048-card.md)) has them (`{"type": "rows"}`);
  a saved page answers the tooltip's columns saved with it. A column the tooltip has
  already is not repeated. The title becomes "text" (or the lane's name when the mark has
  no text of its own).
- **Sorting**: a click on a column's name (a button in its header, `aria-sort` on it);
  again for the other way. Times, starts, ends, lengths and numbers sort by their values,
  the rest as text with numbers in it.
- **A click on a row** shows its mark (its ring, the view glides there), as a found mark
  does. Rows are not Tab stops: 500 of them would be a wall; the table's own navigation in
  a screen reader reads them.
- **Copy** copies the rows as shown, tab-separated with the columns' names first, for a
  spreadsheet.
