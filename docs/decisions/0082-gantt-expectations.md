# 0082: Gantt charts: what project tools have taught people to expect

- Status: **proposed**, 3 December 2026 (part 2: 3 December). R25 of the experience report (stage 5): baselines,
  deadlines, uncertain ends, summary bars, status styling and table columns, "what project
  tools have taught people to expect". Dragging bars to edit stays out, as decided in
  October.

## Parts

R25 is six features. `gantt()` already has dependencies, sub-tasks that fold, progress,
milestones, the critical path, `today=` and the status palette ([0061](0061-status-palette.md)).
The rest comes in five parts, each a pull request:

1. **Planned against actual**: `baseline_start=`, `baseline_end=` and `deadline=` (this
   record's decision, below).
2. **Status words**: `gantt(status=)` with Mermaid's vocabulary (done, active, late, crit)
   on the status palette and its patterns; and `status="auto"`, read from progress, the
   deadline and today.
3. **Summary bars**: a parent task drawn as a bracket from its first sub-task's start to its
   last one's end, instead of a bar of its own.
4. **Uncertain ends**: earliest and latest starts and ends as a lighter cap at each end,
   after PlanningLines (Aigner and colleagues, 2005).
5. **Columns**: `gantt(columns=["owner", "start", "duration"])`, a few of the table's
   columns between the task names and the bars, the "grid" half of every Gantt product.

## Decision: part 1, planned against actual

- **`baseline_start=` and `baseline_end=`** (both, or neither) name the columns of each
  bar's plan. **`deadline=`** names a column of when each bar must end. `gantt()` and
  `intervals()` take them, so bars that are not tasks (a release train, a shift) compare to
  a plan too. They are times of the start's kind; a missing value draws nothing for that
  bar.
- **A baseline is a thin gray bar just under its bar**, a quarter of the bar's height (2 to
  4 px), in the theme's muted color, as project tools draw it. A milestone's plan is a small
  diamond. Under, not behind: the actual bar stays whole and readable, and a slip shows as
  the two bars' ends apart.
- **A deadline is a tick across the bar's row**, from just above the bar to below its
  baseline: muted, and the theme's `over` red when the bar ends after it. Red is the one
  color here that means something, as for measures over their limit and the line at now.
- **The tooltip** says the planned start and end, how much later (or earlier) the bar ends
  than planned, the deadline, and "late by" when it ends after it. Durations are elapsed
  time, with `skip=` too.
- **Plans count in the axis' extent**, so Home shows a late deadline. They **move with
  their bars** under `align="start"` and `fold="day"`; a group starts at its first actual
  time, not at a plan before it.
- **Drawn over the bars** (the 2D layer with dependencies and the critical path), in every
  renderer and in pictures. A Gantt chart has hundreds of bars, not millions, so they need
  no GPU path.
- **Not on the Order scale**: a plan's times have no place in the order of the bars' own
  starts and ends, as with `shade=`.

## Decision: part 2, status words

- **`status=`** on `gantt()` and `intervals()` names a column of states. It is `color=`
  with `palette="status"` ([0061](0061-status-palette.md)): colors by what the words mean,
  best first in the legend, and hatching for the bad ones. It takes the place of `color=`
  and `palette=`, so giving either with it raises. The words were already the palette's,
  Mermaid's `done`, `active` and `crit` among them, so nothing new is needed for them.
- **`status="auto"`** reads each bar's state from what the chart already knows, at
  `as_of=` (MS Project's "status date"; `gantt()` uses its `today=`), by default now. In
  turn:
  1. **done**: progress 1; without `progress=`, it has ended;
  2. **late**: past its deadline, or ending after it; or, with progress, ended without being
     done;
  3. **at risk**: ending after its planned end; or started, with progress behind the share
     of its time gone by;
  4. **planned**: not started;
  5. **active**: the rest.

  The five words are the palette's (ok, active, warning, bad, neutral), so the legend
  reads best first and "late" is hatched. The legend is titled "status".
- **Now is Python's, when the chart is made**: the states are colors, worked out with the
  data, and the code (`plot.code()`) keeps `status="auto"`, so running it again reads them
  again. A naive datetime column is read on the local wall clock, as it is drawn; durations
  and plain numbers have no now and need `as_of=`.
- **"Behind" has no margin**: progress 0.49 at half time is at risk. A margin would be one
  more number to explain; the tooltip shows progress for a reader who wants the detail.

## Not done

- **States that update with the browser's clock** (`now=True`): the colors would have to
  be worked out in the browser, from progress and deadlines it does not otherwise need.
- **Several baselines** (baseline 1, 2, ... as project tools keep them): one plan answers
  "are we late?"; compare two plans with two plots, linked.
- **A deadline for a whole group or project**: `annotate(time, text="deadline")` draws a
  line across all lanes.
