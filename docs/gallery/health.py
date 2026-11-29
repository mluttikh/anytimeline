"""Health, CPU and problems

Three layers on each service's lane: its state as a band behind (up, degraded, down), its
CPU as an area, and its warnings and errors as marks."""

import numpy as np

from anytimeline import Timeline
from anytimeline.synthetic import service_health, service_log, service_metrics

log = service_log()
problems = {k: v[log["level"] != "info"] for k, v in log.items()}
plot = Timeline(title="Health, CPU and problems", height=400)
plot.states(
    service_health(),
    lane="service",
    palette={"up": "#54a24b", "degraded": "#f58518", "down": "#e45756"},
    opacity=0.25,
    height=1.0,
    tooltip=["reason"],
)
plot.values(
    service_metrics(), value="cpu", lane="service", kind="area", ylim=(0, 100), name="cpu %"
)
plot.events(
    problems,
    lane="service",
    color="level",
    symbol="event",
    name="problems",
    palette={"error": "#c62828", "warning": "#ef6c00"},
)
plot.zoom_to(np.datetime64("2026-10-12T08:25"), np.datetime64("2026-10-12T08:45"))
