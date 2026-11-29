"""A project plan

A Gantt chart: tasks by phase, their dependencies as arrows, progress as the darker part of
each bar, milestones as diamonds and a line for today."""

import numpy as np

from anytimeline import gantt

plan = {
    "task": ["Requirements", "Design", "Prototype", "Review", "Build backend",
             "Build frontend", "Write docs", "Test", "Release"],
    "start": np.array(["2026-09-01", "2026-09-08", "2026-09-15", "2026-09-29", "2026-09-30",
                       "2026-10-02", "2026-10-05", "2026-10-20", "2026-11-02"], "datetime64[D]"),
    "days": [7, 9, 14, 0, 18, 16, 20, 13, 0],
    "after": [None, "Requirements", "Design", "Prototype", "Review", "Review", "Design",
              ["Build backend", "Build frontend"], ["Test", "Write docs"]],
    "done": [1.0, 1.0, 1.0, 1.0, 0.6, 0.4, 0.3, 0.0, 0.0],
    "phase": ["plan", "plan", "plan", "plan", "build", "build", "build", "ship", "ship"],
}  # fmt: skip
plot = gantt(
    plan,
    end=None,
    duration="days",
    duration_unit="d",
    depends="after",
    progress="done",
    color="phase",
    text="{task}",
    title="Project plan",
    subtitle="Release 2.0, as of 12 October",
    today="2026-10-12",
)
