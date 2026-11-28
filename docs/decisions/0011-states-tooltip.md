# 0011: A states tooltip shows every lane at the pointer's time

- Status: **implemented** in 0.4, 27 October 2026.
- Changes: `states` in an intervals layer's spec (each bar's state, and the column's name);
  `BarLayer.at`; the tooltip of a states layer.

## Context

A board of states (health per service, flags per host) is read across lanes: what was
everything doing when the cache went down? The tooltip showed one bar, so comparing meant
moving between lanes and reading times. (Merging repeated states and text in the bars, also
in the plan, were already there.)

## Decision

- Hovering a state lists **every lane's state at the pointer's time**, the hovered lane in
  bold, then the hovered state's start, end and duration and its tooltip columns. It follows
  the pointer within a state; what Python sent for the hovered state is kept, not asked for
  again.
- At most 16 lanes, those around the hovered one, with counts of the lanes above and below.
- The time row is left out on the Order scale (positions there are ranks).

## Consequences

- The state of each bar is sent as text (identical to its labels with `text=True`, so the
  same buffer by content id).
- Test: `interaction.spec.ts`, the lanes' states checked against the bars one by one at two
  pointer positions.
