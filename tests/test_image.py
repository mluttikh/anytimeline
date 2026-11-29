"""Pictures drawn in Python (``Timeline.save_image``, ``to_svg``): every kind of plot draws,
as SVG that slides import as shapes, with what the browser shows in that view."""

from __future__ import annotations

import importlib.util
import re
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np
import pytest
from kinds import every_kind

from anytimeline import Timeline, View, gantt, image, levels
from anytimeline.synthetic import instants, service_log

SVG = "{http://www.w3.org/2000/svg}"

# what PowerPoint, Keynote and Google Slides import as shapes and text: no clip paths, masks,
# filters, patterns, CSS, images or foreign objects (title and desc are read, not drawn)
# (the one exception: a story's images, image=, imported as pictures; tests/test_media.py)
ELEMENTS = {
    "svg",
    "title",
    "desc",
    "defs",
    "linearGradient",
    "stop",
    "g",
    "rect",
    "line",
    "path",
    "text",
}
ATTRIBUTES = {
    "xmlns", "width", "height", "viewBox", "font-family", "transform", "x", "y", "x1", "y1",
    "x2", "y2", "d", "rx", "fill", "fill-opacity", "stroke", "stroke-width", "stroke-opacity",
    "stroke-dasharray", "stroke-linejoin", "stroke-linecap", "font-size", "font-weight",
    "text-anchor", "id", "gradientUnits", "offset", "stop-color", "stop-opacity",
}  # fmt: skip

KINDS = every_kind()


def parse(svg: str) -> ET.Element:
    return ET.fromstring(svg)


def texts(root: ET.Element) -> list[str]:
    return [t.text or "" for t in root.iter(f"{SVG}text")]


@pytest.mark.parametrize("name", list(KINDS))
def test_every_kind_draws_as_svg_slides_import(name: str) -> None:
    svg = KINDS[name].to_svg(width=800)
    root = parse(svg)
    assert root.tag == f"{SVG}svg"
    assert root.get("width") == "800"
    for el in root.iter():
        tag = el.tag.removeprefix(SVG)
        assert tag in ELEMENTS, tag
        assert set(el.attrib) <= ATTRIBUTES, (tag, set(el.attrib) - ATTRIBUTES)
    for el in root.iter(f"{SVG}rect"):
        assert float(el.get("width", "0")) >= 0
        assert float(el.get("height", "0")) >= 0
    for el in root.iter():
        for value in el.attrib.values():
            assert not re.search(r"nan|inf", value, re.IGNORECASE), value


def test_the_picture_has_the_plots_lanes_axis_title_and_legend() -> None:
    plot = KINDS["events"]
    words = texts(parse(plot.to_svg()))
    for lane in ("gateway", "auth", "api", "cache", "db"):
        assert lane in words
    assert "Events" in words  # the title
    assert "level" in words  # the legend
    assert "info" in words
    assert any(re.fullmatch(r"\d\d:\d\d", w) for w in words)  # the time axis


def test_a_view_zooms_and_scrolls_the_picture() -> None:
    log = service_log(400, seed=1)
    plot = Timeline().events(log, lane="service", text="{event}")
    whole = texts(parse(plot.to_svg()))
    t0 = log["time"].min() + np.timedelta64(60, "s")
    zoomed = parse(plot.to_svg(view=View(t0, t0 + np.timedelta64(2, "s"), lanes=("db",))))
    labels = texts(zoomed)
    # fractions of seconds on the axis, the seconds above them, and the events' labels
    assert any(re.fullmatch(r"\.\d00", w) for w in labels)
    assert any(re.fullmatch(r"Oct 12, 2026 08:01:1\d", w) for w in labels)
    assert not any(re.fullmatch(r"\.\d00", w) for w in whole)
    assert "handled" in labels
    # the view set on the plot is the picture's
    plot.view = View(t0, t0 + np.timedelta64(2, "s"))
    assert plot.to_svg() == plot.to_svg(view=plot.view)


