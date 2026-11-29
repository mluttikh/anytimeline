"""Timeline.axis (parts.Axis): checked, sent in the spec (``time.axis``) for the browser and
pictures, and changed without making the layers again. The two axes agree on the options
(test_twins.py); the browser draws them (interaction.spec.ts)."""

from __future__ import annotations

import json
import re
import sys

import numpy as np
import pytest

import anytimeline as atl
from anytimeline import Axis, Timeline, page

T0 = np.datetime64("2026-10-12T08:00", "ns")


def plot(**options: object) -> Timeline:
    data = {
        "t": T0 + (np.arange(7) * 600e9).astype("timedelta64[ns]"),
        "lane": list("aabbccd"),
    }
    return Timeline(**options).events(data, time="t", lane="lane")  # ty: ignore[invalid-argument-type]


def test_an_axis_is_checked() -> None:
    assert Axis(grid=True).grid == "ticks"
    assert Axis(grid=False).grid == "none"
    assert Axis(format={"day": "%a"}).format == {"day": "%a"}
    with pytest.raises(ValueError, match="format takes units"):
        Axis(format={"days": "%a"})  # ty: ignore[invalid-argument-type]
    with pytest.raises(TypeError, match="format by unit"):
        Axis(format={"day": 3})  # ty: ignore[invalid-argument-type]
    with pytest.raises(TypeError, match="strftime format"):
        Axis(format="")
    with pytest.raises(ValueError, match="week_start"):
        Axis(week_start="friday")  # ty: ignore[invalid-argument-type]
    with pytest.raises(ValueError, match="grid"):
        Axis(grid="minor")  # ty: ignore[invalid-argument-type]
    with pytest.raises(ValueError, match="position"):
        Axis(position="left")  # ty: ignore[invalid-argument-type]
    with pytest.raises(TypeError, match="axis must be an Axis"):
        Timeline(axis="%H:%M")  # ty: ignore[invalid-argument-type]
    assert Timeline(axis=None).axis == Axis()


def test_the_spec_carries_the_axis() -> None:
    p = plot(axis=Axis(format="%-H:%M", week_start="sunday", grid="major", position="both"))
    a = p._spec["time"]["axis"]
    assert a == {
        "format": "%-H:%M", "anchor_ns": None, "week_start": "sunday", "grid": "major",
        "position": "both", "locale": None,
    }  # fmt: skip
    assert json.loads(page.data(p))["spec"]["time"]["axis"] == a


def test_relative_to_a_time_or_the_start() -> None:
    start = int(T0.astype("datetime64[ns]").astype(np.int64))
    assert plot(axis=Axis(relative_to="start"))._spec["time"]["axis"]["anchor_ns"] == str(start)
    p = plot(axis=Axis(relative_to="2026-10-12T08:05"))
    assert p._spec["time"]["axis"]["anchor_ns"] == str(start + 300 * 10**9)
    p = plot(axis=Axis(relative_to=T0 + np.timedelta64(90, "s")))
    assert p._spec["time"]["axis"]["anchor_ns"] == str(start + 90 * 10**9)
    # a time of another kind: refused, and the axis stays as it was
    p = plot()
    with pytest.raises(ValueError, match="relative_to must be a time of the data's kind"):
        p.axis = Axis(relative_to=3.5)
    assert p.axis == Axis()
    assert p._spec["time"]["axis"]["anchor_ns"] is None


def test_relative_to_durations_and_not_numbers() -> None:
    d = {"t": np.arange(5) * np.timedelta64(1, "s"), "lane": list("aabbc")}
    p = Timeline(axis=Axis(relative_to=np.timedelta64(2, "s"))).events(d, time="t", lane="lane")
    assert p._spec["time"]["axis"]["anchor_ns"] == str(2 * 10**9)
    n = Timeline(axis=Axis(relative_to="start")).events(
        {"t": [1.0, 2.0], "lane": ["a", "b"]}, time="t", lane="lane"
    )
    assert n._spec["time"]["axis"]["anchor_ns"] is None  # (numbers: absolute)


def test_a_new_axis_keeps_the_layers() -> None:
    p = plot()
    w = p.widget
    buffers = dict(p._buffers)
    p.axis = p.axis.replace(grid="none")
    assert p._buffers == buffers  # nothing made again
    assert w._spec["time"]["axis"]["grid"] == "none"
    assert p._scene is not None
    assert p._scene.spec["time"]["axis"]["grid"] == "none"  # (pictures read it)
    # and a later layer keeps it
    p.events({"t": [T0], "lane": ["z"]}, time="t", lane="lane", name="more")
    assert p._spec["time"]["axis"]["grid"] == "none"


