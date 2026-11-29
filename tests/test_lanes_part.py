"""Timeline.lanes (parts.Lanes): checked, sent in the spec (``lanes.layout``) for the browser
and pictures, and changed without making the layers again. The browser draws it
(interaction.spec.ts)."""

from __future__ import annotations

import re

import numpy as np
import pytest

from anytimeline import Lanes, Timeline

T0 = np.datetime64("2026-10-12T08:00", "ns")
LONG = "inventory and stock reservations"


def plot(**options: object) -> Timeline:
    data = {
        "t": T0 + (np.arange(8) * 600e9).astype("timedelta64[ns]"),
        "lane": ["a", "b", "c", LONG] * 2,
    }
    return Timeline(**options).events(data, time="t", lane="lane")  # ty: ignore[invalid-argument-type]


def test_lanes_are_checked() -> None:
    assert Lanes(height=20, width=120.5, wrap=True).to_spec() == {
        "height": 20,
        "width": 120.5,
        "wrap": True,
        "heights": None,
    }
    with pytest.raises(ValueError, match="height is at least 6"):
        Lanes(height=3)
    with pytest.raises(ValueError, match="width is at least 12"):
        Lanes(width=0)
    with pytest.raises(TypeError, match="number of pixels"):
        Lanes(height="28")  # ty: ignore[invalid-argument-type]
    with pytest.raises(TypeError, match="number of pixels"):
        Lanes(width=True)
    with pytest.raises(TypeError, match="True or False"):
        Lanes(wrap=1)  # ty: ignore[invalid-argument-type]
    with pytest.raises(TypeError, match="lanes must be a Lanes"):
        Timeline(lanes=28)  # ty: ignore[invalid-argument-type]
    assert Timeline(lanes=None).lanes == Lanes()


def test_the_spec_carries_the_lanes_and_a_change_keeps_the_layers() -> None:
    p = plot(lanes=Lanes(height=30))
    assert p._spec["lanes"]["layout"] == {
        "height": 30,
        "width": None,
        "wrap": False,
        "heights": None,
    }
    w = p.widget
    buffers = dict(p._buffers)
    p.lanes = p.lanes.replace(wrap=True)
    assert p._buffers == buffers  # nothing made again
    assert w._spec["lanes"]["layout"]["wrap"] is True
    assert p._scene is not None
    assert p._scene.spec["lanes"]["layout"]["wrap"] is True  # (pictures read it)
    p.events({"t": [T0], "lane": ["z"]}, time="t", lane="lane", name="more")
    assert p._spec["lanes"]["layout"]["wrap"] is True


def _svg_height(svg: str) -> float:
    return float(re.search(r'<svg[^>]* height="([\d.]+)"', svg)[1])  # ty: ignore[not-subscriptable]


def _names(svg: str) -> list[tuple[float, float, str]]:
    """The lanes' names: x, y and text of the text elements right-aligned at the gutter."""
    found = re.findall(r'<text x="([\d.]+)" y="([\d.]+)"[^>]*text-anchor="end"[^>]*>([^<]*)<', svg)
    return [(float(x), float(y), t) for x, y, t in found]


def test_pictures_take_the_lanes_height_and_width() -> None:
    base = plot().to_svg(width=800)
    tall = plot(lanes=Lanes(height=60)).to_svg(width=800)
    short = plot(lanes=Lanes(height=10)).to_svg(width=800)
    # a picture shows every lane at that height (4 lanes: 240 px, 40 px)
    assert _svg_height(tall) - _svg_height(short) == pytest.approx(4 * 50)
    assert _svg_height(base) != _svg_height(tall)
    narrow = plot(lanes=Lanes(width=60)).to_svg(width=800)
    xs = {x for x, _, t in _names(narrow) if t in ("a", "b", "c")}
    assert xs == {52}  # the names end 8 px left of a 60 px column
    assert any(t.endswith("…") for *_, t in _names(narrow))  # the long name is cut


