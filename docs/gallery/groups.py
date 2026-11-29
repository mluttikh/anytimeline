"""Groups of lanes

Two hosts, each a group with a header and its services' lanes under it: CPU as areas and
the log's events on top. Click a group's header to fold it."""

import numpy as np

from anytimeline import Timeline
from anytimeline.synthetic import service_log, service_metrics

log = service_log()
log["host"] = np.where(np.isin(log["user"], [f"u{i:02d}" for i in range(30)]), "web-1", "web-2")
a, b = service_metrics(), service_metrics(seed=5)
cpu = {k: np.concatenate([a[k], b[k]]) for k in ("time", "service", "cpu")}
cpu["host"] = np.repeat(["web-1", "web-2"], [len(a["time"]), len(b["time"])])
plot = Timeline(title="Two hosts", height=500)
plot.values(cpu, value="cpu", lane="service", group="host", kind="area", name="cpu %")
plot.events(log, lane="service", group="host", color="level", symbol="event")
plot.zoom_to(np.datetime64("2026-10-12T08:30"), np.datetime64("2026-10-12T08:38"))
