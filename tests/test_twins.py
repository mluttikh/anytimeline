"""Twins: Python's ports of the browser's time axis, level choice, dodging and stem layout
(``axis``, ``image``, ``stems``) give the browser's answers on the cases of
``tests/fixtures/twins.json``, which ``js/test/twins.test.ts`` writes and checks against the
browser's code (``UPDATE_TWINS=1 npm test``)."""

from __future__ import annotations

import json
import math
import re
from pathlib import Path

import numpy as np
import pytest

from anytimeline import axis, image, measuring, media, plot, stems
from anytimeline.styling import PATTERNS, SYMBOLS

ROOT = Path(__file__).resolve().parent.parent
TWINS = json.loads((ROOT / "tests" / "fixtures" / "twins.json").read_text(encoding="utf-8"))


def _num(v: object) -> float:
    return {"Infinity": math.inf, "-Infinity": -math.inf}.get(v, v)  # ty: ignore[invalid-explicit-return]


def test_the_constants_are_the_browsers() -> None:
    c = TWINS["constants"]
    for name in (
        "PAD_RIGHT", "PAD_BOTTOM", "MIN_LANE", "AUTO_LANE", "LABEL_BUDGET", "ROUTE_BUDGET",
        "GAP_PX", "BIN_PX", "BIN_FILL", "MERGE_PX", "MAX_ROWS", "MIN_STEP", "LEGEND_ITEMS",
        "PATTERN_STEP", "PATTERN_WIDTH", "PATTERN_DOT", "PATTERN_INK",
    ):  # fmt: skip
        assert getattr(image, name) == c[name], name
    assert list(SYMBOLS) == c["SYMBOLS"]
    assert list(PATTERNS) == c["PATTERNS"]
    assert c["ICON_FROM"] == image.ICON_FROM
    assert [[list(pt) for pt in poly] for poly in image.ICON_POLYGONS] == c["ICON_POLYGONS"]
    assert c["ICON_PARTS"] == image.ICON_PARTS
    assert c["PERSON"] == image.PERSON
    assert c["IMAGE_LINES"] == stems.IMAGE_LINES
    assert c["NO_IMAGE"] == stems.NO_IMAGE == media.NONE
    assert c["TABLE_ROWS"] == plot.TABLE_ROWS
    assert c["PIN_ROOM"] == image.PIN_ROOM


def test_the_themes_are_the_stylesheets() -> None:
    css = (ROOT / "js" / "src" / "widget.css").read_text(encoding="utf-8")
    blocks = re.findall(r"\{([^{}]*--atl-bg[^{}]*)\}", css)
    found = [dict(re.findall(r"--atl-([a-z]+):\s*([^;]+);", b)) for b in blocks]
    for name, theme in image.THEMES.items():
        want = next(f for f in found if f["bg"] == theme.bg)
        for key in ("bg", "text", "muted", "grid", "band", "select", "accent", "border"):
            assert want[key] == getattr(theme, key), (name, key)
        r, g, b = image._rgb(theme.panel[0])
        assert want["panel"] == f"rgba({r}, {g}, {b}, {theme.panel[1]})", name


@pytest.mark.parametrize(
    "case",
    TWINS["axis"],
    ids=lambda c: f"{c['spec']['kind']}-{c['spec']['timezone']}-{c['right'] - c['left']:.3g}",
)
def test_axis(case: dict) -> None:
    ax = axis.TimeAxis(case["spec"])
    t = ax.ticks(case["left"], case["right"], case["width"])
    assert t.pinned == case["pinned"]
    want = [float(x) for x in case["grid"]]
    np.testing.assert_allclose([g.x for g in ax.grid_ticks(t)], want, rtol=1e-12, atol=1e-9)
    assert [m.label for m in t.minor] == [m[1] for m in case["minor"]]
    assert [c.label for c in t.context] == [c[1] for c in case["context"]]
    # (JSON writes large whole numbers as integers)
    want = [float(m[0]) for m in case["minor"]]
    np.testing.assert_allclose([m.x for m in t.minor], want, rtol=1e-12, atol=1e-9)
    want = [float(c[0]) for c in case["context"]]
    np.testing.assert_allclose([c.x for c in t.context], want, rtol=1e-12, atol=1e-9)
    mid = (case["left"] + case["right"]) / 2
    assert [ax.format_full(case["left"]), ax.format_full(mid)] == case["full"]
    span = case["right"] - case["left"]
    assert [ax.format_span(span), ax.format_span(span / 7)] == case["span"]


