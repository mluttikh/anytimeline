"""Events on lanes

A log of requests through five services: a lane per service, colored by level and shaped by
the kind of event. Hover for a request's details; drag to pan, scroll to zoom."""

from anytimeline import Timeline
from anytimeline.synthetic import service_log

log = service_log(120, seed=1)
plot = Timeline(title="Requests through services", height=340)
plot.events(
    log,
    lane="service",
    color="level",
    symbol="event",
    tooltip=["request", "user", "bytes"],
)
