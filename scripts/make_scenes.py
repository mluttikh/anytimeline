"""Write the scenes of the visual tests: each plot's spec, synced settings and buffers.

    uv run python scripts/make_scenes.py            # the scenes of the visual tests
    uv run python scripts/make_scenes.py --million  # also a million events (perf.spec.ts)

The browser harness (js/test/visual/harness.html) plays the notebook's part: it answers
the plot's requests for buffers from the scene file.
"""

from __future__ import annotations

import base64
import json
import subprocess
import sys
from pathlib import Path

import numpy as np

from anytimeline import Route, Timeline, end, gantt, levels, save_html, start, story
from anytimeline.synthetic import (
    incident,
    instants,
    service_health,
    service_log,
    service_metrics,
    traces,
)

OUT = Path(__file__).resolve().parent.parent / "js" / "test" / "visual" / "scenes"


def write(name: str, plot: Timeline, **traits: object) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    state = {
        "_spec": plot._spec,
        "title": plot.title,
        "subtitle": plot.subtitle,
        "caption": plot.caption,
        "_description": plot._description,
        "height": plot.height,
        "xscale": plot.xscale,
        "hover": plot.hover,
        "card": plot.card,
        "animate": plot.animate,
        "legend_counts": plot.legend_counts,
        "overview": plot.overview,
        "hidden": plot.hidden,
        "hidden_lanes": plot.hidden_lanes,
        "pinned": plot.pinned,
        "shown": plot.shown,
        "legend": plot.legend,
        "toolbar": plot.toolbar,
        "selection_mode": plot.selection_mode,
        "tool": plot.tool,
        "font_size": plot.font_size,
        "_marks": {k: base64.b64encode(v).decode() for k, v in plot._marks.items()},
        "_zoom": plot._zoom,
        "_notes": plot._notes,  # annotations, lines, measures (gantt's "today")
        "_theme": plot._theme,
        "cursor": plot.cursor,
        **traits,
    }
    buffers = {k: base64.b64encode(v).decode() for k, v in plot._buffers.items()}
    (OUT / f"{name}.json").write_text(
        json.dumps({"state": state, "buffers": buffers}), encoding="utf-8"
    )
    print(f"{name}: {sum(len(b) for b in plot._buffers.values()) / 1e6:.2f} MB")


def script_once(*plots: Timeline) -> None:
    """A page of your own (html_script.spec in html_display.spec.ts): the drawing code once in
    its <head> (html_script), plots without it (script=False), one plot with it, and a plot
    for the test to add later."""
    from anytimeline import html_script

    plain = [p.to_html(full_html=False, script=False) for p in plots]
    body = "\n".join([*plain, plots[0].to_html(full_html=False)])
    (OUT / "html_script.html").write_text(
        "<!doctype html>\n<html><head><meta charset='utf-8'>"
        f"{html_script()}</head><body>\n{body}\n</body></html>",
        encoding="utf-8",
    )
    (OUT / "html_script_later.json").write_text(json.dumps(plain[-1]), encoding="utf-8")


def notebook_outputs(*plots: Timeline) -> None:
    """Plots shown as HTML in a notebook (display="html"), for html_display.spec.ts: their
    outputs in a page (as an exported notebook has them, and as text for the test to put in
    a page the way JupyterLab does), and a notebook run and exported by nbconvert."""
    for p in plots:
        p.display = "html"
    outputs = [p._notebook_html() for p in plots]  # what _repr_mimebundle_ shows
    cells = "\n".join(
        f'<div class="jp-OutputArea-output jp-RenderedHTMLCommon">{html}</div>' for html in outputs
    )
    (OUT / "notebook_outputs.html").write_text(
        "<!doctype html>\n<html><head><meta charset='utf-8'></head><body>\n"
        f"{cells}\n</body></html>",
        encoding="utf-8",
    )
    (OUT / "notebook_outputs.json").write_text(json.dumps(outputs), encoding="utf-8")

    import nbformat
    from nbclient import NotebookClient
    from nbconvert import HTMLExporter

    nb = nbformat.v4.new_notebook()
    nb.cells = [
        nbformat.v4.new_code_cell(
            "from anytimeline import Timeline\n"
            "from anytimeline.synthetic import service_log\n"
            'plot = Timeline(title="Exported", display="html")\n'
            'plot.events(service_log(300), lane="service", color="level")'
        ),
        nbformat.v4.new_code_cell(
            'Timeline(title="A widget").events(service_log(50), lane="service")'
        ),
    ]
    NotebookClient(nb, timeout=120, kernel_name="python3").execute(cwd=str(OUT))
    body, _ = HTMLExporter().from_notebook_node(nb)
    (OUT / "nbconvert_export.html").write_text(body, encoding="utf-8")

    app = Path(__file__).resolve().parent.parent / "js" / "test" / "visual" / "apps"
    subprocess.run(
        [
            sys.executable,
            "-m",
            "marimo",
            "export",
            "html",
            str(app / "html_display.py"),
            "-o",
            str(OUT / "marimo_export.html"),
        ],
        check=True,
        capture_output=True,
    )