def test_pictures_wrap_long_names() -> None:
    one = [t for *_, t in _names(plot(lanes=Lanes(width=140, height=40)).to_svg(width=800))]
    assert LONG not in one
    assert any(t.endswith("…") for t in one)
    wrapped = _names(plot(lanes=Lanes(width=140, height=40, wrap=True)).to_svg(width=800))
    lines = [(y, t) for _, y, t in wrapped if t not in ("a", "b", "c", "lane")]
    assert [t for _, t in lines] == ["inventory and stock", "reservations"]
    assert lines[1][0] - lines[0][0] == 15  # a line apart (12 px text), around the lane's middle
    # a lane too low for two lines keeps one
    low = _names(plot(lanes=Lanes(width=140, height=24, wrap=True)).to_svg(width=800))
    assert len([t for *_, t in low if t not in ("a", "b", "c", "lane")]) == 1


def regions(**options: object) -> Timeline:
    data = {
        "t": T0 + (np.arange(6) * 600e9).astype("timedelta64[ns]"),
        "service": ["api", "db", "api", "db", "web", "web"],
        "region": ["eu-west", "us-east", "eu-west", "us-east", "ap-south", "ap-south"],
        "hosts": [3, 12, 3, 12, 1200, 1200],
    }
    return Timeline(**options).events(data, time="t", lane="service")  # ty: ignore[invalid-argument-type]


def test_a_label_names_the_lanes_from_their_columns() -> None:
    p = regions(lanes=Lanes(label="{service} ({region}, {hosts:,} hosts)"))
    assert p._spec["lanes"]["names"] == [
        "api (eu-west, 3 hosts)",
        "db (us-east, 12 hosts)",
        "web (ap-south, 1,200 hosts)",
    ]
    assert p._spec["lanes"]["labels"] is None  # (one line each)
    # lines: the names' column draws them; everything else writes them on one line
    p = regions(lanes=Lanes(label="{service}\n{region}"))
    assert p._spec["lanes"]["labels"] == ["api\neu-west", "db\nus-east", "web\nap-south"]
    assert p._spec["lanes"]["names"] == ["api eu-west", "db us-east", "web ap-south"]
    # lane_order still takes the lanes' values
    p = regions(lanes=Lanes(label="{region}"), lane_order=["web"])
    assert p._spec["lanes"]["names"][0] == "ap-south"


def test_a_label_is_checked_and_changes_the_names() -> None:
    with pytest.raises(TypeError, match="template"):
        Lanes(label=3)  # ty: ignore[invalid-argument-type]
    with pytest.raises(ValueError, match="names no column"):
        Lanes(label="lane")
    with pytest.raises(ValueError, match="not a template"):
        Lanes(label="{service")
    with pytest.raises(ValueError, match="no layer has: \\['zone'\\]"):
        regions(lanes=Lanes(label="{zone}"))
    p = regions()
    assert p._spec["lanes"]["names"] == ["api", "db", "web"]
    p.lanes = Lanes(label="{region}")
    assert p._spec["lanes"]["names"] == ["eu-west", "us-east", "ap-south"]
    with pytest.raises(ValueError, match="no layer has"):
        p.lanes = Lanes(label="{zone}")
    assert p.lanes == Lanes(label="{region}")  # as it was
    p.lanes = p.lanes.replace(label=None)
    assert p._spec["lanes"]["names"] == ["api", "db", "web"]


def test_pictures_draw_a_labels_lines() -> None:
    svg = regions(lanes=Lanes(label="{service}\n{region}", height=40)).to_svg(width=700)
    found = [(y, t) for _, y, t in _names(svg) if t != "service"]
    assert [t for _, t in found] == ["api", "eu-west", "db", "us-east", "web", "ap-south"]
    assert found[1][0] - found[0][0] == 15
    # no room for a second line: the first, ending in "…"
    low = regions(lanes=Lanes(label="{service}\n{region}", height=20)).to_svg(width=700)
    assert [t for *_, t in _names(low) if t != "service"] == ["api…", "db…", "web…"]


