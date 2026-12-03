"""Bars colored by their state: status= with a column of words, or "auto" (R25 part 2)."""

from __future__ import annotations

import datetime as dt

import numpy as np
import pytest

import anytimeline as atl
from anytimeline import styling
from anytimeline.layers import intervals as iv


def days(*values: str) -> np.ndarray:
    return np.array(values, dtype="datetime64[D]")


START = days("2026-10-01", "2026-10-06", "2026-10-15", "2026-10-08", "2026-10-25", "2026-10-05")
END = days("2026-10-05", "2026-10-16", "2026-10-20", "2026-10-12", "2026-10-25", "2026-10-20")
TASKS = {
    "task": ["Design", "Build", "Test", "Docs", "Launch", "Ship"],
    "start": START,
    "end": END,
    "progress": [1.0, 0.5, 0.0, 0.9, 0.0, 0.2],
    "due": days("2026-10-06", "2026-10-14", "2026-10-21", "2026-10-30", "2026-10-30", "2026-10-30"),
    "state": ["done", "in progress", "todo", "crit", "planned", "blocked"],
}


def states(p: atl.Timeline) -> dict[str, str]:
    """Each task's state, by the color legend."""
    layer = p._spec["layers"][0]
    items = layer["color"]["legend"]["items"]
    record = p._layers["tasks"]
    assert isinstance(record, iv.IntervalsRecord)
    labels = [it["label"] for it in items]
    colors = {it["label"]: it["color"] for it in items}
    rgba = record.color.values
    assert rgba is not None
    out = {}
    for task, c in zip(record.lanes.tolist(), rgba.tolist(), strict=True):
        hexed = "#{:02x}{:02x}{:02x}".format(*c[:3])
        out[task] = next(k for k in labels if colors[k] == hexed)
    return out


def test_auto_reads_each_task_at_today() -> None:
    p = atl.gantt(TASKS, progress="progress", deadline="due", status="auto", today="2026-10-10")
    assert states(p) == {
        "Design": "done",  # progress 1
        "Build": "late",  # ends Oct 16, due Oct 14
        "Test": "planned",  # starts Oct 15
        "Docs": "active",  # 90% done, half its time gone
        "Launch": "planned",
        "Ship": "at risk",  # 20% done, a third of its time gone
    }
    legend = p._spec["layers"][0]["color"]["legend"]
    assert legend["title"] == "status"
    # best first, as the status palette orders its words
    assert [it["label"] for it in legend["items"]] == [
        "done",
        "active",
        "at risk",
        "late",
        "planned",
    ]
    assert legend["items"][0]["color"] == styling.STATUS_COLORS["ok"]
    # the late task is hatched, the others solid
    pattern = p._spec["layers"][0]["pattern"]["legend"]
    assert {it["label"]: it["pattern"] for it in pattern["items"]}["late"] == "hatch"
    assert pattern["title"] == "status"


def test_auto_without_progress_or_plans_reads_the_times() -> None:
    p = atl.gantt(TASKS, status="auto", today="2026-10-10")
    assert states(p) == {
        "Design": "done",  # ended
        "Build": "active",
        "Test": "planned",
        "Docs": "active",
        "Launch": "planned",
        "Ship": "active",
    }


def test_auto_ends_after_the_plan_is_at_risk() -> None:
    early = np.timedelta64(2, "D")
    data = dict(TASKS, planned_start=START - early, planned_end=END - early)
    p = atl.gantt(
        data,
        status="auto",
        baseline_start="planned_start",
        baseline_end="planned_end",
        today="2026-10-10",
    )
    got = states(p)
    assert got["Design"] == "done"
    assert got["Build"] == got["Test"] == got["Docs"] == "at risk"


def test_auto_reads_now_by_default() -> None:
    p = atl.gantt(TASKS, progress="progress", status="auto")
    # (October 2026 is past: what is not done is late)
    assert set(states(p).values()) <= {"done", "late"}
    # in a time zone, and naive (the wall clock)
    now = dt.datetime.now(dt.UTC)
    aware = {
        "task": ["A", "B"],
        "start": np.array([now - dt.timedelta(days=1), now + dt.timedelta(days=9)]),
        "end": np.array([now + dt.timedelta(days=1), now + dt.timedelta(days=12)]),
    }
    assert states(atl.gantt(aware, status="auto")) == {"A": "active", "B": "planned"}
    today = np.datetime64("today", "D")
    naive = dict(aware, start=today + np.array([-1, 9]), end=today + np.array([2, 12]))
    assert states(atl.gantt(naive, status="auto")) == {"A": "active", "B": "planned"}


def test_auto_on_durations_needs_as_of() -> None:
    data = {
        "task": ["a", "b"],
        "start": np.array([0, 10], dtype="timedelta64[s]"),
        "end": np.array([5, 20], dtype="timedelta64[s]"),
    }
    with pytest.raises(ValueError, match="needs as_of="):
        atl.Timeline().intervals(data, lane="task", status="auto")
    p = atl.Timeline().intervals(
        data, lane="task", status="auto", as_of=np.timedelta64(8, "s"), name="tasks"
    )
    assert states(p) == {"a": "done", "b": "planned"}


def test_a_column_of_states_is_the_status_palette() -> None:
    p = atl.gantt(TASKS, status="state")
    layer = p._spec["layers"][0]
    legend = layer["color"]["legend"]
    assert legend["title"] == "state"
    colors = {it["label"]: it["color"] for it in legend["items"]}
    assert colors["done"] == styling.STATUS_COLORS["ok"]
    assert colors["crit"] == colors["blocked"] == styling.STATUS_COLORS["bad"]
    assert colors["in progress"] == styling.STATUS_COLORS["active"]
    hatched = {
        it["label"] for it in layer["pattern"]["legend"]["items"] if it["pattern"] != "solid"
    }
    assert hatched == {"crit", "blocked"}
    assert 'status="state"' in p.code()


def test_wrong_status_arguments_say_what_is_wrong() -> None:
    with pytest.raises(ValueError, match="leave out color= and palette="):
        atl.gantt(TASKS, status="state", color="task")
    with pytest.raises(ValueError, match="as_of= is the time"):
        atl.Timeline().intervals(TASKS, lane="task", as_of="2026-10-10")
    with pytest.raises(ValueError, match="as_of= is for status='auto'"):
        atl.Timeline().intervals(TASKS, lane="task", status="state", as_of="2026-10-10")
    with pytest.raises(TypeError, match="as_of= must be a datetime"):
        atl.Timeline().intervals(TASKS, lane="task", status="auto", as_of=3.0)