def test_a_default_axis_for_the_session() -> None:
    with atl.defaults(plot={"axis": Axis(grid="major")}):
        assert Timeline().axis.grid == "major"
    assert Timeline().axis == Axis()


def test_pictures_draw_the_axis_options() -> None:
    def svg(axis: Axis) -> str:
        return plot(axis=axis).to_svg(width=700)

    assert ">8:20<" in svg(Axis(format="%-H:%M"))
    assert ">08:20<" in svg(Axis())
    rel = svg(Axis(relative_to="start"))
    assert ">T+20 min<" in rel
    assert "T0 = 2026-10-12 08:00:00 UTC" in rel
    lines = svg(Axis()).count('stroke="#e6e9ed"')
    assert svg(Axis(grid="none")).count('stroke="#e6e9ed"') < lines


def test_pictures_put_the_axis_above_below_or_both() -> None:
    def picture(position: str) -> tuple[float, list[float], list[float]]:
        """The picture's height, the y of its "08:20" tick labels, and of its lanes' names."""
        svg = plot(axis=Axis(position=position)).to_svg(width=700)  # ty: ignore[invalid-argument-type]
        height = float(re.search(r'<svg[^>]* height="([\d.]+)"', svg)[1])  # ty: ignore[not-subscriptable]
        ticks = [float(y) for y in re.findall(r'<text[^>]* y="([\d.]+)"[^>]*>08:20<', svg)]
        lanes = [float(y) for y in re.findall(r'<text[^>]* y="([\d.]+)"[^>]*>[a-d]<', svg)]
        return height, ticks, lanes

    h_top, top, lanes_top = picture("top")
    h_bottom, bottom, lanes_bottom = picture("bottom")
    h_both, both, _ = picture("both")
    assert len(top) == len(bottom) == 1
    assert len(both) == 2
    assert top[0] < min(lanes_top)  # above the lanes
    assert bottom[0] > max(lanes_bottom)  # below them
    assert both[0] == top[0]
    assert both[1] > max(lanes_top)
    # the plot makes room for a second axis; one axis at either end takes the same room
    assert h_bottom == h_top
    assert h_both > h_top
    assert min(lanes_bottom) < min(lanes_top)


def test_a_locale_is_checked_and_sent_resolved() -> None:
    with pytest.raises(TypeError, match="locale's name"):
        Axis(locale="")
    with pytest.raises(ValueError, match="not one Babel knows"):
        Axis(locale="xx-YY")
    a = plot(axis=Axis(locale="nl-NL"))._spec["time"]["axis"]["locale"]
    assert a["months"][9] == "okt"
    assert a["weekdays"][0] == "zo"  # from Sunday, as the axis counts
    assert a["day"] == "%a %-d %b %Y"
    assert plot()._spec["time"]["axis"]["locale"] is None


def test_a_locale_needs_babel(monkeypatch: pytest.MonkeyPatch) -> None:
    from anytimeline import locales

    locales.locale_spec.cache_clear()
    monkeypatch.setitem(sys.modules, "babel", None)
    with pytest.raises(ImportError, match=r"anytimeline\[locale\]"):
        Axis(locale="de")
    monkeypatch.undo()
    locales.locale_spec.cache_clear()


def test_cldr_patterns_become_the_axis_codes() -> None:
    from anytimeline.locales import cldr_to_strftime

    assert cldr_to_strftime("E d MMM y") == "%a %-d %b %Y"
    assert cldr_to_strftime("EEEE, d. MMMM y") == "%A, %-d. %B %Y"
    assert cldr_to_strftime("LLLL y 'г'.") == "%OB %Y г."
    assert cldr_to_strftime("h:mm a") == "%-I:%M %p"
    assert cldr_to_strftime("d 'de' MMMM 'de' y") == "%-d de %B de %Y"
    assert cldr_to_strftime("'o''clock' 100%") == "o'clock 100%%"
    assert cldr_to_strftime("G y MMM") == "%Y %b"  # an era: no code, left out


def test_pictures_write_the_locales_names() -> None:
    svg = plot(axis=Axis(locale="nl-NL")).to_svg(width=700)
    assert ">ma 12 okt 2026<" in svg
    ja = plot(axis=Axis(locale="ja")).to_svg(width=700)
    assert ">2026年10月12日(月)<" in ja
