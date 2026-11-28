# 0004: Story timelines: text in boxes on stems, and badges

- Status: **accepted and implemented** in 0.3.0, 12 October 2026. Recorded afterwards (0.4).
- Changes: `story()`, `events(labels="stems")`, `stem_shape=`, `label_width=`,
  `Timeline(lane_names=False)`.

## Context

For a few dozen events whose text matters (an incident, a release history) labels beside
the marks are skipped where they would overlap, which is where the story is densest. The
usual remedy in timeline tools, boxes on levels joined to their events by stems, fails in
two ways: a stem passes behind another box, so it is unclear which event a box belongs to;
and when the boxes do not fit, events silently lose their text.

## Decision

- **No stem passes behind a box.** Each stem keeps a corridor through the levels it crosses
  (after labella.js's stubs), and boxes are placed so they do not cover their neighbors'
  stems.
- **What does not fit is counted, not dropped**: a badge ("+4") stands for the events whose
  boxes did not fit at this zoom; a click zooms in on them. `importance=` decides which boxes
  are placed first.
- **Straight by default, curved on request**: a box over its event reads best;
  `stem_shape="curved"` lets boxes move aside, their stems bending near the line, when
  crowding matters more than straight lines.
- Boxes wrap long titles onto two lines within `label_width` (16 × the text size); the full
  text is in the tooltip.
- A story is an events layer with `labels="stems"`, so it combines with any other layer.

## Consequences

- A lane too small for one level of boxes shows its text beside the events.
- The Order scale gives the boxes more room where much happened in little time.
