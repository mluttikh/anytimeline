"""Summary bars: a task with sub-tasks drawn as a bracket over them (R25 part 3)."""

from __future__ import annotations

import re

import numpy as np
import pytest

import anytimeline as atl
from anytimeline.layers import intervals as iv

DAY = np.timedelta64(1, "D")
FIRST = np.datetime64("2026-10-01", "D")
NAT = np.datetime64("NaT", "D")

TASKS = {
    "task": ["Plan", "Design", "Review", "Build", "Backend", "Frontend", "Launch"],
    "parent": [None, "Plan", "Plan", None, "Build", "Build", None],
    # Plan has no times of its own; Build's own (days 1 to 2) are not its sub-tasks'
    "start": np.array(
        [
            NAT,
            FIRST,
            FIRST + 4 * DAY,
            FIRST + DAY,
            FIRST + 5 * DAY,
            FIRST + 7 * DAY,
            FIRST + 19 * DAY,
        ]
    ),
    "end": np.array(
        [
            NAT,
            FIRST + 4 * DAY,
            FIRST + 5 * DAY,
            FIRST + 2 * DAY,
            FIRST + 13 * DAY,
            FIRST + 17 * DAY,
            FIRST + 19 * DAY,
        ]
    ),
    "progress": [np.nan, 1.0, 0.5, np.nan, 0.5, 0.0, np.nan],
}


def bars(p: atl.Timeline) -> dict[str, tuple[float, float, int, float]]:
    """Each task's start and end (days since Oct 1), kind and progress."""
    lay = p._laid["tasks"]
    assert isinstance(lay, iv.Layout)
    b = lay.bars
    assert b is not None
    record = p._layers["tasks"]
    assert isinstance(record, iv.IntervalsRecord)
    base = p._base
    assert base is not None
    zero = base.to_ticks(FIRST)
    names = record.lanes[record.perm].tolist()
    progress = b.progress if b.progress is not None else np.full(len(names), -1.0)
    return {
        n: (float((lo - zero) / 86400), float((hi - zero) / 86400), int(k), round(float(f), 3))
        for n, lo, hi, k, f in zip(names, b.lo, b.hi, b.kind, progress, strict=True)
    }


def test_a_task_with_sub_tasks_spans_them() -> None:
    got = bars(atl.gantt(TASKS, parent="parent", progress="progress"))
    assert got["Plan"][:3] == (0, 5, iv.KIND_SUMMARY)  # (no times of its own)
    assert got["Build"][:3] == (5, 17, iv.KIND_SUMMARY)  # (not its own days 1 to 2)
    assert got["Backend"][:3] == (5, 13, 0)
    assert got["Launch"][2] == iv.KIND_MILESTONE


def test_a_summary_is_as_far_done_as_its_sub_tasks_by_length() -> None:
    got = bars(atl.gantt(TASKS, parent="parent", progress="progress"))
    assert got["Plan"][3] == pytest.approx((4 * 1.0 + 1 * 0.5) / 5, abs=1e-3)
    assert got["Build"][3] == pytest.approx((8 * 0.5 + 10 * 0.0) / 18, abs=1e-3)
    # its own progress, when it has one
    own = dict(TASKS, progress=[0.25, 1.0, 0.5, np.nan, 0.5, 0.0, np.nan])
    assert bars(atl.gantt(own, parent="parent", progress="progress"))["Plan"][3] == 0.25


def test_summaries_nest() -> None:
    data = {
        "task": ["All", "Plan", "Design", "Review", "Ship"],
        "parent": [None, "All", "Plan", "Plan", "All"],
        "start": np.array([NAT, NAT, FIRST, FIRST + 4 * DAY, FIRST + 9 * DAY]),
        "end": np.array([NAT, NAT, FIRST + 4 * DAY, FIRST + 6 * DAY, FIRST + 12 * DAY]),
    }
    got = bars(atl.gantt(data, parent="parent"))
    assert got["All"][:3] == (0, 12, iv.KIND_SUMMARY)
    assert got["Plan"][:3] == (0, 6, iv.KIND_SUMMARY)


def test_summary_false_keeps_each_task_its_own_bar() -> None:
    got = bars(atl.gantt(TASKS, parent="parent", summary=False))
    assert got["Build"][:3] == (1, 2, 0)
    assert "Plan" not in got  # (no start: not drawn)


def test_status_auto_reads_a_summary_by_its_sub_tasks() -> None:
    p = atl.gantt(TASKS, parent="parent", progress="progress", status="auto", today="2026-10-20")
    record = p._layers["tasks"]
    assert isinstance(record, iv.IntervalsRecord)
    colors = {it["label"]: it["color"] for it in p._spec["layers"][0]["color"]["legend"]["items"]}
    rgba = record.color.values
    assert rgba is not None
    state = {
        task: next(k for k, c in colors.items() if c == "#{:02x}{:02x}{:02x}".format(*v[:3]))
        for task, v in zip(record.lanes.tolist(), rgba.tolist(), strict=True)
    }
    assert state["Plan"] == "late"  # 90% done, ended Oct 6
    assert state["Design"] == "done"


def test_a_picture_draws_the_bracket() -> None:
    svg = atl.gantt(TASKS, parent="parent", text="{task}").to_svg(width=900)
    # six corners: along the top, down to a point, up to the strip, along it, down to a point
    assert len(re.findall(r'd="M[\d.]+ [\d.]+(?:L[\d.]+ [\d.]+){5}Z"', svg)) == 2
    assert ">Plan</text>" in svg  # (its text beside it)


def test_summary_needs_a_tree_and_is_in_the_code() -> None:
    with pytest.raises(ValueError, match="summary= needs parent="):
        atl.Timeline().intervals(TASKS, lane="task", summary=True)
    assert "summary=True" in atl.gantt(TASKS, parent="parent").code()
    assert "summary" not in atl.gantt(TASKS).code()