def test_the_selection_fades_the_rest_and_rings_what_is_selected() -> None:
    plot = Timeline().events(service_log(50, seed=2), lane="service")
    plain = plot.to_svg()
    plot.selection = {"events": [3, 4]}
    selected = plot.to_svg()
    assert 'fill-opacity="0.2"' in selected
    assert 'fill-opacity="0.2"' not in plain
    # the rings, in the selection's color (the text's: apart from every color of the palette)
    assert 'fill="none" stroke="#1b2430" stroke-width="1.8"' in selected
    assert 'fill="none" stroke="#1b2430" stroke-width="1.8"' not in plain


def test_bars_progress_milestones_and_dependencies() -> None:
    svg = KINDS["gantt"].to_svg()
    root = parse(svg)
    words = texts(root)
    assert "Design" in words
    # milestones are diamonds, dependencies arrows (paths), the line for today dashed and red
    # (the theme's color for a limit passed), on light and on dark
    assert 'stroke="#e03131" stroke-width="1.5" stroke-dasharray="5 3"' in svg
    dark = KINDS["gantt"].to_svg(theme="dark")
    assert 'stroke="#ff6b6b" stroke-width="1.5" stroke-dasharray="5 3"' in dark
    assert len(list(root.iter(f"{SVG}rect"))) > 10


def test_layers_sent_as_levels_draw_their_bins_or_their_marks() -> None:
    plot = KINDS["events_levels"]
    root = parse(plot.to_svg())
    paths = len(list(root.iter(f"{SVG}path")))
    rects = len(list(root.iter(f"{SVG}rect")))
    assert rects > 20 or paths > 0  # bins zoomed out
    lo, hi = plot._spec["time"]["extent"]
    base = plot._base
    assert base is not None
    a = base.to_value(lo + (hi - lo) * 0.5)
    b = base.to_value(lo + (hi - lo) * 0.5005)
    zoomed = plot.to_svg(view=View(a, b))
    assert zoomed != plot.to_svg()


def test_a_selection_fades_the_bins_that_hold_none_of_it(monkeypatch) -> None:
    monkeypatch.setattr(levels, "LEVELS_FROM", 200)
    monkeypatch.setattr(levels, "RAW_MARKS", 50)
    plot = Timeline().events(instants(4000, lanes=6), lane="lane")
    assert 'fill-opacity="0.22"' not in plot.to_svg()
    plot.selection = {"events": [0]}
    svg = plot.to_svg()
    bins = [r for r in parse(svg).iter(f"{SVG}rect") if r.get("fill") == "#2775d4"]
    faded = [r for r in bins if r.get("fill-opacity") == "0.22"]
    assert len(bins) - len(faded) == 1  # the bin of the selected event
    assert len(faded) > 100


def test_dark_theme() -> None:
    svg = KINDS["events"].to_svg(theme="dark")
    assert 'fill="#12171d"' in svg  # the background


def test_story_text_goes_in_boxes_on_stems() -> None:
    svg = KINDS["story"].to_svg(height=420)
    assert 'rx="6"' in svg  # rounded boxes
    assert "C" in "".join(re.findall(r' d="([^"]*)"', svg)) or "stroke-linecap" in svg


def test_save_image_writes_svg(tmp_path: Path) -> None:
    out = KINDS["events"].save_image(tmp_path / "plot.svg")
    assert out == tmp_path / "plot.svg"
    assert out.read_text(encoding="utf-8").startswith("<svg")


@pytest.mark.skipif(importlib.util.find_spec("resvg_py") is None, reason="needs resvg-py")
def test_save_image_writes_png(tmp_path: Path) -> None:
    out = KINDS["gantt"].save_image(tmp_path / "plot.png", width=600, scale=2)
    data = out.read_bytes()
    assert data[:8] == b"\x89PNG\r\n\x1a\n"
    width = int.from_bytes(data[16:20], "big")
    assert width == 1200


def test_wrong_arguments_say_what_is_wrong(tmp_path: Path) -> None:
    plot = KINDS["events"]
    with pytest.raises(ValueError, match=r"\.svg or \.png"):
        plot.save_image(tmp_path / "plot.jpg")
    with pytest.raises(ValueError, match="theme"):
        plot.to_svg(theme="blue")  # ty: ignore[invalid-argument-type]
    with pytest.raises(ValueError, match="width"):
        plot.to_svg(width=50)
    with pytest.raises(ValueError, match="no layers"):
        Timeline().to_svg()


