"""The order of events

The same kind of log on the Order scale: every event gets the same width, so bursts read as
clearly as quiet hours, and each long gap in time is a notch. Switch to Time in the toolbar
(or press t) to see the clock again."""

from anytimeline import Timeline
from anytimeline.synthetic import service_log

plot = Timeline(title="A log in order", xscale="order", height=300)
plot.events(service_log(150), lane="service", color="level", symbol="event", order="seq")