# ------------------------------------------------------------------ Lanes(heights=)


def test_heights_are_checked() -> None:
    assert Lanes(heights={"db": 2, 7: 0.5}).heights == {"db": 2.0, "7": 0.5}
    assert Lanes(heights={}).heights is None
    with pytest.raises(TypeError, match="weight by lane name"):
        Lanes(heights=[2, 1])  # ty: ignore[invalid-argument-type]
    with pytest.raises(TypeError, match="height of 'db' is a number"):
        Lanes(heights={"db": "2"})  # ty: ignore[invalid-argument-type]
    with pytest.raises(TypeError, match="is a number"):
        Lanes(heights={"db": True})
    with pytest.raises(ValueError, match=r"from 0\.1 to 100"):
        Lanes(heights={"db": 0})
    with pytest.raises(ValueError, match=r"from 0\.1 to 100"):
        Lanes(heights={"db": 500})
    hash(Lanes(heights={"db": 2}))  # (a part is hashable; its weights are left out)
    assert Lanes(heights={"db": 2}) == Lanes(heights={"db": 2.0})


def test_the_spec_carries_a_weight_per_lane_in_the_lanes_order() -> None:
    p = plot(lanes=Lanes(heights={"b": 3, LONG: 0.5, "nowhere": 9}))
    names = p._spec["lanes"]["names"]
    weights = dict(zip(names, p._spec["lanes"]["layout"]["heights"], strict=True))
    assert weights == {"a": 1.0, "b": 3.0, "c": 1.0, LONG: 0.5}
    # names no lane has alone: every lane the same height
    assert plot(lanes=Lanes(heights={"nowhere": 2}))._spec["lanes"]["layout"]["heights"] is None
    # changed: the layout only, nothing made again
    buffers = dict(p._buffers)
    p.lanes = p.lanes.replace(heights={"a": 2})
    assert p._buffers == buffers
    assert p._spec["lanes"]["layout"]["heights"][names.index("a")] == 2.0
    # a lane brought by a later layer takes its weight then
    p.lanes = Lanes(heights={"z": 4})
    assert p._spec["lanes"]["layout"]["heights"] is None
    p.events({"t": [T0], "lane": ["z"]}, time="t", lane="lane", name="more")
    names = p._spec["lanes"]["names"]
    assert p._spec["lanes"]["layout"]["heights"][names.index("z")] == 4.0


def _bands(svg: str) -> list[tuple[float, float]]:
    """The lanes' bands (every other lane's tinted rectangle, after the background): y and
    height."""
    found = re.findall(r'<rect x="0" y="([\d.]+)" width="[\d.]+" height="([\d.]+)"', svg)
    return [(float(y), float(h)) for y, h in found[1:]]


def test_pictures_draw_lanes_of_their_own_heights() -> None:
    # Lanes(height=) and weights: a lane is its weight × height
    svg = plot(lanes=Lanes(height=20, heights={"b": 3})).to_svg(width=800)
    even = plot(lanes=Lanes(height=20)).to_svg(width=800)
    assert _svg_height(svg) - _svg_height(even) == pytest.approx(2 * 20)
    # the second lane (b) is the first band: 60 px high
    assert _bands(svg)[0][1] == pytest.approx(60)
    # b's name is in the middle of its taller row, the lanes under it lower
    ys = {t: y for _, y, t in _names(svg)}
    ys_even = {t: y for _, y, t in _names(even)}
    assert ys["b"] - ys_even["b"] == pytest.approx(20, abs=1)
    assert ys["c"] - ys_even["c"] == pytest.approx(40, abs=1)
    # the plot's own height shared out: b three units of six
    shared = plot(height=300, lanes=Lanes(heights={"b": 3})).to_svg(width=800)
    (_, b_h), *_ = _bands(shared)
    rest = _bands(plot(height=300).to_svg(width=800))[0][1]
    assert b_h == pytest.approx(rest * 4 / 6 * 3, rel=0.02)
