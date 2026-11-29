"""Traces compared from their start

The slowest and the fastest of eight traces, each from its own start (`align="start"`), so
where the slow one loses its time stands out."""

import numpy as np

from anytimeline import Timeline
from anytimeline.synthetic import traces

tr = traces(8, seed=3)
roots = tr.spans["parent_id"] == None  # noqa: E711
took = (tr.spans["end"] - tr.spans["start"])[roots]
slow, fast = tr.spans["trace_id"][roots][[took.argmax(), took.argmin()]]
pick = np.isin(tr.spans["trace_id"], [slow, fast])
pair = {k: v[pick] for k, v in tr.spans.items()}
pair["which"] = np.where(pair["trace_id"] == slow, "slowest", "fastest")
plot = Timeline(title="Slowest and fastest, from their start", align="start", height=520)
plot.spans(pair, color="service", group="which")
