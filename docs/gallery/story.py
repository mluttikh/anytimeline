"""An incident as a story

A story timeline: each event's text in a box on a stem, above and below the line, the more
important events first where they do not all fit. Click a "+N" badge to zoom in on the
events it counts."""

from anytimeline import story
from anytimeline.synthetic import incident

plot = story(
    incident(),
    "{time:%H:%M}\n{title}",
    color="kind",
    importance="importance",
    tooltip=["team"],
    title="Checkout incident",
    height=440,
)
