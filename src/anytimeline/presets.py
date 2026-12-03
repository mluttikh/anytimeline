"""Presets: plots set up for a common chart in one call. Each returns a ``Timeline`` with its
layers added, so everything else (more layers, notes, settings) works as usual."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

from anytimeline import traces
from anytimeline.parts import Stem
from anytimeline.plot import Timeline
from anytimeline.types import BarLabel, PaletteName, StemShape


def gantt(
    data: Any,
    task: str = "task",
    start: str = "start",
    end: str | None = "end",
    *,
    duration: str | None = None,
    duration_unit: str | None = None,
    depends: str | None = None,
    parent: str | None = None,
    progress: str | None = None,
    summary: bool = True,
    baseline_start: str | None = None,
    baseline_end: str | None = None,
    deadline: str | None = None,
    status: str | None = None,
    color: str | None = None,
    palette: PaletteName | Mapping[Any, str] | Sequence[str] | None = None,
    pattern: str | None = None,
    patterns: Mapping[Any, str] | Sequence[str] | None = None,
    text: str | None = None,
    label: BarLabel = "inside",
    tooltip: Sequence[str] | None = None,
    title: str = "",
    subtitle: str = "",
    caption: str = "",
    height: int = 0,
    today: Any = None,
) -> Timeline:
    """A Gantt chart: a lane per task, in the order of the table, with dependencies as
    arrows, progress as a fill, milestones (start equal to end) as diamonds, and with
    ``baseline_start``, ``baseline_end`` and ``deadline`` the plan to compare against. With
    ``parent``, tasks have sub-tasks: each under its parent, by start, and they fold; a task
    with sub-tasks is a bracket over them.

    Args:
        data: A table with a row per task.
        task: The column of task names; each task gets its own lane.
        start: The column of start times.
        end: The column of end times; or ``end=None`` with ``duration=``.
        duration: A column of durations, or of numbers in ``duration_unit``.
        duration_unit: What one unit of a numeric duration is (``"d"``, ``"h"``, ...).
        depends: A column with the tasks each task follows: a name, a list of names, or
            names separated by commas.
        parent: A column with the task each task is part of (missing for a top task).
        progress: A column of how far each task is done, 0 to 1.
        summary: With ``parent``: draw a task with sub-tasks as a bracket over them, from
            the first one's start to the last one's end, and as far done as they are (its own
            times may be missing). ``False``: a bar of its own times.
        baseline_start: With ``baseline_end``: the columns of each task's planned start and
            end (its baseline), drawn as a thin bar under the task: planned against actual.
        baseline_end: The planned ends (see ``baseline_start``).
        deadline: A column of when each task must end: a tick on its row, red when the task
            ends after it.
        status: Color the tasks by their state, in the status palette: a column of words
            (``"done"``, ``"active"``, ``"late"``, Mermaid's ``"crit"``, ...; tasks in a bad
            state are hatched too), or ``"auto"``: each task's state at ``today`` (by default
            now), read from ``progress``, ``deadline`` and ``baseline_end``: done, active, at
            risk (behind, or ending after its plan), late (past or ending after its deadline)
            or planned. Instead of ``color=``.
        color: A column to color the bars by (a phase, a team), or one color.
        palette: Colors for the categories of ``color``: a palette's name, a list, or a dict.
        pattern: A column to fill the bars by with a pattern as well (``"hatch"``,
            ``"dots"``, ...), or one pattern.
        patterns: For a ``pattern`` column: a dict of value → pattern, or patterns in order.
        text: Written in each bar where it fits (a column or a template).
        label: Where each task's text goes: ``"inside"``, ``"left"``, ``"right"``,
            ``"above"``, or ``"auto"`` (inside when it fits, else right of the bar).
        tooltip: Columns shown when hovering a task.
        title: Shown above the chart.
        subtitle: A line under the title.
        caption: A line under the chart: its source, a note.
        height: Height in pixels; 0 sizes the chart to its tasks.
        today: A time to mark with a line labeled "today" (e.g. ``datetime.now()``); and the
            time ``status="auto"`` reads the tasks at.

    Returns:
        The chart: show it as the last expression of a cell.
    """
    plot = Timeline(title=title, subtitle=subtitle, caption=caption, height=height, sort="table")
    plot.intervals(
        data,
        start=start,
        end=end,
        duration=duration,
        duration_unit=duration_unit,
        lane=task,
        id=task,
        parent=parent,
        expand="all",
        summary=summary and parent is not None,
        depends=depends,
        progress=progress,
        baseline_start=baseline_start,
        baseline_end=baseline_end,
        deadline=deadline,
        status=status,
        as_of=today if status == "auto" else None,
        color=color,
        palette=palette,
        pattern=pattern,
        patterns=patterns,
        text=text,
        label=label,
        tooltip=tooltip,
        overlap="overlay",
        name="tasks",
    )
    if today is not None:
        plot.annotate(today, text="today")
    return plot


def story(
    data: Any,
    text: str,
    time: str = "time",
    *,
    lane: str | None = None,
    color: str | None = None,
    palette: PaletteName | Mapping[Any, str] | Sequence[str] | None = None,
    symbol: str | None = None,
    image: str | None = None,
    importance: str | None = None,
    stems: Stem | StemShape | bool = True,
    tooltip: str | Sequence[str] | None = None,
    title: str = "",
    subtitle: str = "",
    caption: str = "",
    height: int = 420,
    today: Any = None,
) -> Timeline:
    """A story timeline: each event on a line, its text in a box above or below it, joined by
    a line (a stem); the boxes take as many levels as they need so none overlap, at every
    zoom. For a few dozen to a few hundred events whose text matters: an incident, a release
    history, a project's history.

    Args:
        data: A table with a row per event.
        text: The text of each event: a column, or a template such as
            ``"{time:%H:%M}\\n{title}"`` (a line break gives the box two lines).
        time: The column of times.
        lane: A column of lanes: a story line per lane (by default, one).
        color: A column to color the events by (a kind, a severity), or one color.
        palette: Colors for the categories of ``color``: a palette's name, a list, or a dict.
        symbol: A column to give the events' marks shapes by.
        image: A column of images shown in the boxes, left of the text: links, files or
            bytes (files and bytes are embedded).
        importance: A numeric column: when the boxes do not fit, the more important keep
            theirs.
        stems: The boxes' stems: ``True`` (straight: each box over its event), ``"curved"``
            (a box may move aside, its stem bending, which fits more boxes where events
            crowd), or a [`Stem`][anytimeline.Stem] with the widest a box gets.
        tooltip: Columns shown when hovering an event or its box.
        title: Shown above the timeline.
        subtitle: A line under the title.
        caption: A line under the chart: its source, a note.
        height: Height in pixels.
        today: A time to mark with a line labeled "today" (e.g. ``datetime.now()``).

    Returns:
        The timeline: show it as the last expression of a cell.
    """
    plot = Timeline(
        title=title,
        subtitle=subtitle,
        caption=caption,
        height=height,
        lane_names=lane is not None,
        sort="table",
    )
    plot.events(
        data,
        time=time,
        lane=lane,
        text=text,
        stems=stems,
        color=color,
        palette=palette,
        symbol=symbol,
        image=image,
        importance=importance,
        tooltip=tooltip,
        name="events",
    )
    if today is not None:
        plot.annotate(today, text="today")
    return plot


def compare_traces(
    before: Any,
    after: Any,
    *,
    id: str = "span_id",
    parent: str = "parent_id",
    start: str = "start",
    end: str = "end",
    by: Sequence[str] | None = None,
    threshold: float = 0.1,
    title: str = "",
    subtitle: str = "",
    caption: str = "",
    height: int = 0,
) -> Timeline:
    """Two traces compared span by span: the second's waterfall, each span colored by what
    changed (added, removed, slower, faster, the same), the first's span behind it in gray,
    and the change in its tooltip and bar. The spans are matched as
    [`traces.compare`][anytimeline.traces.compare] matches them; times are from each trace's
    start.

    Args:
        before: A table with a row per span of the first trace (e.g. ``read_otlp(...).spans``
            of one trace).
        after: A table with a row per span of the second trace.
        id: The column of span ids.
        parent: The column of parent span ids (missing for a root).
        start: The column of start times.
        end: The column of end times.
        by: The columns that name a span: by default ``service`` and ``name`` (those of
            them in the tables).
        threshold: How much longer (as a fraction: 0.1 is 10%) a span must take to be
            "slower"; as much shorter, "faster".
        title: Shown above the chart.
        subtitle: A line under the title.
        caption: A line under the chart: its source, a note.
        height: Height in pixels; 0 sizes the chart to its spans.

    Returns:
        The chart: show it as the last expression of a cell.
    """
    diff = traces.compare(
        before, after, id=id, parent=parent, start=start, end=end, by=by, threshold=threshold
    )
    names = [c for c in ("service", "name") if c in diff] if by is None else list(by)
    plot = Timeline(title=title, subtitle=subtitle, caption=caption, height=height)
    # the first trace's spans, behind the second's
    plot.intervals(
        diff,
        start="before_start",
        end="before_end",
        lane="span_id",
        color="#a0a0a0",
        opacity=0.45,
        height=0.9,
        overlap="overlay",
        tooltip=[*names, "before"],
        select=False,
        name="before",
    )
    plot.spans(
        diff,
        lane=names[-1],
        color="change",
        palette={c: traces.CHANGE_COLORS[c] for c in traces.CHANGES},
        text="difference",
        tooltip=[*names, "change", "before", "after", "difference"],
        expand="all",
        critical_path=False,
        height=0.5,
        name="spans",
    )
    return plot
