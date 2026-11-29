"""Across centuries

Datetimes from 1066 to 2001 on one axis: the ticks go from centuries down to days as you
zoom, and each event's name sits beside its mark."""

import numpy as np

from anytimeline import Timeline

history = {
    "time": np.array(["1066-10-14", "1215-06-15", "1492-10-12", "1789-07-14", "1914-06-28",
                      "1969-07-20", "1989-11-09", "2001-09-11"], "datetime64[D]"),
    "region": ["Europe", "Europe", "Americas", "Europe", "Europe", "Space", "Europe",
               "Americas"],
    "event": ["Hastings", "Magna Carta", "Columbus lands", "Bastille", "Sarajevo",
              "Moon landing", "Berlin Wall", "9/11"],
}  # fmt: skip
plot = Timeline(title="Centuries", height=240)
plot.events(history, lane="region", text="event", symbol="diamond", size=10)
