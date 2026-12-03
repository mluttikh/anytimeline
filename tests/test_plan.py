"""Bars against their plan: baseline_start=/baseline_end= and deadline= (R25 part 1)."""

from __future__ import annotations

import re

import numpy as np
import pytest

import anytimeline as atl
from anytimeline.layers import intervals as iv


def days(*values: str) -> np.ndarray:
    return np.array(values, dtype="datetime64[D]")


TASKS = {
    "task": ["Design", "Build", "Test"],
    "start": days("2026-10-01", "2026-10-06", "2026-10-15"),
    "end": days("2026-10-05", "2026-10-16", "2026-10-20"),
    "planned_start": days("2026-10-01", "2026-10-05", "2026-10-12"),
    "planned_end": days("2026-10-05", "2026-10-12", "2026-10-16"),
    "due": days("2026-10-06", "2026-10-14", "2026-10-21"),
}
D = 86400.0  # seconds: the plots' ticks


def chart(data: dict = TASKS, **options: object) -> atl.Timeline:
    return atl.gantt(
        data,
        baseline_start="planned_start",
        baseline_end="planned_end",
        deadline="due",
        **options,  # ty: ignore[invalid-argument-type]
    )


def plan(p: atl.Timeline) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """The bars' starts and ends, baselines and deadlines in days since Oct 1, as sorted."""
    lay = p._laid["tasks"]
    assert isinstance(lay, iv.Layout)
    bars = lay.bars
    assert bars is not None
    assert bars.baseline is not None
    assert bars.deadline is not None
    base = p._base
    assert base is not None
    zero = base.to_ticks(np.datetime64("2026-10-01"))
    return (
        (bars.lo - zero) / D,
        (bars.hi - zero) / D,
        (bars.baseline - zero) / D,
        (bars.deadline - zero) / D,
    )


def test_each_bar_keeps_its_own_plan_and_deadline() -> None:
    p = chart()
    lo, hi, baseline, deadline = plan(p)
    # sorted with their bars (the order of the lanes: the table's)
    assert lo.tolist() == [0, 5, 14]
    assert hi.tolist() == [4, 15, 19]
    assert baseline.tolist() == [[0, 4], [4, 11], [11, 15]]
    assert deadline.tolist() == [5, 13, 20]
    layer = p._spec["layers"][0]
    assert layer["baseline"]["components"] == 2
    assert layer["deadline"]["count"] == 3


def test_plans_count_in_the_extent_and_may_be_missing() -> None:
    late = dict(TASKS, due=days("2026-10-06", "2026-10-14", "2026-11-30"))
    p = chart(late)
    base = p._base
    assert base is not None
    assert p._spec["time"]["extent"][1] >= base.to_ticks(np.datetime64("2026-11-30"))
    some = dict(TASKS, planned_start=np.array(["2026-10-01", "NaT", "NaT"], dtype="datetime64[D]"))
    _, _, baseline, _ = plan(chart(some))
    assert baseline[0].tolist() == [0, 4]
    assert np.isnan(baseline[1, 0])


def test_a_picture_draws_baselines_and_a_late_deadline_in_red() -> None:
    p = chart()
    svg = p.to_svg(width=900)
    over = p._spec["theme"]["over"] if "theme" in p._spec else None
    # one late deadline (Build ends Oct 16, due Oct 14), two on time
    red = re.findall(r'<path d="([^"]+)" fill="none" stroke="([^"]+)" stroke-width="2"', svg)
    strokes = {stroke: d.count("M") for d, stroke in red}
    assert sorted(strokes.values()) == [1, 2]
    if over:
        assert strokes[over] == 1
    # three baselines: thin bars under their tasks
    assert re.search(r"(M[\d.]+ [\d.]+H[\d.]+V[\d.]+H[\d.]+Z){3}", svg)


def test_without_a_plan_nothing_is_sent() -> None:
    p = atl.gantt(TASKS)
    layer = p._spec["layers"][0]
    assert layer["baseline"] is None
    assert layer["deadline"] is None


def test_align_start_moves_the_plan_with_its_bars() -> None:
    p = atl.Timeline(align="start").intervals(
        dict(TASKS, group=["a", "a", "b"]),
        lane="task",
        group="group",
        baseline_start="planned_start",
        baseline_end="planned_end",
        deadline="due",
    )
    lay = p._laid["intervals"]
    assert isinstance(lay, iv.Layout)
    bars = lay.bars
    assert bars is not None
    assert bars.baseline is not None
    assert bars.deadline is not None
    assert p._spec["time"]["kind"] == "duration"
    # group b (Test, from Oct 15) starts at its bar, its plan 3 days before
    b = int(np.flatnonzero(bars.hi - bars.lo == 5 * D)[0])  # Test: 5 days
    zero = bars.lo[b]
    assert ((bars.baseline[b] - zero) / D).tolist() == [-3, 1]
    assert (bars.deadline[b] - zero) / D == 6


def test_wrong_plans_say_what_is_wrong() -> None:
    with pytest.raises(ValueError, match="both baseline_start= and baseline_end="):
        atl.gantt(TASKS, baseline_start="planned_start")
    with pytest.raises(ValueError, match="end before they start"):
        atl.gantt(TASKS, baseline_start="planned_end", baseline_end="planned_start")
    with pytest.raises(TypeError, match="start's kind"):
        atl.gantt(dict(TASKS, due=[1.0, 2.0, 3.0]), deadline="due")


def test_the_plan_is_in_the_code() -> None:
    code = chart().code()
    assert 'baseline_start="planned_start"' in code
    assert 'deadline="due"' in code
