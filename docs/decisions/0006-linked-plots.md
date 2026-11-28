# 0006: Linked plots, in the browser

- Status: **accepted and implemented** in 0.1.0. Recorded afterwards (0.4).
- Changes: `Timeline.link`, `unlink`, `linked`; the synced `_link`.

## Context

Plots in different cells of a notebook, or side by side in a dashboard, show the same period
from different sources (a trace and the metrics). Linking them through Python (observe one
plot's range, set the others') would lag by a kernel round trip per frame, and would not work
in a saved page or the documentation, where there is no kernel.

## Decision

- **Linking is the browser's.** Python only puts plots in a group (`_link: {group, align}`);
  views register in a map on `globalThis`, so plots of separately loaded bundles (each
  notebook output its own, a saved page, the docs) find each other.
- A move sends the time range in the sender's base; each other view converts it into its own
  (another origin or unit, through BigInt nanoseconds; `align="start"`: from each plot's first
  time) and fits its camera without passing the move on.
- The pointer's time shows as a dashed line in all; the group's plots take the widest lane
  names and legend, so their time axes line up when stacked.

## Consequences

- Works in notebooks, in pages from `save_html`, in notebook outputs shown as HTML
  ([0007](0007-sharing.md)) and in the docs, without Python.
- A view that leaves the page (an output cleared or replaced) must leave its group: the
  standalone code destroys the views of hosts no longer in the page.
