# 0043: A search box in a legend of many categories

- Status: **implemented**, 28 November 2026 (branch `legend-search`). R8 of the experience
  report (stage 2), its fourth part: "With many categories, a search field in the legend
  instead of '+ 12 more'."
- Changes: `legend.ts` (`searchBox`, `matches`, rows made per search; `LegendOptions.hidden`
  is read when rows are made, `changed`), `view.ts`, `widget.css`
  (`.atl-legend-search`); scene `many_categories`; test in `interaction.spec.ts`.

## Decision

- **Kept "+N more", added a box**: a color with more than 16 categories (`MAX_ITEMS`) lists
  the first 16, then how many more, as before; a search box under its title lists the
  first 16 that match (any part of the name, any case), "No match" for none. Escape empties
  it. A list that scrolls through all of them was the other choice; it makes thousands of
  rows, and finding one by name is what a long list is for.
- **Rows are made per search**, so a legend of thousands of categories costs 16 rows. What
  is hidden is read when a row is made (a getter, not the set at build time), so an entry
  hidden earlier shows struck through when a search brings it back.
- **The box's keys are its own**: typing `l` writes an l, it does not hide the legend.
- **The legend's size can change with a search**: the view lays out again (a column's
  width, a band's height).
- Pictures (`to_svg`, the PNG export) list the first 16 and "+N more"; the box is not drawn.
