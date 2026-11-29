"""plot.code(): the Python that makes a plot as it is now, run again, makes that plot."""

from __future__ import annotations

import datetime as dt
from typing import Any

import numpy as np
import pytest

import anytimeline as atl
from anytimeline import code as codegen
from anytimeline.synthetic import incident, service_log

LOG = service_log()
JOBS = {
    "start": np.array(["2026-10-12T08:00", "2026-10-12T08:05", "2026-10-12T08:20"], "M8[s]"),
    "end": np.array(["2026-10-12T08:10", "2026-10-12T08:30", "2026-10-12T08:40"], "M8[s]"),
    "host": ["a", "b", "a"],
    "state": ["ok", "failed", "ok"],
}


def again(plot: atl.Timeline, **tables: Any) -> atl.Timeline:
    """Run the plot's code with these tables; the plot it makes."""
    source = plot.code(data="data" if list(tables) == ["data"] else {n: n for n in tables})
    scope: dict[str, Any] = dict(tables)
    exec(compile(source, "<code>", "exec"), scope)
    return scope["plot"]


def spec(plot: atl.Timeline) -> dict[str, Any]:
    """What the plot sends, without when it was made (``t``)."""
    return {k: v for k, v in plot._spec.items() if k != "t"}


def test_a_plot_made_again_from_its_code_is_the_same() -> None:
    plot = atl.Timeline(title="Hosts", subtitle="a day", tool="select", font_size=14, theme="dark")
    plot.lanes = atl.Lanes(height=30)
    plot.events(LOG, lane="service", color="level", tooltip=["event", "user"], name="log")
    plot.intervals(JOBS, lane="host", color="state", pattern="state", label="above")
    plot.hidden = {"level": ["debug"]}
    plot.selection = {"intervals": [1]}
    plot.measure(atl.start(3, "log"), atl.end(40, "log"), "took {duration}", at="header")
    plot.annotate(np.datetime64("2026-10-12T08:02"), np.datetime64("2026-10-12T08:04"), "deploy")
    plot.measure_gaps("log", min=np.timedelta64(1, "s"))
    made = again(plot, log=LOG, intervals=JOBS)
    assert spec(made) == spec(plot)
    for key in ("title", "subtitle", "tool", "font_size", "theme", "lanes", "hidden"):
        assert getattr(made, key) == getattr(plot, key), key
    assert made.selection == plot.selection
    assert made.notes == plot.notes
    assert made.layers == plot.layers == ["log", "intervals"]
    for layer in plot.layers:
        assert made.arguments(layer) == plot.arguments(layer)


def test_the_view_shown_rounds_as_far_as_it_keeps_its_place() -> None:
    plot = atl.Timeline().events(LOG, lane="service")
    lo, hi = plot._spec["time"]["extent"]
    t0, t1 = lo + (hi - lo) * 0.123456789, lo + (hi - lo) * 0.3456789
    plot._shown({"range": [t0, t1], "lanes": ["db", "gateway"]})
    source = plot.code()
    assert (
        'plot.view = atl.View("2026-10-12T08:07:26", "2026-10-12T08:20:45", lanes=("db",))'
        in source
    )
    made = again(plot, data=LOG)
    a, b = (made._ticks(v) for v in (made.view.start, made.view.end))
    assert abs(a - t0) <= (t1 - t0) / 1000
    assert abs(b - t1) <= (t1 - t0) / 1000
    # the whole timeline from the top: no view
    plot._shown({"range": [lo, hi], "lanes": plot._spec["lanes"]["names"][:3]})
    assert ".view" not in plot.code()


def test_durations_and_numbers_round_too() -> None:
    times = {"time": np.array([0, 90, 3600], "m8[s]"), "lane": ["a", "b", "a"]}
    plot = atl.Timeline().events(times, lane="lane")
    plot._shown({"range": [600.4, 1800.2], "lanes": None})
    assert 'atl.View(np.timedelta64(10, "m"), np.timedelta64(30, "m"))' in plot.code()
    numbers = {"time": [0.0, 1.0, 2.5], "lane": ["a", "b", "a"]}
    plot = atl.Timeline().events(numbers, lane="lane")
    plot._shown({"range": [0.123456, 1.987654], "lanes": None})
    assert "atl.View(0.123, 1.988)" in plot.code()


def test_a_preset_is_its_plot_and_layer() -> None:
    plot = atl.story(incident(), "{time:%H:%M}\n{title}", color="kind", title="Incident")
    assert plot.code().splitlines()[2:] == [
        'plot = atl.Timeline(height=420, title="Incident", sort="table", lane_names=False)',
        'plot.events(data, color="kind", text="{time:%H:%M}\\n{title}", stems=True)',
    ]
    assert spec(again(plot, data=incident())) == spec(plot)


def test_tables_get_names() -> None:
    plot = atl.Timeline().events(LOG, lane="service").events(LOG, color="level", name="by level")
    assert "plot.events(data, " in plot.code()  # one table: data
    plot = atl.Timeline().events(LOG, lane="service").intervals(JOBS, lane="host")
    lines = plot.code().splitlines()
    assert 'plot.events(events, lane="service")' in lines
    assert 'plot.intervals(intervals, lane="host")' in lines
    assert 'plot.events(log, lane="service")' in plot.code(data={"events": "log"})
    with pytest.raises(ValueError, match="no layer 'bars'"):
        plot.code(data={"bars": "x"})
    with pytest.raises(ValueError, match="a Python name"):
        plot.code(name="my plot")
    assert plot.code(name="p").splitlines()[2].startswith("p = atl.Timeline(")


def test_values_as_python() -> None:
    w = codegen.Writer()
    assert w.value(float("nan")) == 'float("nan")'
    assert w.value({"a": (1,), "b": [np.int64(2), None]}) == '{"a": (1,), "b": [2, None]}'
    assert w.value("tab\there 'q' \"dq\" é") == '"tab\\there \'q\' \\"dq\\" é"'
    naive = dt.datetime(2026, 1, 2, 3)  # noqa: DTZ001
    assert w.value(naive) == "datetime.datetime(2026, 1, 2, 3, 0)"
    assert w.value(atl.end(4, "bars")) == 'atl.end(4, "bars")'
    assert w.value(atl.Axis(format="%H:%M")) == 'atl.Axis(format="%H:%M")'
    assert w.imports == {"datetime"}
    for value in (lambda x: x, object(), dt.datetime(2026, 1, 1, tzinfo=dt.UTC)):
        with pytest.raises(codegen.NotCode):
            w.value(value)


def test_what_is_not_code_is_left_to_fill_in() -> None:
    plot = atl.Timeline().events(LOG, lane="service")
    plot._calls["events"][1]["tooltip"] = len  # (no argument takes a function yet)
    source = plot.code()
    assert (
        "# 'events': tooltip= is a builtin_function_or_method: put it in place of the ..." in source
    )
    assert "tooltip=..." in source
