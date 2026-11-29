"""Latency per service

Two series per lane, the median and the 99th percentile, as steps: values layers draw
numbers over time on the same lanes as events."""

import numpy as np

from anytimeline import Timeline
from anytimeline.synthetic import service_metrics

m = service_metrics()
latency = {
    "time": np.concatenate([m["time"]] * 2),
    "service": np.concatenate([m["service"]] * 2),
    "quantile": np.repeat(["p50", "p99"], len(m["time"])),
    "ms": np.concatenate([m["p50_ms"], m["p99_ms"]]),
}
plot = Timeline(title="Latency per service", height=360)
plot.values(latency, value="ms", lane="service", series="quantile", kind="step")
