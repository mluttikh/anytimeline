"""Colored by numbers

Requests colored by their latency on a color bar. Drag across the bar to show only a range
of latencies; double-click it to show them all again."""

import numpy as np

from anytimeline import Timeline

rng = np.random.default_rng(5)
n = 400
requests = {
    "time": np.datetime64("2026-10-12T08:00", "ns")
    + (np.sort(rng.uniform(0, 3600, n)) * 1e9).astype("timedelta64[ns]"),
    "lane": rng.choice(["gateway", "auth", "api", "db"], n),
    "latency": np.round(rng.lognormal(5, 0.6, n), 1),
}
plot = Timeline(title="Request latency", height=300)
plot.events(requests, lane="lane", color="latency", tooltip=["latency"])
