# Draw a Gantt chart

`gantt()` draws a table with a row per task: a lane per task in the order of the table, a bar
from each task's start to its end, dependencies as arrows, progress as a fill, and milestones
(a start equal to the end) as diamonds.

```python exec="on" source="above" session="gantt" html="true"
import numpy as np
from anytimeline import gantt

plan = {
    "task": ["Requirements", "Design", "Prototype", "Review", "Build backend",
             "Build frontend", "Write docs", "Test", "Release"],
    "start": np.array(["2026-09-01", "2026-09-08", "2026-09-15", "2026-09-29", "2026-09-30",
                       "2026-10-02", "2026-10-05", "2026-10-20", "2026-11-02"],
                      dtype="datetime64[D]"),
    "days": [7, 9, 14, 0, 18, 16, 20, 13, 0],
    "after": [None, "Requirements", "Design", "Prototype", "Review", "Review", "Design",
              "Build backend, Build frontend", "Test, Write docs"],
    "done": [1.0, 1.0, 1.0, 1.0, 0.6, 0.4, 0.3, 0.0, 0.0],
    "phase": ["plan", "plan", "plan", "plan", "build", "build", "build", "ship", "ship"],
}
chart = gantt(
    plan, end=None, duration="days", duration_unit="d",
    depends="after", progress="done", color="phase", text="{task}",
    palette={"plan": "#4c78a8", "build": "#f58518", "ship": "#54a24b"},
    title="Project plan", today="2026-10-12",
)
chart
print(chart._embed_html())  # markdown-exec: hide
```

## The columns

| Argument | The column | Default |
| --- | --- | --- |
| `task=` | the task's name: its lane, and how other tasks refer to it | `"task"` |
| `start=` | when it starts | `"start"` |
| `end=` | when it ends; or `end=None` with `duration=` | `"end"` |
| `duration=`, `duration_unit=` | how long it takes: durations, or numbers in `"d"`, `"h"`, `"min"`, ... | — |
| `depends=` | the tasks it follows: a name, a list of names, or names separated by commas | — |
| `parent=` | the task it is part of (missing for a top task) | — |
| `progress=` | how far it is done, 0 to 1 | — |
| `baseline_start=`, `baseline_end=` | when it was planned to start and end | — |
| `deadline=` | when it must end | — |
| `status=` | its state (done, active, late, ...), or `"auto"` | — |
| `color=` | a category to color it by (a phase, a team), or one color | the theme's color |

