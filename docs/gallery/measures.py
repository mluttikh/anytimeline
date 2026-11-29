"""Measures

The time between marks, as the Measure tool makes them and `plot.measure` writes them: a
wait, a step's length, a gap, and the whole from the first start to the last end."""

import numpy as np

from anytimeline import Timeline, end, start

steps = {
    "task": ["fetch", "parse", "store", "index"],
    "start": np.datetime64("2026-10-12T09:00:00", "ms")
    + np.array([0, 1200, 2600, 3100]).astype("timedelta64[ms]"),
    "ms": [900, 1100, 1500, 1300],
}
steps["end"] = steps["start"] + np.array(steps["ms"]).astype("timedelta64[ms]")
plot = Timeline(title="Measures", height=380)
plot.intervals(steps, lane="task", text="{task}")
plot.measure(end(0), start(1), "{b.task} waits {time:ms}", label="above", ends="ticks")
plot.measure(start(1), end(1), label="below", ends="dots", at="bottom")
plot.measure(end(1), start(2), "gap", label="start", ends="none", at="middle")
plot.measure(start(0), end(3), "{a.task} to {b.task}: {time}", at="header")