def test_numbers() -> None:
    got = [[v, p, axis.fmt_number(v, p)] for v, p, _ in TWINS["numbers"]]
    assert got == TWINS["numbers"]


def test_durations() -> None:
    got = [[v, s, e, g, axis.format_duration(v, s, e, g)] for v, s, e, g, _ in TWINS["durations"]]
    assert got == TWINS["durations"]


def test_nice_steps() -> None:
    assert [[r, i, axis.nice_step(r, i)] for r, i, _ in TWINS["nice"]] == TWINS["nice"]


def test_level_choice() -> None:
    got = [
        [top, s, image.events_level(top, s), image.values_level(top, s), image.bars_level(top, s)]
        for top, s, *_ in TWINS["levels"]
    ]
    assert got == TWINS["levels"]


@pytest.mark.parametrize("case", TWINS["dodge"], ids=lambda c: f"{len(c['xs'])}-{c['laneH']}")
def test_dodge(case: dict) -> None:
    lane_h, size = case["laneH"], case["size"]
    rows = image.rows_for(lane_h, size, image.spacing(lane_h, size, math.inf))
    assert rows == case["rows"]
    dy = image.dodge(np.asarray(case["xs"]), size * 0.85, rows)
    assert dy.tolist() == case["dy"]
    assert image.spacing(lane_h, size, float(np.abs(dy).max())) == pytest.approx(
        case["step"], rel=1e-12
    )


@pytest.mark.parametrize(
    "case", TWINS["stems"], ids=lambda c: f"{len(c['items'])}-{c['space']['shape']}"
)
def test_stems(case: dict) -> None:
    items = [
        stems.StemItem(it["index"], it["x"], it["w"], it["importance"]) for it in case["items"]
    ]
    space = case["space"]
    placed = stems.place_stems(items, **space)
    want = case["placed"]
    assert [(p.index, p.level) for p in placed] == [(p["index"], p["level"]) for p in want]
    np.testing.assert_allclose(
        [(p.x0, p.cx) for p in placed], [(p["x0"], p["cx"]) for p in want], atol=1e-9
    )
    boxed = {p.index for p in placed}
    hidden = [(it.index, it.x) for it in items if it.index not in boxed]
    clusters = stems.cluster_hidden(hidden, 48, [it.x for it in items if it.index in boxed])
    assert [(c.indices, c.x0, c.x1) for c in clusters] == [
        (c["indices"], c["x0"], c["x1"]) for c in case["clusters"]
    ]


def test_wrapping() -> None:
    def measure(s: str) -> float:
        return len(s) * 6.5 + len(re.findall("[mwMW]", s)) * 3

    for text, width, lines, want in TWINS["wrap"]:
        w = math.inf if width is None else width
        assert stems.wrap_text(text, w, lines, measure) == want, (text, width, lines)
    for name, room, most, wrap, want in TWINS["lane_lines"]:
        assert image.lane_lines(name, room, most, wrap, measure) == want, (name, room, most, wrap)
    for lane_h, box_h, start, levels, up, down in TWINS["stem_levels"]:
        assert stems.levels_for(lane_h, box_h, 7, start) == levels
        assert stems.level_offset(2, box_h, 7, start) == up
        assert stems.level_offset(-1, box_h, 7, start) == down


def test_zones_before_1970() -> None:
    # (datetime.fromtimestamp fails before 1970 on Windows)
    ms = -9_307_120_012_877  # 1675-01-25T16:53:07Z, in local mean time:
    assert axis.parts_at(ms, "America/New_York") == (1675, 1, 25, 11, 57, 5)  # -4:56:02
    assert axis.parts_at(ms, "Asia/Kolkata") == (1675, 1, 25, 22, 46, 35)  # +5:53:28