def test_the_same_plot_gives_the_same_picture() -> None:
    plot = KINDS["intervals_packed"]
    assert plot.to_svg() == plot.to_svg()


def test_text_is_never_cut_off() -> None:
    size = 11.0
    gap = 10.0
    # a milestone's text right of it, or left at the plot's right edge, or cut, or left out
    assert image.beside_milestone("Release", 100, gap, 0, 500, size) == ("Release", 110)
    text, x = image.beside_milestone("Release", 480, gap, 0, 500, size) or ("", 0)
    assert text == "Release"
    assert x + image.text_width("Release", size) == pytest.approx(470)
    cut = image.beside_milestone("Release candidate", 60, gap, 0, 130, size)
    assert cut is not None
    assert cut[0].endswith("…")
    assert len(cut[0]) - 1 >= image.MIN_CUT
    assert image.beside_milestone("Release candidate", 20, gap, 0, 40, size) is None
    # text in bars keeps 4 letters or is left out; text that fits stays whole
    assert image._fit("Requirements", 30, size) == ""
    assert image._fit("QA", 30, size) == "QA"
    # a bar with no progress yet is its pale tint: dark text on light, white on dark
    assert image.ink_for([(84, 162, 75)]) == image.INK_DARK  # mid green: 5.1:1, white 3.1:1
    assert image.ink_for([(42, 120, 214)]) == image.INK_LIGHT  # the palette's blue
    assert image.ink_for([(18, 23, 29)]) == image.INK_LIGHT


def test_a_milestone_at_the_right_edge_keeps_its_name_on_its_left() -> None:
    plan = {
        "task": ["Build", "Release"],
        "start": np.array(["2026-09-01", "2026-09-30"], dtype="datetime64[D]"),
        "end": np.array(["2026-09-25", "2026-09-30"], dtype="datetime64[D]"),
    }
    svg = gantt(plan, text="{task}").to_svg(width=600)
    root = parse(svg)
    # the label beside the diamond (not the lane's name, which is right-aligned)
    label = next(
        e
        for e in root.iter(f"{SVG}text")
        if e.text == "Release" and e.get("fill") != "none" and e.get("text-anchor") != "end"
    )
    # the diamond: its path starts at its top, above its middle
    diamond = next(
        e
        for e in root.iter(f"{SVG}path")
        if re.match(r"M[\d.]+ [\d.]+L", e.get("d", "")) and e.get("fill") == "#2775d4"
    )
    top = re.match(r"M([\d.]+)", diamond.get("d", ""))
    assert top is not None
    middle = float(top.group(1))
    end = float(label.get("x", "0")) + image.text_width("Release", 11)
    assert end <= middle  # left of the diamond: right of it there is no room


def test_subtitle_and_caption_in_pictures() -> None:
    plan = {
        "task": ["Build", "Test"],
        "start": np.array(["2026-09-01", "2026-09-20"], dtype="datetime64[D]"),
        "end": np.array(["2026-09-25", "2026-09-30"], dtype="datetime64[D]"),
    }
    plain = gantt(plan, title="Plan", height=300).to_svg(width=600)
    chart = gantt(
        plan, title="Plan", subtitle="Release 2.0", caption="Source: the tracker", height=300
    )
    svg = chart.to_svg(width=600)
    root = parse(svg)
    words = texts(root)
    assert "Release 2.0" in words
    assert "Source: the tracker" in words
    # read, not drawn: the subtitle, the plot's description, the caption
    assert re.search(r"<desc>Release 2\.0 Gantt chart\. .+ Source: the tracker</desc>", svg)
    # height= is the whole picture's: the plot gives the subtitle and caption their room
    assert root.get("height") == parse(plain).get("height") == "300"
    _, sub_h, cap_h = image.bands(12, "Plan", "Release 2.0", "Source: the tracker")
    shift = re.search(r'<g transform="translate\(0 (\d+)\)">', svg)
    assert shift is not None
    assert int(shift.group(1)) == image.bands(12, "Plan", "", "")[0] + sub_h
    caption = next(e for e in root.iter(f"{SVG}text") if e.text == "Source: the tracker")
    assert 300 - cap_h < float(caption.get("y", "0")) < 300
    # sized to its lanes (height 0): taller by the two bands
    auto = gantt(plan, title="Plan", subtitle="Release 2.0", caption="Source: the tracker")
    plain_auto = gantt(plan, title="Plan")
    grow = int(parse(auto.to_svg(width=600)).get("height", "0")) - int(
        parse(plain_auto.to_svg(width=600)).get("height", "0")
    )
    assert grow == sub_h + cap_h
    # a caption too long for one line is cut with …
    chart.caption = "word " * 200
    cut = [w for w in texts(parse(chart.to_svg(width=600))) if w.startswith("word")]
    assert cut[0].endswith("…")


