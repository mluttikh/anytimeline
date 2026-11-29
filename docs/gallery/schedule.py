"""Jobs per machine

Bars of jobs on six machines, packed so overlapping jobs share a lane in rows, colored by
product with its name inside each bar."""

import numpy as np

from anytimeline import Timeline

rng = np.random.default_rng(4)
n = 60
jobs = {
    "machine": rng.choice([f"press {i}" for i in range(1, 7)], n),
    "start": np.datetime64("2026-10-12T06:00", "m")
    + np.sort(rng.integers(0, 12 * 60, n)).astype("timedelta64[m]"),
    "minutes": rng.integers(20, 240, n),
    "product": rng.choice(["A", "B", "C", "D"], n),
}
plot = Timeline(title="Jobs per machine, packed", height=380)
plot.intervals(
    jobs,
    end=None,
    duration="minutes",
    duration_unit="min",
    lane="machine",
    color="product",
    text="{product}",
)