def main() -> None:
    log = service_log(400, seed=1)
    services = ["gateway", "auth", "api", "cache", "db"]

    plot = Timeline(title="Requests through services", lane_order=services, height=360)
    plot.events(
        log,
        time="time",
        lane="service",
        color="level",
        symbol="event",
        order="seq",
        tooltip=["request", "user", "bytes"],
        palette={"info": "#4c78a8", "warning": "#f58518", "error": "#e45756"},
    )
    write("service_time", plot)
    # every built-in theme as the browser gets it, and one of a reader's own
    # (interaction.spec.ts sets them on a plot)
    from anytimeline import Theme
    from anytimeline.themes import BASES

    specs = {name: Theme(name).to_spec() for name in BASES}  # ty: ignore[invalid-argument-type]
    specs["custom"] = Theme(base="minimal", font="Georgia", accent="#0b7285").to_spec()
    specs["square"] = Theme(radius=0, bar_height=12).to_spec()
    specs["round"] = Theme(radius=8, bar_height=20).to_spec()
    (OUT / "themes.json").write_text(json.dumps(specs), encoding="utf-8")

    def span(*requests: str) -> tuple[np.datetime64, np.datetime64]:
        t = log["time"][np.isin(log["request"], requests)]
        pad = (t.max() - t.min()) // 4
        return t.min() - pad, t.max() + pad

    zoomed = Timeline(title="Overlapping requests, with routes", lane_order=services, height=360)
    zoomed.events(
        log,
        time="time",
        lane="service",
        color="request",
        symbol="event",
        order="seq",
        route=Route("request"),
        text="{event}",
        tooltip=["request"],
    )
    zoomed.zoom_to(*span("r0210", "r0212"))
    rows = np.flatnonzero(log["request"] == "r0211")
    zoomed.selection = {"events": rows.tolist()}
    write("service_routes", zoomed)

    seq = Timeline(
        title="The same requests in order", lane_order=services, xscale="order", height=360
    )
    seq.events(
        log,
        time="time",
        lane="service",
        color="request",
        order="seq",
        route="request",
        text="{event}",
    )
    seq.zoom_to(*span("r0210", "r0212"))
    write("service_sequence", seq)

    # the example notebook's first plot on the Order scale: every long gap of a whole log
    overview = Timeline(title="A whole log in order", lane_order=services, xscale="order")
    overview.events(
        service_log(),
        time="time",
        lane="service",
        color="level",
        symbol="event",
        order="seq",
        palette={"info": "#4c78a8", "warning": "#f58518", "error": "#e45756"},
    )
    write("order_overview", overview)

    # a project plan: dependencies, progress, milestones, a marker for today
    plan = {
        "task": [
            "Requirements",
            "Design",
            "Prototype",
            "Review",
            "Build backend",
            "Build frontend",
            "Write docs",
            "Test",
            "Release",
        ],
        "start": np.array(
            [
                "2026-09-01",
                "2026-09-08",
                "2026-09-15",
                "2026-09-29",
                "2026-09-30",
                "2026-10-02",
                "2026-10-05",
                "2026-10-20",
                "2026-11-02",
            ],
            dtype="datetime64[D]",
        ),
        "days": [7, 9, 14, 0, 18, 16, 20, 13, 0],
        "after": [
            None,
            "Requirements",
            "Design",
            "Prototype",
            "Review",
            "Review",
            "Design",
            ["Build backend", "Build frontend"],
            ["Test", "Write docs"],
        ],
        "done": [1.0, 1.0, 1.0, 1.0, 0.6, 0.4, 0.3, 0.0, 0.0],
        "phase": ["plan", "plan", "plan", "plan", "build", "build", "build", "ship", "ship"],
    }
    chart = gantt(
        plan,
        end=None,
        duration="days",
        duration_unit="d",
        depends="after",
        progress="done",
        color="phase",
        text="{task}",
        title="Project plan",
        subtitle="Release 2.0, as of 12 October",
        caption="Source: the project's tracker. Lighter bars: work still to do.",
        today="2026-10-12",
        palette={"plan": "#4c78a8", "build": "#f58518", "ship": "#54a24b"},
    )
    write("gantt_plan", chart)

    # bars against their plan: baselines and deadlines (plan.spec.ts)
    day = np.timedelta64(1, "D")
    first = np.datetime64("2026-10-01")
    planned = {
        "task": ["Design", "Build", "Test"],
        "start": first + np.array([0, 5, 14]) * day,
        "end": first + np.array([4, 15, 19]) * day,
        "planned_start": first + np.array([0, 4, 11]) * day,
        "planned_end": first + np.array([4, 11, 15]) * day,
        "due": first + np.array([5, 13, 20]) * day,
    }
    write(
        "gantt_baseline",
        gantt(planned, baseline_start="planned_start", baseline_end="planned_end", deadline="due"),
    )

    # tasks with sub-tasks: a summary bracket over them, as far done as they are
    # (summary.spec.ts)
    nested = {
        "task": ["Plan", "Design", "Review", "Build", "Backend", "Frontend", "Launch"],
        "parent": [None, "Plan", "Plan", None, "Build", "Build", None],
        "start": first + np.array([0, 0, 4, 0, 5, 7, 19]) * day,
        "end": first + np.array([0, 4, 5, 0, 13, 17, 19]) * day,
        "progress": [np.nan, 1.0, 0.5, np.nan, 0.5, 0.0, np.nan],
    }
    write("gantt_summary", gantt(nested, parent="parent", progress="progress", text="{task}"))

    # measures: each label position, kind of end and extension line, and text fields
    bars = {
        "task": ["fetch", "parse", "store", "index"],
        "start": np.datetime64("2026-10-12T09:00:00", "ms")
        + np.array([0, 1200, 2600, 3100]).astype("timedelta64[ms]"),
        "ms": [900, 1100, 1500, 1300],
    }
    bars["end"] = bars["start"] + np.array(bars["ms"]).astype("timedelta64[ms]")
    looks = Timeline(title="Measures", height=420, lane_order=bars["task"])
    looks.intervals(bars, lane="task", text="{task}")
    looks.measure(end(0), start(1), "{b.task} waits {time:ms}", label="above", ends="ticks")
    looks.measure(start(1), end(1), label="below", ends="dots", at="bottom")
    looks.measure(end(1), start(2), "gap", label="start", ends="none", at="middle")
    looks.measure(start(2), end(2), "{time:s.2}", label="end", extend="lanes", at="header")
    looks.measure(start(3), end(3), "hidden until hover", label="hover", at="footer")
    looks.measure(start(0), end(3), "{a.task} to {b.task}: {time}", label="on", at="header")
    write("measure_looks", looks)

    # measures by rule: the gaps on each machine, each job against a budget (red when over),
    # a chain on one level and a baseline a level apart
    t0 = np.datetime64("2026-10-12T08:00", "m")
    work = {
        "job": ["j1", "j2", "j3", "j4", "j5", "j6", "j7", "j8", "j9"],
        "machine": ["press 1", "press 1", "press 1", "press 2", "press 2", "press 2",
                    "press 3", "press 3", "press 3"],
        "start": t0 + np.array([0, 70, 150, 10, 70, 150, 20, 90, 170]).astype("timedelta64[m]"),
        "minutes": [50, 45, 40, 35, 55, 45, 50, 40, 30],
    }  # fmt: skip
    rules = Timeline(title="Measures by rule", height=420)
    rules.intervals(work, end=None, duration="minutes", duration_unit="min", lane="machine",
                    text="{job}")  # fmt: skip
    rules.measure_gaps(at="middle", text="{time:min}")
    rules.measure_each(rows=[3, 4, 5], at="bottom", limit="50min", text="{a.job} {time:min}")
    rules.measure_chain([start(0), end(0), end(1), end(2)], at="header", ends="ticks")
    rules.measure_from(start(6), [end(6), end(7), end(8)], at="footer", text="{time:min}")
    write("measure_rules", rules)

    # measures of a change between samples: the time with ΔY, the change, and both (an L)
    hours = np.arange(13)
    temp = {
        "time": np.datetime64("2026-10-12T06:00", "m") + (hours * 60).astype("timedelta64[m]"),
        "room": ["lab"] * 13,
        "celsius": [18.0, 18.4, 19.5, 21.0, 22.6, 23.4, 23.8, 23.1, 22.0, 20.4, 19.6, 19.0, 18.7],
    }
    changes = Timeline(title="Measures of a change", height=360)
    changes.values(temp, value="celsius", lane="room", kind="line", name="temp")
    changes.measure(start(0, "temp"), start(3, "temp"), at="header")  # the time, with ΔY
    changes.measure(start(3, "temp"), start(6, "temp"), kind="value", text="{change:+.1f} °C")
    changes.measure(start(7, "temp"), start(10, "temp"), kind="both", ends="ticks")
    write("measure_values", changes)

    # a machine schedule: jobs that overlap on a machine are packed into sub-rows
    rng = np.random.default_rng(5)
    n = 160
    starts = np.sort(rng.integers(0, 3 * 24 * 60, n))
    jobs = {
        "machine": rng.choice([f"press {i}" for i in range(1, 7)], n),
        "start": np.datetime64("2026-10-12T06:00", "m") + starts.astype("timedelta64[m]"),
        "minutes": rng.integers(20, 240, n),
        "product": rng.choice(["A", "B", "C", "D"], n),
    }
    schedule = Timeline(title="Jobs per machine, packed", height=380)
    schedule.intervals(
        jobs,
        end=None,
        duration="minutes",
        duration_unit="min",
        lane="machine",
        color="product",
        text="{product}",
    )
    write("schedule", schedule)

    # bars and events together: the time each request spends in a service (until its next
    # event), and the events themselves
    import polars as pl

    df = pl.DataFrame({k: v[log["request"] < "r0012"] for k, v in log.items()}).sort("time")
    stays = (
        df.with_columns(end=pl.col("time").shift(-1).over("request"))
        .drop_nulls("end")
        .rename({"time": "start"})
    )
    spans = Timeline(title="Time in each service, and the events", lane_order=services, height=320)
    spans.intervals(stays, lane="service", color="request", height=0.45, name="spans", opacity=0.5)
    spans.events(df, time="time", lane="service", color="request", symbol="event", order="seq")
    one = df.filter(pl.col("request") == "r0002")["time"]
    spans.zoom_to(one.min(), one.max())
    write("spans_events", spans)

    tr = traces(8, seed=3)
    bad = tr.spans["trace_id"][list(tr.spans["status"]).index("error")]
    one = {k: v[tr.spans["trace_id"] == bad] for k, v in tr.spans.items()}
    one_events = {k: v[tr.events["trace_id"] == bad] for k, v in tr.events.items()}
    waterfall = Timeline(title="One trace")
    waterfall.spans(one, color="service", tooltip=["service", "status"])
    waterfall.events(
        one_events, time="time", lane="span_id", symbol="name", color="#222222", name="span events"
    )
    write("trace_waterfall", waterfall)

    listing = Timeline(title="Eight traces, folded", height=360)
    listing.spans(tr.spans, color="service", expand=1)
    listing.events(
        tr.events, time="time", lane="span_id", symbol="name", color="#222222", name="span events"
    )
    write("trace_list", listing)
    # states and values on the lanes of the log's events
    services = ["gateway", "auth", "api", "cache", "db"]
    health = service_health()
    metrics = service_metrics()
    full = service_log()  # the log the metrics and health come from
    errors = {k: v[full["level"] != "info"] for k, v in full.items()}
    board = Timeline(title="Health, CPU and problems", lane_order=services, height=420)
    board.states(
        health,
        lane="service",
        palette={"up": "#54a24b", "degraded": "#f58518", "down": "#e45756"},
        opacity=0.25,
        height=1.0,
        tooltip=["reason"],
    )
    board.values(metrics, value="cpu", lane="service", kind="area", ylim=(0, 100), name="cpu %")
    board.events(
        errors,
        time="time",
        lane="service",
        color="level",
        palette={"error": "#c62828", "warning": "#ef6c00"},
        symbol="event",
        name="problems",
    )
    board.zoom_to(np.datetime64("2026-10-12T08:25"), np.datetime64("2026-10-12T08:45"))
    write("service_health", board)

    lat = {
        "time": np.concatenate([metrics["time"]] * 2),
        "service": np.concatenate([metrics["service"]] * 2),
        "quantile": np.repeat(["p50", "p99"], len(metrics["time"])),
        "ms": np.concatenate([metrics["p50_ms"], metrics["p99_ms"]]),
    }
    latency = Timeline(title="Latency per service", lane_order=services, height=380)
    latency.values(lat, value="ms", lane="service", series="quantile", kind="step")
    write("latency_series", latency)

    # groups: a header per host, its lanes under it, one plot
    hosts = np.where(np.isin(full["user"], [f"u{i:02d}" for i in range(30)]), "web-1", "web-2")
    by_host = {**full, "host": hosts}
    other = service_metrics(seed=5)
    cpu = {k: np.concatenate([metrics[k], other[k]]) for k in ("time", "service", "cpu")} | {
        "host": np.repeat(["web-1", "web-2"], [len(metrics["time"]), len(other["time"])])
    }
    grouped = Timeline(title="Two hosts", lane_order=services, height=520)
    grouped.values(cpu, value="cpu", lane="service", group="host", kind="area", name="cpu %")
    grouped.events(
        by_host, time="time", lane="service", group="host", color="level", symbol="event"
    )
    grouped.zoom_to(np.datetime64("2026-10-12T08:20"), np.datetime64("2026-10-12T08:50"))
    write("host_groups", grouped)

    # traces by endpoint: a group per root span's name, each trace folded
    root_name = dict(
        zip(
            tr.spans["trace_id"][tr.spans["parent_id"] == None],  # noqa: E711
            tr.spans["name"][tr.spans["parent_id"] == None],  # noqa: E711
            strict=True,
        )
    )
    endpoint = np.array([root_name[t] for t in tr.spans["trace_id"]], dtype=object)
    by_endpoint = Timeline(title="Traces by endpoint", height=420)
    by_endpoint.spans(
        {**tr.spans, "endpoint": endpoint}, color="service", group="endpoint", expand=1
    )
    write("trace_groups", by_endpoint)

    # two traces compared from their start, in one plot
    roots = tr.spans["parent_id"] == None  # noqa: E711
    took = (tr.spans["end"] - tr.spans["start"])[roots]
    slow, fast = tr.spans["trace_id"][roots][[took.argmax(), took.argmin()]]
    pick = np.isin(tr.spans["trace_id"], [slow, fast])
    pair = {k: v[pick] for k, v in tr.spans.items()}
    pair["which"] = np.where(pair["trace_id"] == slow, "slowest", "fastest")
    compare = Timeline(title="Slowest and fastest, from their start", align="start", height=560)
    compare.spans(pair, color="service", group="which")
    write("trace_compare", compare)

    # linked plots: two plots that zoom together, in a page of their own
    top = Timeline(title="web-1", lane_order=services, height=260)
    top.events({k: v[hosts == "web-1"] for k, v in full.items()}, lane="service", color="level")
    bottom = Timeline(title="web-2: CPU", lane_order=services, height=260)
    bottom.values(other, value="cpu", lane="service", kind="area")
    top.link(bottom)
    top.zoom_to(np.datetime64("2026-10-12T08:20"), np.datetime64("2026-10-12T08:50"))
    bottom.zoom_to(np.datetime64("2026-10-12T08:20"), np.datetime64("2026-10-12T08:50"))
    save_html(OUT / "saved_linked.html", top, bottom)
    script_once(top, bottom)
    notebook_outputs(top, bottom)

    # story timelines: boxes on stems above and below the line
    inc = incident()
    kinds = {
        "deploy": "#4c78a8",
        "alert": "#e45756",
        "page": "#f58518",
        "action": "#54a24b",
        "status": "#9d755d",
    }
    write(
        "story_incident",
        story(
            inc,
            "{time:%H:%M}\n{title}",
            color="kind",
            palette=kinds,
            importance="importance",
            tooltip=["team"],
            title="Checkout incident",
            height=460,
        ),
    )
    write(
        "story_curved",
        story(
            inc,
            "{time:%H:%M}\n{title}",
            color="kind",
            palette=kinds,
            importance="importance",
            stems="curved",
            title="Checkout incident (curved stems)",
            height=460,
        ),
    )
    releases = {
        "time": np.array(
            [
                "2026-01-15",
                "2026-02-02",
                "2026-03-10",
                "2026-03-24",
                "2026-05-05",
                "2026-06-30",
                "2026-07-08",
                "2026-09-01",
                "2026-10-11",
            ],
            dtype="datetime64[D]",
        ),
        "title": [
            "First prototype of event charts drawn with WebGPU in a notebook",
            "Canvas 2D fallback for machines without a usable GPU",
            "Order scale: events by rank, so bursts read as clearly as hours",
            "Time zones and centuries on the axis",
            "Gantt charts with dependencies, progress and milestones",
            "Traces from OpenTelemetry as a waterfall that folds",
            "States and values behind the events of each lane",
            "Groups of lanes, linked plots and pages that work without Python",
            "Story timelines with boxes on stems",
        ],
    }
    write(
        "story_wrapped",
        story(releases, "{time:%b %-d}\n{title}", title="A release history", height=460),
    )

    # images in the boxes (image=): SVG badges, embedded; one event without
    def badge(color: str, letter: str) -> bytes:
        return (
            f'<svg xmlns="http://www.w3.org/2000/svg" width="64" height="48">'
            f'<rect width="64" height="48" fill="{color}"/><text x="32" y="33" font-size="26" '
            f'text-anchor="middle" fill="white" font-family="sans-serif">{letter}</text></svg>'
        ).encode()

    history = {
        "time": np.array(
            ["2026-01-10", "2026-03-02", "2026-05-20", "2026-08-14", "2026-11-01"],
            dtype="datetime64[D]",
        ),
        "title": [
            "Founded in a garage",
            "First customer",
            "Series A",
            "Office in Lisbon",
            "1.0 released",
        ],
        "picture": [
            badge("#2a78d6", "G"),
            None,
            badge("#008300", "A"),
            badge("#eb6834", "L"),
            badge("#6250d6", "1"),
        ],
    }
    write(
        "story_images",
        story(
            history, "{time:%b %Y}\n{title}", image="picture", title="Company history", height=320
        ),
    )
    write(
        "story_teams",
        story(
            inc,
            "{time:%H:%M}\n{title}",
            lane="team",
            color="kind",
            palette=kinds,
            importance="importance",
            title="Checkout incident by team",
            height=640,
        ),
    )

    # colored by numbers: a drag across the legend's color bar shows a range of them
    rng = np.random.default_rng(5)
    write(
        "colored_numbers",
        Timeline(title="Request latency", height=360).events(
            {
                "time": np.datetime64("2026-10-12T08:00", "ns")
                + (np.sort(rng.uniform(0, 3600, 400)) * 1e9).astype("timedelta64[ns]"),
                "lane": rng.choice(["gateway", "auth", "api", "db"], 400),
                "latency": np.round(rng.lognormal(5, 0.6, 400), 1),
            },
            time="time",
            lane="lane",
            color="latency",
            tooltip=["latency"],
        ),
    )

    # colored by numbers and sent as levels (each bin with its lowest and highest number)
    many = 6000
    was, levels.LEVELS_FROM = levels.LEVELS_FROM, 1000
    try:
        write(
            "colored_levels",
            Timeline(title="Latency, binned", height=360).events(
                {
                    "time": np.datetime64("2026-10-12T08:00", "ns")
                    + (np.sort(rng.uniform(0, 3600, many)) * 1e9).astype("timedelta64[ns]"),
                    "lane": rng.choice(["gateway", "auth", "api", "db"], many),
                    "latency": np.round(rng.lognormal(5, 0.6, many), 1),
                },
                time="time",
                lane="lane",
                color="latency",
            ),
        )
    finally:
        levels.LEVELS_FROM = was

    # a legend of many categories: a search box finds them
    hosts = np.array([f"host-{i:02d}" for i in range(40)], dtype=object)
    picked = np.random.default_rng(11).integers(0, 40, 800)
    write(
        "many_categories",
        Timeline(title="40 hosts", height=420).events(
            {
                "time": np.datetime64("2026-10-12T08:00", "ns")
                + (np.arange(800) * 4.5e9).astype("timedelta64[ns]"),
                "lane": np.where(picked < 20, "east", "west"),
                "host": hosts[picked],
            },
            time="time",
            lane="lane",
            color="host",
        ),
    )

    # a page of its own (save_html), for the test that opens it from disk
    saved = Timeline(title="Saved traces")
    saved.spans(tr.spans, color="service", tooltip=["service", "status"], expand=1)
    saved.events(tr.events, time="time", lane="span_id", tooltip=["attributes"], name="span events")
    saved.save_html(OUT / "saved_traces.html")

    # a page of two plots: a tooltip from a template, and one of columns (numbers set right)
    template = Timeline(title="A tooltip from a template", height=240)
    template.events(
        log, time="time", lane="service", color="level", tooltip="{request} · {bytes:,} B\n{user}"
    )
    columns = Timeline(title="A tooltip of columns", height=240)
    columns.events(
        log,
        time="time",
        lane="service",
        color="level",
        tooltip=["request", "bytes"],
        href="https://example.com/requests/{request}",
    )
    save_html(OUT / "saved_template.html", template, columns)

    big = instants(100_000, lanes=30)
    dense = Timeline(title="100,000 events on 30 lanes", height=520)
    dense.events(big, lane="lane", color="value", colormap="viridis", size=5)
    write("dense", dense)

    history = {
        "time": np.array(
            [
                "1066-10-14",
                "1215-06-15",
                "1492-10-12",
                "1789-07-14",
                "1914-06-28",
                "1969-07-20",
                "1989-11-09",
                "2001-09-11",
            ],
            dtype="datetime64[D]",
        ),
        "region": [
            "Europe",
            "Europe",
            "Americas",
            "Europe",
            "Europe",
            "Space",
            "Europe",
            "Americas",
        ],
        "event": [
            "Hastings",
            "Magna Carta",
            "Columbus lands",
            "Bastille",
            "Sarajevo",
            "Moon landing",
            "Berlin Wall",
            "9/11",
        ],
    }
    years = Timeline(title="Centuries", height=240)
    years.events(history, lane="region", text="event", symbol="diamond", size=10)
    write("centuries", years)

    rng = np.random.default_rng(3)
    ns = np.sort(rng.integers(0, 50_000, 300)).astype("timedelta64[ns]")
    nano = Timeline(title="Nanoseconds", height=240)
    nano.events({"time": ns, "cpu": rng.integers(0, 4, 300)}, lane="cpu", symbol="tick", size=12)
    write("nanoseconds", nano)

    steps = Timeline(title="Order only (no clock)", height=220)
    steps.events(
        {
            "step": [1, 2, 3, 4, 5, 6],
            "actor": ["client", "server", "db", "server", "client", "server"],
            "what": ["request", "parse", "query", "render", "receive", "log"],
        },
        time=None,
        order="step",
        lane="actor",
        text="what",
        route=Route("actor", color="theme"),
    )
    write("order_only", steps)

    # fold="day": three days over one 24-hour axis, a group per day (fold.spec.ts)
    day = np.datetime64("2026-10-05T00:00", "s")
    at = [
        day + np.timedelta64(int(d * 86400 + h * 3600), "s")
        for d in range(3)
        for h in (9, 13.5, 17)
    ]
    folded = Timeline(fold="day", height=360)
    folded.events({"time": np.array(at), "lane": ["deploy", "build", "alert"] * 3}, lane="lane")
    write("folded", folded)

    if "--million" in sys.argv:
        million = Timeline(title="1,000,000 events", height=520)
        million.events(instants(1_000_000, lanes=40), lane="lane", color="kind", size=5)
        write("million", million)


if __name__ == "__main__":
    main()
