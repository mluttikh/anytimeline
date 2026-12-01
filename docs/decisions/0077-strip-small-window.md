# 0077: The overview strip's window when zoomed in far

- Status: **accepted**, 1 December 2026. Found by hand after 0.10.1: zoomed in far, the
  strip's window was hard to move and to resize. Follows the strip ([0046](0046-overview-strip.md)).

## Problem

The window was drawn at least 6 px wide, and each edge took 6 px on both sides of it. A
window that narrow was all right edge: a press anywhere on it resized instead of moving,
and its left edge could not be taken at all. Once taken, an edge moved by the strip's px,
and a px of the strip can be hundreds of views: the first px of a drag zoomed out by that
much.

## Decision

- **A window drawn 16 px wide at least**, around the view's middle: wide enough to find
  and to hit.
- **Its middle always moves it.** Inside the window an edge takes at most a quarter of its
  width (6 px when it is 24 px wide or more, as before); the rest of each edge's reach is
  outside it, 6 px (12 px for a finger).
- **Grips show where the edges are taken**: inside the edges as before when the window is
  24 px or wider, beside it (outside) when narrower.
- **An edge zooms by steps where the view is narrower than the window drawn**: each 16 px
  of drag multiplies or divides the span by e, the other edge kept. As wide as the window
  drawn or wider, the edge follows the pointer as before. The two meet at 16 px at the same
  rate, so a drag is one motion with no jump, and a drag back returns to where it started.
  An edge stops at the smallest span the view may show (`zoom_max`, the axis's limit),
  the other edge kept.
- The wheel over the strip already zooms around the view's middle; the help and the zoom
  how-to now say so.

## Not done

- **A magnified strip** (a second, zoomed strip around the window): more to draw and to
  learn, for what the steps and the wheel do.
- **Drawing the window at its true width with handles outside**: a window narrower than a
  px cannot be seen; a wider one drawn around the view's middle reads as "here".
