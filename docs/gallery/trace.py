"""A trace as a waterfall

One failed request as OpenTelemetry would record it: a bar per span under its parent, the
critical path marked, the span events as marks. Click a span's name to fold it."""

from anytimeline import Timeline
from anytimeline.synthetic import traces

tr = traces(8, seed=3)
bad = tr.spans["trace_id"][list(tr.spans["status"]).index("error")]
spans = {k: v[tr.spans["trace_id"] == bad] for k, v in tr.spans.items()}
events = {k: v[tr.events["trace_id"] == bad] for k, v in tr.events.items()}
plot = Timeline(title="One trace")
plot.spans(spans, color="service", tooltip=["service", "status"])
plot.events(events, lane="span_id", symbol="name", color="#222222", name="span events")