`palette=` given as a dict sets the colors **and** the order of the legend. For a column of
statuses (done, active, late), `status=` colors the tasks by what they mean and hatches the
late ones: see [Status](#status). `text=` writes in
each bar where it fits (here the task's name again). `today=` draws a line labeled "today";
give it `datetime.now()` for a live plan.

## Read it

- Hover over a task for its start, end, duration and progress.
- Arrows run from the end of a task to the start of each task that follows it; when the next
  task starts before this one ends, the arrow goes around.
- Switch to **Order** in the toolbar: every start and end gets the same width, so short tasks
  and long waits take the same room and the sequence of steps stands out.

## Planned against actual

`baseline_start=` and `baseline_end=` name the columns of each task's plan (its baseline):
a thin gray bar under the task. `deadline=` draws a tick where each task must end, red when
the task ends after it.

```python exec="on" source="above" session="gantt" html="true"
day = np.timedelta64(1, "D")
first = np.datetime64("2026-10-01")
tracked = {
    "task": ["Design", "Review", "Build", "Test", "Launch"],
    "start": first + np.array([0, 5, 5, 14, 20]) * day,
    "end": first + np.array([4, 5, 15, 19, 20]) * day,
    "planned start": first + np.array([0, 4, 4, 11, 18]) * day,
    "planned end": first + np.array([4, 4, 11, 15, 18]) * day,
    "due": first + np.array([5, 6, 13, 20, 19]) * day,
}
chart = gantt(
    tracked, baseline_start="planned start", baseline_end="planned end", deadline="due",
    title="Planned against actual",
)
print(chart._embed_html())
```

- Hover over a task for its plan: the planned start and end, how much later (or earlier)
  it ends than planned, its deadline, and how late it is.
- A task without a plan or a deadline (a missing value) draws none.
- Plans and deadlines are drawn on the Time scale; the Order scale leaves them out.
- `intervals()` takes the same arguments, for bars that are not tasks.

## Status

`status=` colors each task by its state, in the
[status palette](encodings.md#status-colors): green for done, blue for active, yellow for
at risk, red for late, and gray for what has not started. Late tasks are hatched too, so
they never depend on telling red from green.

Give it a column of words, such as `"done"`, `"in progress"`, `"blocked"`, or Mermaid's
`done`, `active` and `crit`. Or give it `"auto"`: each task's state is read on `today`
(by default, now):

| State | When |
| --- | --- |
| done | its progress is 1; without `progress=`, it has ended |
| late | it is past its deadline, or ends after it; or, with `progress=`, it has ended without being done |
| at risk | it ends after its planned end (`baseline_end=`); or it has started and its progress is behind the share of its time gone by |
| planned | it has not started |
| active | the rest |

```python exec="on" source="above" session="gantt" html="true"
tracked["done"] = [1.0, 1.0, 0.6, 0.0, 0.0]
chart = gantt(
    tracked, progress="done", baseline_start="planned start", baseline_end="planned end",
    deadline="due", status="auto", today="2026-10-12", title="Where things stand",
)
print(chart._embed_html())
```

- The legend's title is "status", and the tooltip says each task's state.
- On durations or plain numbers there is no now: give `today=` (with `intervals()`:
  `as_of=`).
- `status=` takes the place of `color=`: use one or the other.

## Sub-tasks

`parent=` names the task each task is part of: sub-tasks go under their task, which you can
fold (click its name; double-click to zoom to it). A task with sub-tasks is a **summary**: a
bracket from its first sub-task's start to its last one's end, which stays in view when you
fold it.

```python exec="on" source="above" session="gantt" html="true"
work = {
    "task": ["Backend", "API", "Database", "Frontend", "Pages", "Styles", "Release"],
    "part of": [None, "Backend", "Backend", None, "Frontend", "Frontend", None],
    "start": np.array(["2026-10-01", "2026-10-01", "2026-10-06", "2026-10-05", "2026-10-05",
                       "2026-10-12", "2026-10-23"], dtype="datetime64[D]"),
    "end": np.array(["2026-10-20", "2026-10-14", "2026-10-20", "2026-10-22", "2026-10-16",
                     "2026-10-22", "2026-10-23"], dtype="datetime64[D]"),
    "after": [None, None, None, None, None, None, "Backend, Frontend"],
}
chart = gantt(work, parent="part of", depends="after", color="#4c78a8", title="Work breakdown")
print(chart._embed_html())
```

- A summary's own start and end are not used, so they may be missing.
- With `progress=`, a summary without progress of its own is as far done as its sub-tasks,
  weighted by how long each takes. `status="auto"` reads it from that.
- Its text goes beside the bracket.
- `summary=False` draws each task with sub-tasks as a bar of its own times instead.

## More than `gantt()` gives

`gantt()` returns a [`Timeline`][anytimeline.Timeline], so everything else works on it:

```python
import anytimeline as atl

chart.annotate("2026-10-30", text="code freeze", color="#d62728")  # more lines
chart.measure(atl.end(2), atl.start(5))  # the slack between two tasks
chart.events(meetings, time="time", lane="task", symbol="x")  # events on the tasks' lanes
chart.selection  # selected tasks, as rows
```

For bars on lanes that are not tasks (machines, people, services), with several bars per lane,
see [schedules and spans](intervals.md).
