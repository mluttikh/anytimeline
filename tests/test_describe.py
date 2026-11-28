"""The description a plot writes of itself: plot.describe(), alt=, and where it goes."""

from __future__ import annotations

import numpy as np

from anytimeline import Timeline, gantt

T0 = np.datetime64("2026-10-12T08:00", "ns")


def at(*minutes: float) -> np.ndarray:
    return T0 + (np.asarray(minutes) * 60e9).astype("timedelta64[ns]")


def log() -> Timeline:
    data = {
        "t": at(0, 10, 20, 30, 40, 60),
        "lane": ["gateway", "auth", "gateway", "db", "gateway", "auth"],
        "level": ["info", "info", "error", "info", "warning", "info"],
    }
    return Timeline().events(data, time="t", lane="lane", color="level")


def test_an_event_chart_says_what_how_many_where_and_when() -> None:
    assert log().describe() == (
        "Event chart. 6 events on 3 lanes (auth, db, gateway) from 08:00 to 09:00 on "
        "October 12, 2026. Colored by level: info 4, error 1, and warning 1. "
        "Most events: gateway (3)."
    )


def test_kinds_of_chart() -> None:
    plan = {
        "task": ["Design", "Build", "Test"],
        "start": np.array(["2026-09-01", "2026-09-10", "2026-09-20"], dtype="datetime64[D]"),
        "end": np.array(["2026-09-10", "2026-09-20", "2026-09-30"], dtype="datetime64[D]"),
    }
    text = gantt(plan).describe()
    assert text.startswith("Gantt chart. 3 tasks on 3 lanes (Design, Build, Test)")
    assert "from September 1 to September 30, 2026." in text
    bars = {"start": at(0, 30), "end": at(20, 50), "lane": ["a", "b"]}
    assert Timeline().intervals(bars, lane="lane").describe().startswith("Interval chart. 2 ")
    states = {"t": at(0, 30), "lane": ["a", "a"], "state": ["up", "down"]}
    text = Timeline().states(states, time="t", lane="lane", state="state").describe()
    assert text.startswith("State timeline.")
    samples = {"t": at(0, 1, 2), "v": [1.5, 2.25, 0.125]}
    text = Timeline().values(samples, time="t", value="v").describe()
    assert text == (
        "Line chart. 3 samples from 08:00:00 to 08:02:00 on October 12, 2026. "
        "Values from 0.125 to 2.25."
    )
    both = log().values(samples, time="t", value="v")
    assert both.describe().startswith("Timeline. 6 events and 3 samples on ")


def test_times_read_as_their_kind() -> None:
    def first(t: Timeline) -> str:
        return t.describe().split(". ")[1].rstrip(".")

    one = Timeline().events({"t": at(0)}, time="t")
    assert first(one) == "1 event at 08:00 on October 12, 2026"
    days = {"t": np.array(["2025-12-30", "2026-01-04"], dtype="datetime64[D]")}
    assert first(Timeline().events(days, time="t")) == (
        "2 events from December 30, 2025 to January 4, 2026"
    )
    night = Timeline().events({"t": T0 + np.array([14, 19], dtype="timedelta64[h]")}, time="t")
    assert first(night) == "2 events from October 12, 2026, 22:00 to October 13, 2026, 03:00"
    fast = Timeline().events({"t": T0 + np.array([0, 2500], dtype="timedelta64[us]")}, time="t")
    assert first(fast) == "2 events from 08:00:00.000000 to 08:00:00.002500 on October 12, 2026"
    zoned = Timeline(timezone="Europe/Amsterdam").events({"t": at(0, 60)}, time="t")
    assert first(zoned) == "2 events from 10:00 to 11:00 on October 12, 2026 (Europe/Amsterdam)"
    spans = Timeline().events({"t": np.array([0, 1500], dtype="timedelta64[ms]")}, time="t")
    assert first(spans) == "2 events from 0 to 1.5 s"
    numbers = Timeline().events({"x": [0.0, 2500.0]}, time="x")
    assert first(numbers) == "2 events from 0 to 2,500"
    steps = {"step": [1, 2, 3], "who": ["a", "b", "a"]}
    ordered = Timeline().events(steps, time=None, order="step", lane="who").describe()
    assert ordered == "Event chart. 3 events on 2 lanes (a, b), in order (without times)."


def test_many_lanes_and_categories_are_counted() -> None:
    n = 40
    data = {
        "t": at(*range(n)),
        "lane": [f"host {i}" for i in range(n)],
        "id": [str(i) for i in range(n)],
    }
    text = Timeline().events(data, time="t", lane="lane", color="id").describe()
    assert "on 40 lanes (host 0, host 1, host 2, host 3, host 4, and 35 more)" in text
    assert "Colored by id (40 categories)." in text
    assert "Most events" not in text  # no lane leads


def test_alt_replaces_it_where_the_plot_carries_it() -> None:
    plot = log()
    w = plot.widget
    assert w._description == plot.describe()
    plot.alt = "Six log events; one error at 08:20."
    assert w._description == "Six log events; one error at 08:20."
    assert plot.describe().startswith("Event chart.")  # still the plot's own
    assert '"description":"Six log events; one error at 08:20."' in plot.to_html()
    plot.alt = ""
    assert w._description == plot.describe()
    # new data: a new description
    plot.events(
        {"t": at(90), "lane": ["db"], "level": ["error"]},
        time="t",
        lane="lane",
        color="level",
        name="more",
    )
    assert w._description.startswith("Event chart. 7 events on 3 lanes")
    assert "Events colored by level" in w._description
    assert Timeline(alt="Mine.").events({"t": at(0)}, time="t").widget._description == "Mine."


def test_an_empty_plot() -> None:
    assert Timeline().describe() == "Empty timeline: no layers."