def test_a_picture_carries_the_plot_description_or_alt() -> None:
    t0 = np.datetime64("2026-10-12T08:00", "ns")
    times = t0 + np.array([0, 10, 20, 30, 40, 60], dtype="timedelta64[m]")
    data = {
        "t": times,
        "lane": ["gateway", "auth", "gateway", "db", "gateway", "auth"],
        "level": ["info", "info", "error", "info", "warning", "info"],
    }
    plot = Timeline().events(data, time="t", lane="lane", color="level")
    svg = plot.to_svg(width=600)
    # no title: the kind of chart names it
    assert "<title>Event chart</title>" in svg
    assert plot.describe() in svg
    plot.alt = "Six log events, one error at 08:20."
    svg = plot.to_svg(width=600)
    assert "<desc>Six log events, one error at 08:20.</desc>" in svg
    assert "<title>Six log events, one error at 08:20</title>" in svg


def test_the_axis_shows_a_larger_unit_start_in_the_text_color() -> None:
    t0 = np.datetime64("2026-10-12T18:00", "ns")
    times = t0 + np.array([0, 3, 6, 9, 12], dtype="timedelta64[h]")
    svg = Timeline().events({"t": times}, time="t").to_svg(width=900)
    root = parse(svg)
    ticks = {
        t.text: (t.get("fill"), t.get("font-weight"))
        for t in root.iter(f"{SVG}text")
        if t.text and re.fullmatch(r"\d\d:\d\d", t.text)
    }
    theme = image.THEMES["light"]
    assert ticks["00:00"] == (theme.text, "500")  # midnight: a new day
    others = [v for k, v in ticks.items() if k != "00:00"]
    assert others
    assert all(v == (theme.muted, None) for v in others)


def test_bars_text_goes_where_label_puts_it() -> None:
    """Intervals' label=: a short bar's text beside it in pictures, as in the browser."""
    # two short bars (and a third, without text, far off)
    data = {
        "s": [0.0, 40.0, 99.0],
        "e": [1.0, 41.0, 100.0],
        "lane": ["a", "a", "a"],
        "t": ["deploy", "rollback", ""],
    }

    def texts(**options: object) -> dict[str, float]:
        plot = Timeline().intervals(data, start="s", end="e", lane="lane", text="t", **options)  # ty: ignore[invalid-argument-type]
        svg = plot.to_svg(width=800)
        found = re.findall(r'<text x="([\d.]+)"[^>]*fill="#[0-9a-f]+">(deploy|rollback)<', svg)
        return {t: float(x) for x, t in found}

    assert texts() == {}  # too short for it inside
    right = texts(label="right")
    assert set(right) == {"deploy", "rollback"}
    # left: none left of the first bar (the plot's edge), the second's left of its bar
    left = texts(label="left")
    assert set(left) == {"rollback"}
    assert left["rollback"] + image.text_width("rollback", 11) < right["rollback"] - 5
    assert texts(label="auto") == right  # whole, beside them
    with pytest.raises(ValueError, match="label must be one of"):
        texts(label="below")


