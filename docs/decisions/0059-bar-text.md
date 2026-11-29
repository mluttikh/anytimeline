# 0059: Where a bar's text goes

- Status: **accepted**, 29 November 2026. R18 of the experience report (stage 3), part 1:
  "`label=` options for where a bar's text goes: inside, left, right, above".

## R18 in parts

R18 gathers what the layers should say alike. `text=` already takes a template in every
layer, and `href=` came with the pinned card ([0048](0048-card.md)). What is left,
a pull request each:

1. **`label=` for bars** (this one).
2. **`pattern=` for bars**, hatched or dotted, for print and as a second cue beside
   color; with it the status palette (up, degraded, down; done, active, late) that
   [0052](0052-theme-palettes-and-bars.md) moved here, its worst state patterned.
3. **`icon=` for events**: a few named glyphs (flag, warning, deploy, person) beside the
   geometric symbols.
4. **`image=` for story boxes.**
5. **`plot.code()`**: the Python that makes the plot as it is now.

## Decision

- **`intervals(label=)`**, also `spans()` and `gantt()`: `"inside"`, `"left"`,
  `"right"`, `"above"` or `"auto"`. The name is the measures' (`measure(label=)` says where
  a measure's text goes), and the values are places, not a style.
- **`"inside"` stays the default.** It is what bars did; a Gantt chart's text in its bars
  is the usual look, and every picture and screenshot made so far stays as it was.
- **`"auto"`**: in the bar when the whole text fits, else right of it when the whole text
  fits before the next bar of its sub-row (or the plot's edge), else in the bar cut. A
  text is never cut beside a bar in "auto": cut, it reads better where it belongs.
- **Beside and above stop at the neighbors.** Text right of a bar ends before the next bar
  of the same sub-row starts; left of a bar, after the previous one ends; above a bar,
  where the next one starts. Bars of other sub-rows and lanes are not looked at: text
  beside a bar is on the bar's own line.
- **"above" needs room**: the free height over the bar (to its row's top, or to the bar of
  the sub-row above) at least the text's size + 2 px. Default bars (0.7 of a lane) seldom
  have it; lower bars (`height=0.5`) or taller lanes (`Lanes`) do. Without room, and
  wherever a place has none, the text goes in the bar ("inside").
- **Text outside a bar** is in the plot's text color with a halo of the background, as a
  milestone's; inside, dark or white by the bar's color, as before.
- **Durations** (`durations=True`) follow a text written right of its bar.
- **Milestones**: their text stays beside the diamond; `"left"` tries the left first.
- **One function, twinned**: `placeBarText` (bars.ts) and `place_bar_text` (image.py)
  decide the place from the bar, its neighbors and the room; the twins fixture holds
  random bars and every place, so the plot and pictures agree.
