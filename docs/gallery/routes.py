"""Routes between events

Each request's events joined by a line, so its path through the services reads at once. On
the Order scale, where each event has a place of its own, requests that overlap in time
stay apart. Hover a route to pick it out."""

from anytimeline import Route, Timeline
from anytimeline.synthetic import service_log

log = service_log(400, seed=1)
first = {k: v[log["request"] < "r0006"] for k, v in log.items()}
plot = Timeline(title="Six requests, in order", xscale="order", height=340)
plot.events(
    first,
    lane="service",
    color="request",
    symbol="event",
    order="seq",
    route=Route("request"),
    text="{event}",
)
