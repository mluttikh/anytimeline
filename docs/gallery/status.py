"""Status colors and patterns

The status of each build agent over a day: `palette="status"` gives ok green, running blue,
waiting amber and failed red, and the failures are also hatched, so the plot never rests
on red against green alone."""

import numpy as np

from anytimeline import Timeline

rng = np.random.default_rng(7)
rows = []
for agent in ["agent 1", "agent 2", "agent 3", "agent 4"]:
    t = 0
    while t < 600:
        rows.append(
            (agent, t, rng.choice(["ok", "running", "waiting", "failed"], p=[0.45, 0.3, 0.15, 0.1]))
        )
        t += int(rng.integers(15, 70))
states = {
    "agent": [r[0] for r in rows],
    "time": np.datetime64("2026-10-12T08:00", "m")
    + np.array([r[1] for r in rows]).astype("timedelta64[m]"),
    "status": [r[2] for r in rows],
}
plot = Timeline(title="Build agents", height=260)
plot.states(
    states,
    state="status",
    lane="agent",
    palette="status",
    end=np.datetime64("2026-10-12T18:00", "m"),
)