def test_bars_patterns_in_pictures() -> None:
    """pattern=: lines or dots in the background's color over the bars, and in the legend."""
    data = {
        "s": [0.0, 5.0, 7.0, 2.0],
        "e": [3.0, 9.0, 8.0, 6.0],
        "lane": ["a", "b", "a", "c"],
        "phase": ["plan", "build", "ship", "plan"],
        "risk": ["low", "high", "low", "low"],
    }

    def strokes(svg: str) -> list[str]:
        """The pattern's paths: stroked in the background's color, a little transparent."""
        return re.findall(r'<path d="([^"]+)" fill="none" stroke="#ffffff" stroke-width="1.2"', svg)

    plain = Timeline().intervals(data, start="s", end="e", lane="lane").to_svg(width=600)
    assert strokes(plain) == []
    one = Timeline().intervals(data, start="s", end="e", lane="lane", pattern="hatch")
    hatched = strokes(one.to_svg(width=600))
    assert len(hatched) == 1  # every bar's lines in one path
    assert hatched[0].count("M") > 20
    # by a column: the patterns in order, or as patterns= says; the legend shows them
    svg = (
        Timeline()
        .intervals(data, start="s", end="e", lane="lane", pattern="risk", patterns={"high": "dots"})
        .to_svg(width=600)
    )
    assert strokes(svg) == []  # "low" is solid, "high" dotted
    dots = re.findall(r'<path d="(M[^"]+)" fill="#ffffff" fill-opacity="0.6"', svg)
    assert dots
    assert ">risk<" in svg
    assert ">high<" in svg
    # colored and patterned by the same column: one legend, each color's pattern beside it
    svg = (
        Timeline()
        .intervals(data, start="s", end="e", lane="lane", color="phase", pattern="phase")
        .to_svg(width=600)
    )
    assert svg.count(">phase<") == 1
    # build solid, plan hatched, ship dotted: the bars' lines, and plan's in the legend
    assert len(strokes(svg)) == 2
    # states too
    health = {"time": [0, 5, 9], "state": ["up", "down", "up"]}
    svg = (
        Timeline()
        .states(health, pattern="state", patterns={"down": "crosshatch"})
        .to_svg(width=600)
    )
    assert strokes(svg)
    with pytest.raises(ValueError, match="neither a column nor a pattern"):
        Timeline().intervals(data, start="s", end="e", lane="lane", pattern="stripes")
    with pytest.raises(ValueError, match="unknown pattern 'stripes'"):
        Timeline().intervals(
            data, start="s", end="e", lane="lane", pattern="risk", patterns=["stripes"]
        )


def test_a_pattern_s_marks_stay_in_its_box() -> None:
    for kind in (1, 2, 3):
        lines, dots = image.pattern_marks(kind, 10.3, 20.7, 61.1, 38.2)
        xs, ys = lines[0::2] + dots[0::2], lines[1::2] + dots[1::2]
        assert xs
        assert all(10.3 - 1e-9 <= x <= 61.1 + 1e-9 for x in xs)
        assert all(20.7 - 1e-9 <= y <= 38.2 + 1e-9 for y in ys)
    assert image.pattern_marks(0, 0, 0, 50, 20) == ([], [])
    assert image.pattern_marks(1, 0, 0, 0, 20) == ([], [])


def test_icons_as_symbols() -> None:
    """symbol="flag", "warning", "deploy", "person": filled icons, given by name only."""
    ev = {
        "time": [3.0, 12.0, 20.0, 26.0],
        "kind": ["deploy", "alert", "page", "release"],
    }
    icons = {"deploy": "deploy", "alert": "warning", "page": "person", "release": "flag"}
    plot = Timeline().events(ev, symbol="kind", color="kind", size=14, symbols=icons)
    svg = plot.to_svg(width=600)
    # filled, never outlined like the open symbols
    marks = re.findall(r'<path d="([^"]+)" fill="(#[0-9a-f]{6})"', svg)
    assert len(marks) >= 4
    assert not any(image._hollow(s) for s in range(13, 17))
    assert all(image._hollow(s) for s in range(8, 13))
    # the warning's "!" is a hole: three polygons, the triangle and two wound the other way
    warning = image.symbol_path(14, 0, 0, 10)
    assert warning.count("M") == 3
    assert warning.count("Z") == 3
    # one legend block: each color with its icon
    assert svg.count(">kind<") == 1
    # a column gets the geometric symbols only: the icons say something
    many = {"time": list(range(20)), "k": [f"c{i}" for i in range(20)]}
    items = Timeline().events(many, symbol="k")._spec["layers"][0]["symbol"]["legend"]["items"]
    assert {it["symbol"] for it in items}.isdisjoint({"flag", "warning", "deploy", "person"})
    assert Timeline().events(ev, symbol="flag")._spec["layers"][0]["symbol"]["value"] == "flag"