@pytest.mark.parametrize(
    "case", TWINS["measures"], ids=lambda c: f"{c['frame']['laneH']}-{c['geoms'][0]['xa']}"
)
def test_measures(case: dict) -> None:
    f = case["frame"]
    plot = (f["plot"]["x"], f["plot"]["y"], f["plot"]["w"], f["plot"]["h"])
    geoms = [{**g, "value_y": g["valueY"]} for g in case["geoms"]]
    rows = f.get("rowHeights")  # lanes of their own heights
    tops = [sum(rows[:r]) for r in range(len(rows))] if rows else []
    laid, head, foot = image.place_measures(
        geoms, f["fs"], plot, f["laneTop"], f["laneH"], f["headTop"], f["footTop"],
        row_top=(lambda r: tops[r]) if rows else None,
        row_h=(lambda r: rows[r]) if rows else None,
    )  # fmt: skip
    assert (head, foot) == (case["head"], case["foot"])
    got = [[d["place"][0], d["k"], d["y"], d["lx"], d["ly"]] for d in laid]
    for g, w in zip(got, case["laid"], strict=True):
        assert g[:2] == w[:2]
        assert g[2] == pytest.approx(w[2])
        assert (g[3] is None) == (w[3] is None)
        if g[3] is not None:
            assert g[3] == pytest.approx(w[3])
        assert g[4] == pytest.approx(w[4])


def test_measure_text() -> None:
    for spec, text, values, order, want in TWINS["fields"]:
        assert measuring.fill(axis.TimeAxis(spec), text, values, order) == want, (spec, text)


def test_number_formats() -> None:
    for value, spec, want in TWINS["number_formats"]:
        v = math.nan if value is None else value
        assert measuring.format_number(v, spec) == want, (v, spec)


def test_text_colors_on_bars() -> None:
    for under, want in TWINS["inks"]:
        assert image.ink_for(under) == want, under


def test_title_subtitle_and_caption_bands() -> None:
    for (fs, title, subtitle, caption), want in TWINS["bands"]:
        assert list(image.bands(fs, title, subtitle, caption)) == want, fs


def test_the_locales_of_the_cases_are_babels() -> None:
    """The browser's twin cases take Axis.locale from tests/fixtures/locales.json: what
    Python resolves with Babel, still (rewrite it after a Babel update that changes it)."""
    from anytimeline.locales import locale_spec

    fixed = json.loads((ROOT / "tests" / "fixtures" / "locales.json").read_text(encoding="utf-8"))
    for name, spec in fixed.items():
        assert locale_spec(name) == spec, name


def test_patterns() -> None:
    """Bars' patterns: the same lines and dots in a box as the browser's Canvas2D."""
    for case in TWINS["patterns"]:
        for kind, want in enumerate(case["marks"]):
            lines, dots = image.pattern_marks(kind, *case["box"])
            assert lines == pytest.approx(want["lines"]), (case["box"], kind)
            assert dots == pytest.approx(want["dots"]), (case["box"], kind)


def test_bar_text() -> None:
    """Where bars' text goes (label=): the bars' neighbors in a sub-row, and each place."""

    def width(t: str) -> float:
        return len(t) * 7

    def cut(t: str, room: float) -> str:
        if width(t) <= room:
            return t
        n = len(t)
        while n > 0 and width(t[:n] + "…") > room:
            n -= 1
        return t[:n] + "…" if n >= image.MIN_CUT else ""

    words = ["build", "deploy to production", "QA", "review the release notes", "x"]
    for k, case in enumerate(TWINS["bar_text"]):
        bars = [image.TextBar(b["x0"], b["x1"], b["cy"], b["h"], b["above"]) for b in case["bars"]]
        image.neighbors(bars)
        for b, want in zip(bars, case["bars"], strict=True):
            assert (b.prev, b.next) == (_num(want["prev"]), _num(want["next"]))
        for i, (b, row) in enumerate(zip(bars, case["placed"], strict=True)):
            for at, want in zip(("inside", "left", "right", "above", "auto"), row, strict=True):
                got = image.place_bar_text(
                    words[(i + k) % len(words)], at, b, 0, 700, 11, width, cut
                )
                if want is None:
                    assert got is None, (k, i, at)
                    continue
                assert got is not None, (k, i, at)
                assert (got.text, got.inside) == (want["text"], want["inside"]), (k, i, at)
                assert got.x == pytest.approx(want["x"])
                assert got.y == pytest.approx(want["y"])
