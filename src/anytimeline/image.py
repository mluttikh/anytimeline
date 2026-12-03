"""Pictures of a plot drawn in Python (``Timeline.save_image``, ``Timeline.to_svg``): an SVG
of what the browser draws in one view, from the same spec and buffers; a PNG of it through
the optional ``resvg-py``.

The layout follows the browser's (``js/src/core``: ``view.ts`` for sizes, ``rendering.ts``
for the frame, ``drawing.ts`` for the axis, names, labels and markers, ``bars.ts``,
``values.ts``, ``levels.ts``, ``legend.ts``); the time axis is a port of its own
(``axis``). Layers sent as levels are drawn as the browser draws them at that zoom: their
bins, or their marks there when few enough (cut from Python's, as windows are).

The SVG keeps to elements PowerPoint and Keynote import as shapes (``rect``, ``path``,
``line``, ``text``, ``g``, ``linearGradient``): no clip paths, CSS, filters or masks; what
the browser clips to the plot is cut here. Text is measured with Helvetica's widths, so it
fits where the viewer's font is about as wide.
"""

from __future__ import annotations

import bisect
import itertools
import math
import unicodedata
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any
from xml.sax.saxutils import escape

import numpy as np

from anytimeline import axis as ax
from anytimeline import clock, measuring, themes
from anytimeline import scene as sc
from anytimeline import shade as shading
from anytimeline import stems as st
from anytimeline.codec import DTYPES, decode_strings
from anytimeline.layers import intervals as iv
from anytimeline.styling import ICON_FROM, PATTERNS, SYMBOLS

if TYPE_CHECKING:
    from anytimeline.plot import Timeline
    from anytimeline.view import View

# the browser's sizes (js/src/core/common.ts, levels.ts, dodge.ts, legend.ts): kept equal by
# tests/test_image.py against tests/fixtures/twins.json
PAD_RIGHT = 10
PAD_BOTTOM = 8
MIN_LANE = 18
AUTO_LANE = 30
LABEL_BUDGET = 3000
ROUTE_BUDGET = 60_000
GAP_PX = 28
BIN_PX = 4
BIN_FILL = 0.8
MERGE_PX = 2
MAX_ROWS = 101
MIN_STEP = 0.6
LEGEND_ITEMS = 16

KIND_MILESTONE = 1
KIND_SUMMARY = 4
KIND_OPEN = 2
KIND_MERGED = 3
MERGED = 0xFFFFFFFF

FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"


@dataclass(frozen=True)
class Theme:
    """The colors and font a picture is drawn in: one set of a plot's theme
    (``themes.Theme``), as widget.css names them."""

    bg: str
    text: str
    muted: str
    grid: str
    band: str
    select: str
    accent: str
    panel: tuple[str, float]
    border: str
    over: str
    """A measure over its limit."""
    dark: bool = False
    """A dark background: the default palette's colors take their dark steps."""
    font: str = FONT
    radius: float = themes.RADIUS
    """The bars' corner radius."""
    bar_height: float | None = None
    """The tallest a bar gets; None: from the text size."""


# ---------------------------------------------------------------------- text

_WIDTHS = [
    278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
    556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
    1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
    667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
    333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
    556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
]  # fmt: skip
"""Helvetica's advance widths (1/1000 em) of the characters 32 to 126."""


def text_width(text: str, size: float, bold: bool = False) -> float:
    """About how wide ``text`` is at ``size`` px in a sans-serif font."""
    total = 0
    for c in text:
        o = ord(c)
        if 32 <= o <= 126:
            total += _WIDTHS[o - 32]
        elif unicodedata.east_asian_width(c) in "WF" or c == "…":
            total += 1000
        elif c == "\u2009":  # a thin space (digit groups)
            total += 200
        else:
            total += 556
    # a little wider than Helvetica, as the system fonts of browsers (San Francisco, Segoe UI)
    return total * size / 1000 * 1.04 * (1.06 if bold else 1)


def _ellipsize(text: str, width: float, size: float, bold: bool = False) -> str:
    """``text``, cut with … to fit ``width`` px; "" when not even … fits (``ellipsize``)."""
    if text_width(text, size, bold) <= width:
        return text
    lo, hi = 0, len(text)
    while lo < hi:
        mid = (lo + hi + 1) >> 1
        if text_width(text[:mid] + "…", size, bold) <= width:
            lo = mid
        else:
            hi = mid - 1
    return text[:lo] + "…"


MIN_CUT = 4
"""The fewest letters text in bars cut with … keeps (``MIN_CUT``)."""

INK_DARK, INK_LIGHT = "#1b2430", "#ffffff"
"""Text on bars: dark, or white (``INK_DARK``, ``INK_LIGHT``)."""


def bands(fs: float, title: str, subtitle: str, caption: str) -> tuple[int, int, int]:
    """The heights of the title's, the subtitle's and the caption's bands, each 0 without its
    text (the browser's ``bands``)."""
    return (
        ax.js_round(fs * 2.4) if title else 0,
        ax.js_round(fs * 1.7) if subtitle else 0,
        ax.js_round(fs * 2.2) if caption else 0,
    )


def _fit(text: str, width: float, size: float) -> str:
    """As ``_ellipsize``, but "" when fewer than ``MIN_CUT`` letters would be left (bars'
    ``fit``)."""
    cut = _ellipsize(text, width, size)
    return "" if cut != text and len(cut) - 1 < MIN_CUT else cut


def _luminance(rgb: Sequence[float]) -> float:
    """WCAG relative luminance of an sRGB color (0–255)."""

    def lin(v: float) -> float:
        c = v / 255
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2])


def ink_for(under: Sequence[Sequence[float]]) -> str:
    """The text color that reads best on every color under the text: dark or white,
    whichever has the higher lowest WCAG contrast; dark on a tie (``inkFor``)."""
    dark = _luminance((0x1B, 0x24, 0x30))
    on_dark = on_light = math.inf
    for c in under:
        lum = _luminance(c)
        on_dark = min(on_dark, (max(dark, lum) + 0.05) / (min(dark, lum) + 0.05))
        on_light = min(on_light, 1.05 / (lum + 0.05))
    return INK_LIGHT if on_light > on_dark else INK_DARK


PATTERN_STEP = 6.0
PATTERN_WIDTH = 1.2
PATTERN_DOT = 1.3
PATTERN_INK = 0.6
"""Bars' patterns (``patterns.ts``): lines this many px apart (dots on a grid this fine),
this wide, dots this big (radius), at this opacity of the background's color."""
_DIAGONAL = PATTERN_STEP * math.sqrt(2)


def pattern_marks(
    kind: int, x0: float, y0: float, x1: float, y1: float
) -> tuple[list[float], list[float]]:
    """The lines (x0, y0, x1, y1 each) and dots (x, y each) of pattern ``kind`` (an index
    into PATTERNS) in the box (``patternMarks``): on one lattice of the picture, "/" lines
    (hatch), "\\" too (crosshatch), and dots whose whole circle is in the box."""
    lines: list[float] = []
    dots: list[float] = []
    if not (x1 > x0 and y1 > y0):
        return lines, dots
    if kind in (1, 3):
        k = math.ceil((x0 + y0) / _DIAGONAL)
        while k * _DIAGONAL <= x1 + y1:
            c = k * _DIAGONAL
            a, b = max(x0, c - y1), min(x1, c - y0)
            if b - a > 0.01:
                lines += [a, c - a, b, c - b]
            k += 1
    if kind == 3:
        k = math.ceil((x0 - y1) / _DIAGONAL)
        while k * _DIAGONAL <= x1 - y0:
            c = k * _DIAGONAL
            a, b = max(x0, c + y0), min(x1, c + y1)
            if b - a > 0.01:
                lines += [a, a - c, b, b - c]
            k += 1
    if kind == 2:
        step, r = PATTERN_STEP, PATTERN_DOT
        j = math.ceil((y0 + r - step / 2) / step)
        while j * step + step / 2 <= y1 - r:
            i = math.ceil((x0 + r - step / 2) / step)
            while i * step + step / 2 <= x1 - r:
                dots += [i * step + step / 2, j * step + step / 2]
                i += 1
            j += 1
    return lines, dots


def _pattern_path(lines: list[float], dots: list[float]) -> tuple[str, str]:
    """Pattern marks as path data: the lines', and the dots' (two arcs each)."""
    stroke = "".join(
        f"M{_f(lines[k])} {_f(lines[k + 1])}L{_f(lines[k + 2])} {_f(lines[k + 3])}"
        for k in range(0, len(lines), 4)
    )
    r = _f(PATTERN_DOT)
    fill = "".join(
        f"M{_f(dots[k] - PATTERN_DOT)} {_f(dots[k + 1])}a{r} {r} 0 1 0 {_f(2 * PATTERN_DOT)} 0"
        f"a{r} {r} 0 1 0 {_f(-2 * PATTERN_DOT)} 0"
        for k in range(0, len(dots), 2)
    )
    return stroke, fill


def beside_milestone(
    text: str,
    x: float,
    gap: float,
    left: float,
    right: float,
    size: float,
    left_first: bool = False,
) -> tuple[str, float] | None:
    """Where a milestone's text goes: right of the diamond, or left of it when it would
    cross the plot's right edge (``left_first``: left of it, else right); cut on the side
    with more room when it fits on neither (``besideMilestone``). None: not even a cut
    fits."""
    w = text_width(text, size)
    if left_first and x - gap - w >= left:
        return text, x - gap - w
    if x + gap + w <= right:
        return text, x + gap
    if x - gap - w >= left:
        return text, x - gap - w
    room_right, room_left = right - (x + gap), x - gap - left
    shown = _fit(text, max(room_right, room_left), size)
    if not shown:
        return None
    if room_right >= room_left:
        return shown, x + gap
    return shown, x - gap - text_width(shown, size)


TEXT_GAP = 5  # how far text beside a bar keeps from it (px)


@dataclass
class TextBar:
    """A bar as its text's place reads it (``TextBar``): its ends and middle, its height,
    the free height above it, and where the bars before and after it in its sub-row end and
    start (-inf, inf: none)."""

    x0: float
    x1: float
    cy: float
    h: float
    above: float = 0.0
    prev: float = -math.inf
    next: float = math.inf


@dataclass
class PlacedText:
    """A text placed: where it starts (x), its middle (y), and whether it is in the bar."""

    text: str
    x: float
    y: float
    inside: bool


def neighbors(bars: Sequence[TextBar]) -> None:
    """Bars of one sub-row, by start: each one's ``prev`` and ``next`` (``neighbors``)."""
    for k, b in enumerate(bars):
        for m in range(k + 1, len(bars)):
            if bars[m].x0 >= b.x1 - 0.5:
                b.next = bars[m].x0
                break
        for m in range(k):
            if bars[m].x1 <= b.x0 + 0.5:
                b.prev = max(b.prev, bars[m].x1)


def place_bar_text(
    text: str,
    at: str,
    b: TextBar,
    left: float,
    right: float,
    size: float,
    width: Callable[[str], float],
    cut: Callable[[str, float], str],
) -> PlacedText | None:
    """Where a bar's text goes, as label= says (``placeBarText``): in the bar, beside it, over
    it, or "auto"; a place without room gives way to "inside"; None: not even that."""

    def inside(whole: bool = False) -> PlacedText | None:
        x = max(b.x0, left) + 4
        room = min(b.x1, right) - 4 - x
        if room < 16 or b.h < 9:
            return None
        t = (text if width(text) <= room else "") if whole else cut(text, room)
        return PlacedText(t, x, b.cy, True) if t else None

    def after(whole: bool) -> PlacedText | None:
        x = b.x1 + TEXT_GAP
        if x < left:
            return None
        room = min(right, b.next - TEXT_GAP) - x
        t = (text if width(text) <= room else "") if whole else cut(text, room)
        return PlacedText(t, x, b.cy, False) if t else None

    def before() -> PlacedText | None:
        end = b.x0 - TEXT_GAP
        if end > right:
            return None
        t = cut(text, end - max(left, b.prev + TEXT_GAP))
        return PlacedText(t, end - width(t), b.cy, False) if t else None

    if at == "right":
        return after(False) or inside()
    if at == "left":
        return before() or inside()
    if at == "above":
        if b.above < size + 2:
            return inside()
        x = max(b.x0, left) + 1
        t = cut(text, min(right, b.next - TEXT_GAP) - x)
        return PlacedText(t, x, b.cy - b.h / 2 - (size + 2) / 2, False) if t else inside()
    if at == "auto":
        return inside(True) or after(True) or inside()
    return inside()


# ---------------------------------------------------------------------- SVG


def _f(v: float) -> str:
    """A coordinate: at most two decimals."""
    text = f"{v:.2f}".rstrip("0").rstrip(".")
    return "0" if text in ("-0", "") else text


def _rgb(hex_color: str) -> tuple[int, int, int]:
    h = hex_color.strip().lstrip("#")
    if len(h) in (3, 4):
        h = "".join(c + c for c in h[:3])
    v = int(h[:6], 16)
    return (v >> 16) & 255, (v >> 8) & 255, v & 255


def _end_rounded(x0: float, y0: float, x1: float, y1: float, r: float) -> str:
    """A path of a box whose right end is rounded with radius ``r`` (a bar's part past its
    progress, over the rounded bar)."""
    r = min(r, x1 - x0, (y1 - y0) / 2)
    if r < 0.5:
        return f"M{_f(x0)} {_f(y0)}H{_f(x1)}V{_f(y1)}H{_f(x0)}Z"
    return (
        f"M{_f(x0)} {_f(y0)}H{_f(x1 - r)}A{_f(r)} {_f(r)} 0 0 1 {_f(x1)} {_f(y0 + r)}"
        f"V{_f(y1 - r)}A{_f(r)} {_f(r)} 0 0 1 {_f(x1 - r)} {_f(y1)}H{_f(x0)}Z"
    )


def _is_dark(hex_color: str) -> bool:
    """A dark background, as the browser tells (``isDark``)."""
    r, g, b = _rgb(hex_color)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b < 128


def picture_theme(theme: themes.Theme, dark: bool) -> Theme:
    """The light or dark set of a plot's theme, for a picture."""
    c = theme.colors(dark)
    font = FONT if theme.font is None else theme.font_family.replace('"', "'")
    return Theme(
        bg=c["bg"],
        text=c["text"],
        muted=c["muted"],
        grid=c["grid"],
        band=c["band"],
        select=c["select"],
        accent=c["accent"],
        panel=(c["bg"], 0.9),
        border=c["border"],
        over=c["over"],
        dark=_is_dark(c["bg"]),
        font=font,
        radius=theme.bar_radius,
        bar_height=theme.bar_height,
    )


def resolve(plot: Timeline, theme: Any) -> Theme:
    """A picture's theme: ``None``, the plot's (light when it follows the page); ``"light"``
    or ``"dark"``, the plot's in that scheme; else a theme of its own (a name or a Theme)."""
    if theme is None or theme in ("light", "dark"):
        base = plot.theme
        scheme = theme or base.resolved_scheme
    else:
        base = themes.theme_of(theme)
        scheme = base.resolved_scheme
    return picture_theme(base, scheme == "dark")


THEMES = {
    "light": picture_theme(themes.Theme("light"), False),
    "dark": picture_theme(themes.Theme("dark"), True),
}
"""The default theme's two sets (widget.css)."""


def _hex(r: int, g: int, b: int) -> str:
    return f"#{r:02x}{g:02x}{b:02x}"


class _Svg:
    def __init__(self) -> None:
        self.parts: list[str] = []
        self.defs: list[str] = []

    def add(self, text: str) -> None:
        self.parts.append(text)

    def rect(
        self, x: float, y: float, w: float, h: float, fill: str, opacity: float = 1, **extra: Any
    ) -> None:
        attrs = _attrs({"fill-opacity": opacity if opacity < 1 else None, **extra})
        self.add(
            f'<rect x="{_f(x)}" y="{_f(y)}" width="{_f(w)}" height="{_f(h)}" fill="{fill}"{attrs}/>'
        )

    def image(self, x: float, y: float, w: float, h: float, href: str) -> None:
        """An image filling the box, cropped to it (only for image=: slides import an image
        as a picture)."""
        self.add(
            f'<image x="{_f(x)}" y="{_f(y)}" width="{_f(w)}" height="{_f(h)}" '
            f'href="{escape(href, {chr(34): "&quot;"})}" preserveAspectRatio="xMidYMid slice"/>'
        )

    def line(
        self,
        x1: float,
        y1: float,
        x2: float,
        y2: float,
        stroke: str,
        width: float = 1,
        **extra: Any,
    ) -> None:
        attrs = _attrs(extra)
        self.add(
            f'<line x1="{_f(x1)}" y1="{_f(y1)}" x2="{_f(x2)}" y2="{_f(y2)}" stroke="{stroke}" '
            f'stroke-width="{_f(width)}"{attrs}/>'
        )

    def path(self, d: str, **attrs: Any) -> None:
        if d:
            self.add(f'<path d="{d}"{_attrs(attrs)}/>')

    def text(
        self,
        text: str,
        x: float,
        y: float,
        size: float,
        fill: str,
        *,
        anchor: str = "start",
        middle: bool = False,
        bold: bool = False,
        weight: int | None = None,
        halo: str | None = None,
    ) -> None:
        """Text at (x, y): its baseline there, or with ``middle`` its middle."""
        if not text:
            return
        if middle:
            y += size * 0.35
        attrs = f'x="{_f(x)}" y="{_f(y)}" font-size="{_f(size)}"'
        if anchor != "start":
            attrs += f' text-anchor="{anchor}"'
        if bold or weight:
            attrs += f' font-weight="{weight or 600}"'
        body = escape(text)
        if halo:
            self.add(
                f'<text {attrs} fill="none" stroke="{halo}" stroke-width="3" '
                f'stroke-linejoin="round">{body}</text>'
            )
        self.add(f'<text {attrs} fill="{fill}">{body}</text>')

    def gradient(self, x0: float, x1: float, stops: list[tuple[float, str, float]]) -> str:
        """A horizontal gradient from x0 to x1 (stops: offset, color, opacity); its url."""
        gid = f"g{len(self.defs)}"
        body = "".join(
            f'<stop offset="{_f(o)}" stop-color="{c}" stop-opacity="{_f(a)}"/>' for o, c, a in stops
        )
        self.defs.append(
            f'<linearGradient id="{gid}" gradientUnits="userSpaceOnUse" x1="{_f(x0)}" y1="0" '
            f'x2="{_f(x1)}" y2="0">{body}</linearGradient>'
        )
        return f"url(#{gid})"


def summary_points(x0: float, x1: float, cy: float, h: float) -> list[tuple[float, float]]:
    """A summary bar's outline (``summaryOutline``): a strip along the top of its box, 0.4 of
    its height, with a point down at each end (as wide as 0.6 of the height, at most half the
    bar)."""
    top, bottom, strip = cy - h / 2, cy + h / 2, cy - h / 2 + 0.4 * h
    w = min(0.6 * h, (x1 - x0) / 2)
    return [
        (x0, top),
        (x1, top),
        (x1, bottom),
        (x1 - 0.6 * w, strip),
        (x0 + 0.6 * w, strip),
        (x0, bottom),
    ]


def clip_points(
    points: Sequence[tuple[float, float]], axis: int, at: float, keep_less: bool
) -> list[tuple[float, float]]:
    """A polygon cut by a line (x = ``at`` for ``axis`` 0, y for 1), keeping the side less
    than it (``keep_less``) or the other (Sutherland and Hodgman)."""
    inside = (lambda q: q[axis] <= at) if keep_less else (lambda q: q[axis] >= at)
    out: list[tuple[float, float]] = []
    for k, cur in enumerate(points):
        prev = points[k - 1]
        if inside(cur) != inside(prev):
            f = (at - prev[axis]) / (cur[axis] - prev[axis])
            out.append((prev[0] + f * (cur[0] - prev[0]), prev[1] + f * (cur[1] - prev[1])))
        if inside(cur):
            out.append(cur)
    return out


def _path(points: Sequence[tuple[float, float]], *, close: bool = False) -> str:
    """Path data through ``points``."""
    head, *rest = points
    d = f"M{_f(head[0])} {_f(head[1])}" + "".join(f"L{_f(x)} {_f(y)}" for x, y in rest)
    return d + "Z" if close else d


def _attrs(attrs: Mapping[str, Any]) -> str:
    out = ""
    for k, v in attrs.items():
        if v is None:
            continue
        out += f' {k.replace("_", "-")}="{_f(v) if isinstance(v, float) else v}"'
    return out


def symbol_path(s: int, x: float, y: float, r: float) -> str:
    """Symbol ``s`` of radius ``r`` at (x, y) as SVG path data (``tracePath``)."""
    b = s - 8 if _hollow(s) else s

    def poly(pts: list[tuple[float, float]]) -> str:
        head = f"M{_f(x + pts[0][0])} {_f(y + pts[0][1])}"
        return head + "".join(f"L{_f(x + u)} {_f(y + v)}" for u, v in pts[1:]) + "Z"

    if ICON_FROM <= b < ICON_FROM + 3:
        # icons: polygons in units of r
        pts = ICON_POLYGONS[b - ICON_FROM]
        parts = [*ICON_PARTS[b - ICON_FROM], len(pts)]
        return "".join(
            poly([(u * r, v * r) for u, v in pts[parts[k] : parts[k + 1]]])
            for k in range(len(parts) - 1)
        )
    if b == ICON_FROM + 3:
        hx, hy, hr = (v * r for v in PERSON["head"])
        cx, cy = x + hx, y + hy
        head = f"M{_f(cx + hr)} {_f(cy)}A{_f(hr)} {_f(hr)} 0 1 0 {_f(cx - hr)} {_f(cy)}"
        head += f"A{_f(hr)} {_f(hr)} 0 1 0 {_f(cx + hr)} {_f(cy)}Z"
        bx0, by0, bx1, by1, k = (v * r for v in PERSON["body"])
        x0, y0, x1, y1 = x + bx0, y + by0, x + bx1, y + by1
        arc = f"A{_f(k)} {_f(k)} 0 0 1"
        body = (
            f"M{_f(x0 + k)} {_f(y0)}H{_f(x1 - k)}{arc} {_f(x1)} {_f(y0 + k)}V{_f(y1 - k)}"
            f"{arc} {_f(x1 - k)} {_f(y1)}H{_f(x0 + k)}{arc} {_f(x0)} {_f(y1 - k)}"
            f"V{_f(y0 + k)}{arc} {_f(x0 + k)} {_f(y0)}Z"
        )
        return head + body

    if b == 0:
        return (
            f"M{_f(x + r)} {_f(y)}A{_f(r)} {_f(r)} 0 1 0 {_f(x - r)} {_f(y)}"
            f"A{_f(r)} {_f(r)} 0 1 0 {_f(x + r)} {_f(y)}Z"
        )
    if b == 1:
        h = r * 0.886
        return poly([(-h, -h), (h, -h), (h, h), (-h, h)])
    if b == 2:
        h = r * 1.25
        return poly([(0, -h), (h, 0), (0, h), (-h, 0)])
    if b in (3, 4):
        big = r * 1.1
        up = -1 if b == 3 else 1
        ry = big * 2 / math.sqrt(3)
        return poly([(0, up * ry), (big, -up * ry / 2), (-big, -up * ry / 2)])
    if b == 5:
        return poly(_plus(r, r * 0.3))
    if b == 6:
        q = math.sqrt(0.5)
        return poly([((u - v) * q, (u + v) * q) for u, v in _plus(r * 1.1, r * 0.28)])
    w = max(0.8, r * 0.2)
    return poly([(-w, -r * 1.2), (w, -r * 1.2), (w, r * 1.2), (-w, r * 1.2)])


ICON_POLYGONS: list[list[tuple[float, float]]] = [
    [(-0.68, -1.15), (0.95, -1.15), (0.95, -0.15), (-0.42, -0.15), (-0.42, 1.15), (-0.68, 1.15)],
    [
        (0, -1.3), (1.2, 0.8), (-1.2, 0.8),
        (-0.13, -0.7), (-0.13, 0.2), (0.13, 0.2), (0.13, -0.7),
        (-0.13, 0.35), (-0.13, 0.61), (0.13, 0.61), (0.13, 0.35),
    ],
    [
        (0, -1.25), (1, -0.05), (0.36, -0.05), (0.36, 1.15),
        (-0.36, 1.15), (-0.36, -0.05), (-1, -0.05),
    ],
]  # fmt: skip
"""The outlines of the icons flag, warning and deploy in units of the radius
(``symbols.ts``): polygons, a hole wound the other way (SVG's nonzero fill)."""
ICON_PARTS = [[0], [0, 3, 7], [0]]
"""Where each polygon of an icon starts in its list (warning: a triangle, the "!"'s bar and
dot)."""
PERSON = {"head": [0, -0.62, 0.45], "body": [-0.9, 0.02, 0.9, 1.2, 0.55]}
"""The person: a head (x, y, radius) over a body (x0, y0, x1, y1, corner radius)."""


def _hollow(s: int) -> bool:
    """Whether symbol ``s`` is drawn as an outline (the open versions; not the icons)."""
    return 8 <= s < ICON_FROM


def _plus(arm: float, w: float) -> list[tuple[float, float]]:
    return [
        (-w, -arm), (w, -arm), (w, -w), (arm, -w), (arm, w), (w, w), (w, arm), (-w, arm),
        (-w, w), (-arm, w), (-arm, -w), (-w, -w),
    ]  # fmt: skip


# ---------------------------------------------------------------------- the browser's math


def bar_box(
    top: float,
    height: float,
    row: float,
    rows: float,
    fill: float,
    max_bar: float,
    progress: float = -1,
) -> tuple[float, float]:
    """Where a bar is drawn: center y and height (``barBox``), from its row's top (on the
    picture) and height and its sub-row."""
    pitch = height * fill / max(1, rows)
    h = min(pitch * (0.85 if rows > 1.5 else 1), max_bar)
    if progress < -1.5:
        h *= -progress - 2
    return top + height / 2 + (row - (rows - 1) * 0.5) * pitch, h


def plan_bar(cy: float, h: float) -> tuple[float, float]:
    """Where a bar's baseline goes (``planBar``): a thin bar just under the bar, a quarter of
    its height (2 to 4 px): its top and height."""
    return cy + h / 2 + 1, min(4, max(2, ax.js_round(h / 4)))


def _unit_tops(lane_at: list[int], weights: list[float] | None) -> np.ndarray | None:
    """Per row its top in units, and the bottom (``setRowUnits``): None when every lane is
    one unit high."""
    if not weights or all(w == 1 for w in weights):
        return None
    w = [float(weights[lane]) if lane < len(weights) else 1.0 for lane in lane_at]
    return np.concatenate([[0.0], np.cumsum(w)])


def spacing(lane_h: float, size: float, pairs: float) -> float:
    """The distance between sub-rows of dodged marks (``dodge.ts``)."""
    lo = max(2.5, size * MIN_STEP)
    hi = size + 1
    if pairs <= 0:
        return hi
    margin = max(3, lane_h * 0.1)
    room = (lane_h / 2 - size / 2 - margin) / pairs
    return max(lo, min(hi, room))


PIN_ROOM = 6
"""How much less room a pinned lane's name has: its pin's (drawing.ts's twin)."""


def rows_for(lane_h: float, size: float, step: float) -> int:
    pairs = math.floor((lane_h / 2 - size / 2 - 1) / step)
    return max(1, min(MAX_ROWS, 1 + 2 * max(0, pairs)))


def _row_offset(r: int) -> float:
    return 0 if r == 0 else -(r + 1) / 2 if r % 2 == 1 else r / 2


def dodge(xs: np.ndarray, min_dist: float, rows: int) -> np.ndarray:
    """Each mark's sub-row offset (in steps), greedily from left to right (``dodge``)."""
    last = [-math.inf] * max(1, rows)
    out = np.zeros(len(xs))
    for i, x in enumerate(xs.tolist()):
        chosen = -1
        for r, at in enumerate(last):
            if x - at >= min_dist:
                chosen = r
                break
        if chosen < 0:
            chosen = min(range(len(last)), key=last.__getitem__)
        last[chosen] = x
        out[i] = _row_offset(chosen)
    return out


def events_level(top: float, scale: float) -> int:
    """The finest level of an events layer whose bins are at least BIN_PX wide."""
    bins = top * scale / BIN_PX
    return math.floor(math.log(bins) / math.log(4)) if bins > 0 else 0


def values_level(top: float, px: float) -> int:
    """The coarsest level of a values layer whose bins are at most a pixel wide."""
    bins = top * px
    return math.ceil(math.log(bins) / math.log(4)) if bins > 1 else 0


def bars_level(top: float, scale: float) -> int:
    """The coarsest level of an intervals layer whose bins are at most MERGE_PX wide."""
    bins = top * scale / MERGE_PX
    return math.ceil(math.log(bins) / math.log(4)) if bins > 1 else 0


def find_gaps(times: np.ndarray | None) -> list[tuple[float, float]]:
    """Long gaps between consecutive instants on the Order scale (``findGaps``)."""
    if times is None or len(times) < 3:
        return []
    diffs = np.diff(times)
    ordered = np.sort(diffs)
    median = ordered[len(ordered) // 2]
    mean = ordered.sum() / len(ordered)
    threshold = median * 20 if median > 0 else mean * 10
    most = max(1, len(diffs) // 50)
    if len(ordered) > most:
        threshold = max(threshold, ordered[len(ordered) - most - 1])
    if not threshold > 0:
        return []
    at = np.nonzero(diffs > threshold)[0]
    return [(float(i) + 0.5, float(diffs[i])) for i in at]


class _Sequence:
    """Every instant's time, in the order (the Order scale)."""

    def __init__(self, times: np.ndarray) -> None:
        self.times = times
        self.count = len(times)

    def time(self, r: int) -> float:
        return float(self.times[r])

    def lower(self, t: float) -> int:
        return int(np.searchsorted(self.times, t, "left"))

    def upper(self, t: float) -> int:
        return int(np.searchsorted(self.times, t, "right"))

    def position(self, t: np.ndarray) -> np.ndarray:
        """The x of times on the Order scale (``Sequence.position``)."""
        n = self.count
        times = self.times
        j = np.searchsorted(times, t, "left")
        out = np.empty(len(t))
        jc = np.minimum(j, n - 1)
        exact = (j < n) & (times[jc] == t)
        t0 = times[np.clip(j - 1, 0, n - 1)]
        t1 = times[jc]
        with np.errstate(divide="ignore", invalid="ignore"):
            frac = np.where(t1 > t0, (t - t0) / (t1 - t0), 1.0)
        out[:] = j - 1 + frac
        out[j == 0] = -0.5
        out[j >= n] = n - 0.5
        out[exact] = j[exact]
        return out


# ---------------------------------------------------------------------- the picture


@dataclass
class _Frame:
    width: int
    height: int  # the stage's (the plot without its title)
    fs: int
    axis_h: int
    gutter: float
    pad_right: float
    lane_h: float
    scroll: float
    left: float
    right: float
    lane_at: list[int]
    slot: np.ndarray
    order: bool
    theme: Theme
    mark_scale: float
    dodge: bool
    fade: bool
    marks: dict[str, np.ndarray] = field(default_factory=dict)
    head_h: int = 0  # the band of measures above the lanes
    foot_h: int = 0  # and below them
    position: str = "top"  # Axis.position: "top", "bottom" or "both"
    plot: tuple[float, float, float, float] = (0, 0, 0, 0)
    scale: float = 1.0
    lane_top: float = 0.0
    # per row its top in units, and one more for the bottom (Lanes.heights); None: every
    # row one unit
    unit_top: np.ndarray | None = None
    # pinned lanes (plot.pinned): how many rows, the first ones
    pinned_rows: int = 0
    # with pinned lanes and scrolled: the scroll and the rows' height, for the scroll bar
    # (the rows scrolled under the pinned ones are left out, and `scroll` is 0)
    scroll_bar: tuple[float, float] | None = None

    def __post_init__(self) -> None:
        w = max(10, self.width - self.gutter - self.pad_right)
        h = self.height - self.axis_top - self.axis_bottom - self.head_h - self.foot_h
        self.plot = (self.gutter, self.axis_top + self.head_h, w, max(10, h - PAD_BOTTOM))
        self.scale = w / (self.right - self.left)
        self.lane_top = self.axis_top + self.head_h - self.scroll

    @property
    def axis_top(self) -> int:
        """The axis above the lanes (``axisTopH``): its height, else 0."""
        return 0 if self.position == "bottom" else self.axis_h

    @property
    def axis_bottom(self) -> int:
        """The axis below the lanes (``axisBottomH``): its height, else 0."""
        return self.axis_h if self.position in ("bottom", "both") else 0

    def axis_bands(self) -> list[tuple[float, int, bool]]:
        """The axes' bands, top to bottom (``axisBands``): their top, height, and whether
        below the lanes."""
        out: list[tuple[float, int, bool]] = []
        if self.axis_top:
            out.append((0, self.axis_top, False))
        if self.axis_bottom:
            _, py, _, ph = self.plot
            out.append((py + ph + self.foot_h, self.axis_bottom, True))
        return out

    def axis_rows(self, band: tuple[float, int, bool]) -> dict[str, float]:
        """Where an axis band's parts go (``axisRows``)."""
        y, h, below = band
        fs = self.fs
        mark_h = ax.js_round(fs * 1.17)
        if not below:
            return {
                "line": y + h - 0.5, "tick0": y + h - 5, "tick1": y + h,
                "label": y + h - ax.js_round(fs * 0.75), "context": y + ax.js_round(fs * 1.25),
                "mark": y + 4,
            }  # fmt: skip
        return {
            "line": y + 0.5, "tick0": y, "tick1": y + 5,
            "label": y + 5 + ax.js_round(fs * 1.05), "context": y + h - ax.js_round(fs * 0.45),
            "mark": y + h - 4 - mark_h,
        }  # fmt: skip

    @property
    def area(self) -> tuple[float, float, float, float]:
        """The lanes and the bands of measures above and below them."""
        px, py, pw, ph = self.plot
        return px, py - self.head_h, pw, ph + self.head_h + self.foot_h

    def px(self, x: Any) -> Any:
        return self.plot[0] + (x - self.left) * self.scale

    # where the rows are, from the lanes' top before scrolling (the view's row geometry): a
    # row is its lane's weight × lane_h (a unit). They take a row or an array of rows.

    def row_top(self, r: Any) -> Any:
        """Row r's top (``rowTop``)."""
        t = self.unit_top
        if t is None:
            return r * self.lane_h
        n = len(t) - 1
        rr = np.asarray(r)
        top = np.where(rr < 0, rr, np.where(rr > n, t[n] + (rr - n), t[np.clip(rr, 0, n)]))
        return (top * self.lane_h).item() if top.ndim == 0 else top * self.lane_h

    def row_h(self, r: Any) -> Any:
        """Row r's height (``rowH``)."""
        t = self.unit_top
        if t is None:
            return self.lane_h if np.ndim(r) == 0 else np.full(np.shape(r), self.lane_h)
        n = len(t) - 1
        rr = np.asarray(r)
        k = np.clip(rr, 0, max(0, n - 1))
        h = np.where((rr < 0) | (rr >= n), 1.0, t[k + 1] - t[k]) * self.lane_h
        return h.item() if h.ndim == 0 else h

    def row_mid(self, r: Any) -> Any:
        """Row r's middle (``rowMid``)."""
        return self.row_top(r) + self.row_h(r) / 2

    def row_at(self, y: float) -> int:
        """The row at y (``rowAt``)."""
        t = self.unit_top
        u = y / self.lane_h
        if t is None or u < 0:
            return math.floor(u)
        n = len(t) - 1
        if u >= t[n]:
            return n + math.floor(u - t[n])
        return int(np.searchsorted(t, u, "right")) - 1

    def rows_h(self) -> float:
        """All the rows' height (``rowsH``)."""
        units = len(self.lane_at) if self.unit_top is None else float(self.unit_top[-1])
        return units * self.lane_h

    def rows(self) -> tuple[int, int]:
        _, py, _, ph = self.plot
        l0 = max(0, self.row_at(py - self.lane_top))
        l1 = min(len(self.lane_at) - 1, self.row_at(py + ph - self.lane_top))
        return l0, l1

    def font(self, delta: int) -> int:
        return max(6, self.fs + delta)


class _Buffers:
    """The buffers of a spec: the plot's, and those of windows cut for the picture."""

    def __init__(self, buffers: Mapping[str, bytes]) -> None:
        self.buffers = dict(buffers)

    def add(self, encoded: list[Any]) -> None:
        for enc in encoded:
            self.buffers[enc.id] = enc.data

    def arr(self, ref: Mapping[str, Any]) -> np.ndarray:
        return np.frombuffer(self.buffers[ref["id"]], dtype=DTYPES[ref["dtype"]])

    def strings(self, ref: Mapping[str, Any]) -> list[str]:
        return decode_strings(dict(ref), self.buffers[ref["id"]])


def svg(
    plot: Timeline,
    *,
    width: int = 960,
    height: int | None = None,
    view: View | None = None,
    theme: Any = None,
    folds: Sequence[bool] | None = None,
) -> str:
    """The plot as an SVG document (``Timeline.to_svg``). ``folds``: per lane of the tree,
    whether it is open; None: as the plot shows them (or as it starts)."""
    drawn_in = resolve(plot, theme)
    if not isinstance(width, int) or isinstance(width, bool) or width < 120:
        raise ValueError(f"width must be a whole number of pixels, at least 120, got {width!r}")
    if height is not None and (
        not isinstance(height, int) or isinstance(height, bool) or height < 0
    ):
        raise ValueError(f"height must be a whole number of pixels or None, got {height!r}")
    made = plot._scene
    if made is None or not made.spec.get("layers"):
        raise ValueError("the plot has no layers to draw")
    height = plot.height if height is None else height
    if folds is None:
        folds = plot._folds_shown
    return _Picture(plot, made, width, height, view, drawn_in, folds).draw()


class _Picture:
    def __init__(
        self,
        plot: Timeline,
        made: sc.Scene,
        width: int,
        height: int,
        view: View | None,
        theme: Theme,
        folds: Sequence[bool] | None = None,
    ) -> None:
        self.plot = plot
        self.scene = made
        self.spec = made.spec
        self.data = _Buffers(made.buffers)
        self.theme = theme
        self.svg = _Svg()
        spec = self.spec
        self.time_axis = ax.TimeAxis(spec["time"])
        seq = made.sequence
        if seq is None and spec.get("sequence"):
            seq = np.asarray(self.data.arr(spec["sequence"]["times"]), dtype=np.float64)
        self.seq = (
            _Sequence(np.asarray(seq, dtype=np.float64)) if seq is not None and len(seq) else None
        )
        self.order = plot.xscale == "order" and self.seq is not None
        if spec["time"]["kind"] == "order":
            self.order = False  # its time is the order already
        fs = plot.font_size
        self.title = plot.title
        self.subtitle = plot.subtitle
        self.caption = plot.caption
        self.description = plot.alt or plot.describe()  # alt=, else the plot's own
        # the bands above and below the stage (the browser's `bands`)
        self.title_h, self.subtitle_h, self.caption_h = bands(
            fs, self.title, self.subtitle, self.caption
        )
        self.top_h = self.title_h + self.subtitle_h
        names = [str(n) for n in spec["lanes"]["names"]]
        self.names = names
        # Lanes.label of several lines: the names' column draws those
        self.labels = [str(n) for n in spec["lanes"].get("labels") or names]
        tree = spec["lanes"].get("tree")
        self.tree = tree
        is_open = list(tree["open"]) if tree else []
        if tree and folds is not None and len(folds) == len(is_open):
            is_open = [bool(o) for o in folds]
        if view is None:
            view = plot.view
        # the lane at the top: the first of the view's not pinned (pinned ones are above it)
        lanes_seen = [n for n in view.lanes or () if n not in plot.pinned]
        top_lane = lanes_seen[0] if lanes_seen else None
        if top_lane is not None and tree and top_lane in names:
            lane = names.index(top_lane)
            for k in range(min(lane, len(tree["size"]))):
                if k + tree["size"][k] > lane:
                    is_open[k] = True
        self.is_open = is_open
        self.hidden_lanes = set(plot.hidden_lanes)
        self.pinned = list(plot.pinned)
        self.pinned_rows = 0
        lane_at, slot = self._rows(len(names))
        # sizes, as the browser's layout
        axis_h = ax.js_round(44 * fs / 12)
        position = self.time_axis.position
        axes_h = axis_h * (2 if position == "both" else 1)
        min_lane = max(MIN_LANE, ax.js_round(fs * 1.5))
        self.legend = self._legend_rows(fs) if plot.legend else []
        legend_w = self._legend_width(fs)
        layout = spec["lanes"].get("layout") or {}
        if spec["lanes"].get("show_names") is False:
            gutter = 12.0
        elif layout.get("width"):  # Lanes.width
            gutter = float(ax.js_round(max(12, layout["width"])))
        else:
            w = 0.0
            for i in range(min(len(names), 2000)):
                indent = (
                    self._indent(fs, tree["depth"][i]) if tree and i < len(tree["depth"]) else 0
                )
                widest = max(text_width(line, fs) for line in self.labels[i].split("\n"))
                w = max(w, indent + widest)
            gutter = float(ax.js_round(min(width * (0.35 if tree else 0.3), max(48, w + 20))))
        # the legend's place (``placeLegend``): a column right of the plot, or a band above or
        # below it, outside the stage as the title and caption are
        place = plot.legend if isinstance(plot.legend, str) else "auto"
        room = width - gutter - legend_w - 24 >= 360
        where = ("right" if room else "top") if place == "auto" else place
        self.legend_where = where if self.legend else None
        self.legend_column = self.legend_where == "right"
        pad_right = legend_w + 20 if self.legend_column else PAD_RIGHT
        self.legend_band, band_h = (
            self._band_layout(width, fs) if self.legend_where in ("top", "bottom") else ([], 0)
        )
        self.legend_top_h = band_h if self.legend_where == "top" else 0
        self.legend_bottom_h = band_h if self.legend_where == "bottom" else 0
        self.top_h = self.title_h + self.subtitle_h + self.legend_top_h
        # lanes of their own heights (Lanes.heights): each row its lane's weight in units
        weights = layout.get("heights")
        unit_top = _unit_tops(lane_at, weights)
        units = max(1.0, float(unit_top[-1])) if unit_top is not None else max(1, len(lane_at))
        least_units = (
            float(np.diff(unit_top).min()) if unit_top is not None and len(lane_at) else 1.0
        )
        least = min_lane / min(1.0, least_units)
        marks = {k: np.frombuffer(v, dtype="<i4") for k, v in plot._marks.items()}
        left, right = self._range(view)

        set_lane = layout.get("height")

        def frame(head_h: int, foot_h: int) -> _Frame:
            if height:
                stage_h = max(120, height - self.top_h - self.legend_bottom_h - self.caption_h)
            else:
                # a picture shows every lane: at Lanes.height, else as the browser's at most
                plot_h = (
                    units * set_lane
                    if set_lane
                    else max(min(560, max(80, units * AUTO_LANE)), units * least)
                )
                stage_h = axes_h + head_h + foot_h + PAD_BOTTOM + math.ceil(plot_h)
            plot_h = max(10, stage_h - axes_h - head_h - foot_h - PAD_BOTTOM)
            lane_h = max(least, plot_h / units)
            if tree and tree.get("compact"):
                lane_h = max(least, min(lane_h, ax.js_round(fs * 2.4)))
            if set_lane:  # Lanes.height: that, whatever the room
                lane_h = max(6.0, float(set_lane))

            def place(r: int) -> float:
                return (float(unit_top[r]) if unit_top is not None else r) * lane_h

            k = self.pinned_rows
            pinned_h = place(k) if k else 0.0
            scroll = 0.0
            if top_lane is not None and top_lane in names:
                r = int(slot[names.index(top_lane)])
                if r >= k:  # under the pinned rows (view.scrollToRow)
                    scroll = place(r) - pinned_h
            scroll = max(0.0, min(max(0.0, units * lane_h - plot_h), scroll))
            rows, slots, tops, bar = lane_at, slot, unit_top, None
            if k and scroll > 0:
                # pinned lanes stay at the top: the rows scrolled under them are left out
                # (the browser's are drawn out of sight), and the rest follow them
                keep = list(range(k)) + [
                    r for r in range(k, len(lane_at)) if place(r) >= scroll + pinned_h
                ]
                rows = [lane_at[r] for r in keep]
                slots = np.full(len(slot), -1, dtype=np.int64)
                slots[rows] = np.arange(len(rows))
                tops = _unit_tops(rows, weights)
                bar = (scroll, units * lane_h)
                scroll = 0.0
            return _Frame(
                width=width, height=stage_h, fs=fs, axis_h=axis_h, gutter=gutter,
                pad_right=pad_right, lane_h=lane_h, scroll=scroll, left=left, right=right,
                lane_at=rows, slot=slots, order=self.order, theme=theme,
                mark_scale=plot.mark_scale, dodge=plot.dodge,
                fade=any(len(m) for m in marks.values()), marks=marks, head_h=head_h,
                foot_h=foot_h, position=position, unit_top=tops, pinned_rows=k,
                scroll_bar=bar,
            )  # fmt: skip

        self.f = frame(0, 0)
        self.in_view = 0
        """Marks in view, as the browser counts them: labels only below LABEL_BUDGET."""
        self.raw_layers: list[tuple[dict[str, Any], dict[str, Any]]] = []
        """Events layers drawn mark by mark (their labels go beside them)."""
        self.binned: set[str] = set()
        """Events layers drawn as bins (their selection as rings over them)."""
        self.values_drawn: list[tuple[np.ndarray, np.ndarray]] = []
        self.values_ylim: dict[str, np.ndarray] = {}  # per values layer: its lanes' bands
        """Per values layer drawn: its runs' lanes and its lanes' bands (the scales)."""
        self.stems_fit: set[str] = set()
        self.drawn_bars: dict[str, dict[str, Any]] = {}
        """Per intervals layer drawn: its bars as drawn (where a measure's end is)."""
        self.drawn_events: dict[str, tuple[dict[str, Any], np.ndarray | None, np.ndarray]] = {}
        """Per events layer drawn mark by mark: its events, their indices, their offsets."""
        """Stems layers whose text is in boxes on stems (else beside the marks)."""
        # measures' bands take room when used; what they hold depends on the lanes' height
        for _ in range(8):
            sizes = self._measure_bands()
            if sizes == (self.f.head_h, self.f.foot_h):
                break
            self.f = frame(*sizes)

    # -- rows, sizes and range

    def _rows(self, n: int) -> tuple[list[int], np.ndarray]:
        tree = self.tree
        slot = np.full(n, -1, dtype=np.int64)
        at: list[int] = []
        size = tree["size"] if tree else []
        # per lane: hidden (plot.hidden_lanes), itself or a lane it is under
        off = [False] * n
        end = -1
        for lane in range(n):
            if lane < end or self.names[lane] in self.hidden_lanes:
                off[lane] = True
                if lane >= end:
                    end = lane + (size[lane] if lane < len(size) else 1)
        # the lanes pinned (plot.pinned) first, in the order pinned, whether or not the lanes
        # they are under are folded (folding.computeRows)
        order = {name: k for k, name in enumerate(self.pinned)}
        top = [lane for lane in range(n) if not off[lane] and self.names[lane] in order]
        top.sort(key=lambda lane: (order[self.names[lane]], lane))
        for lane in top:
            slot[lane] = len(at)
            at.append(lane)
        self.pinned_rows = len(top)
        # then the others, a folded lane hiding those under it
        lane = 0
        while lane < n:
            if not off[lane] and slot[lane] < 0:
                slot[lane] = len(at)
                at.append(lane)
            folds = lane < len(size) and (off[lane] or not self.is_open[lane])
            lane += size[lane] if folds else 1
        return at, slot

    def _indent(self, fs: int, depth: int) -> float:
        return 6 + depth * ax.js_round(fs * 0.9) + ax.js_round(fs * 1.1)

    def _range(self, view: View) -> tuple[float, float]:
        """The view's x range: the view set (or shown), else the whole timeline."""
        plot = self.plot
        lo, hi = (float(v) for v in self.spec["time"]["extent"])
        now = self._now_tick()
        if now is not None and self.spec["time"]["now"]["follow"]:
            hi = max(hi, now)  # follow=True: the whole timeline reaches now
        if view.start is None and view.end is None:
            if self.order:
                assert self.seq is not None
                lo, hi = -0.5, max(0.5, self.seq.count - 0.5)
            return _zoom_range(*_fit_range(lo, hi, 0.03, self.spec["time"]), self.spec["time"])
        a = plot._ticks(view.start) if view.start is not None else lo
        b = plot._ticks(view.end) if view.end is not None else hi
        if self.order:
            assert self.seq is not None
            a, b = self.seq.lower(a) - 0.5, self.seq.upper(b) - 0.5
            return _fit_range(a, b, 0.0, self.spec["time"])
        return _zoom_range(*_fit_range(a, b, 0.0, self.spec["time"]), self.spec["time"])

    def _now_tick(self) -> float | None:
        """now=: the time the picture is drawn, in ticks (the same for the whole picture);
        None: no line at now."""
        if not self.spec["time"].get("now"):
            return None
        if not hasattr(self, "_now"):
            self._now = ax.TimeAxis(self.spec["time"]).tick_of(clock.now_ns())
        return self._now

    # -- drawing

    def draw(self) -> str:
        f = self.f
        t = self.theme
        s = self.svg
        width = f.width
        total_h = f.height + self.top_h + self.legend_bottom_h + self.caption_h
        s.rect(0, 0, width, total_h, t.bg)
        if self.title:
            s.text(self.title, 10, self.title_h / 2 + 2, f.fs + 2, t.text, middle=True, bold=True)
        if self.subtitle:
            y = self.title_h + self.subtitle_h / 2 + (0 if self.title else 2)
            s.text(_fit(self.subtitle, width - 20, f.fs), 10, y, f.fs, t.muted, middle=True)
        s.add(f'<g transform="translate(0 {self.top_h})">' if self.top_h else "<g>")
        l0, l1 = f.rows()
        ticks = self._axis_ticks()
        breaks = (self.spec["time"].get("skip") or {}).get("breaks") or []
        gaps = self._visible_gaps(ticks.pinned) if f.order or breaks else []
        self._bands(l0, l1)
        self._shade()
        self._grid(ticks, gaps)
        if any(ly.get("labels") == "stems" for ly in self._layers("events")):
            px, _, pw, _ = f.plot
            for r in range(l0, l1 + 1):
                y = ax.js_round(f.lane_top + f.row_mid(r)) - 1
                self._clipped_rect(px, y, pw, 2, t.muted, 0.5)
        for spec in self._layers("values"):
            self._values(spec, l0, l1)
        bars = [self._bars_of(spec) for spec in self._layers("intervals")]
        self.drawn_bars = {b["spec"]["name"]: b for b in bars if b is not None}
        for b in bars:
            if b is not None:
                self._draw_bars(b, l0, l1)
        for spec in self._layers("events"):
            self._events(spec, l0, l1)
        # the front: axis, names, text, notes
        self._axis(ticks)
        self._lanes(l0, l1)
        for b in bars:
            if b is not None:
                self._bar_front(b, l0, l1, self.in_view <= LABEL_BUDGET)
        for spec, data in self.raw_layers:
            if spec.get("labels") == "stems" and self._stems(spec, data, l0, l1):
                self.stems_fit.add(spec["name"])
        self._marked(l0, l1)
        if self.in_view <= LABEL_BUDGET:
            self._labels(l0, l1)
        self._notes()
        self._now_line()
        self._value_scales(l0, l1)
        if gaps:
            self._gap_marks(gaps)
        if self.legend_column:
            self._draw_legend()
        s.add("</g>")
        if self.legend_where == "top":
            self._draw_band(self.title_h + self.subtitle_h)
        elif self.legend_where == "bottom":
            self._draw_band(self.top_h + f.height)
        if self.caption:
            y = self.top_h + f.height + self.legend_bottom_h + self.caption_h / 2
            size = max(6, f.fs - 1)
            s.text(_fit(self.caption, width - 20, size), 10, y, size, t.muted, middle=True)
        defs = f"<defs>{''.join(s.defs)}</defs>" if s.defs else ""
        head = (
            f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{total_h}" '
            f'viewBox="0 0 {width} {total_h}" font-family="{escape(t.font, {'"': "&quot;"})}">'
        )
        # what the picture shows, for screen readers and search: the title (else the kind of
        # chart), then the subtitle, the plot's description (or alt=) and the caption
        described = self.description
        name = self.title or described.split(". ", 1)[0].rstrip(".") or "Timeline"
        title = f"<title>{escape(name)}</title>"
        about = " ".join(x for x in (self.subtitle, described, self.caption) if x)
        if about:
            title += f"<desc>{escape(about)}</desc>"
        return head + title + defs + "".join(s.parts) + "</svg>\n"

    def _layers(self, kind: str) -> list[dict[str, Any]]:
        return [ly for ly in self.spec["layers"] if ly["type"] == kind]

    def _clipped_rect(
        self, x: float, y: float, w: float, h: float, fill: str, opacity: float = 1
    ) -> None:
        """A rectangle cut to the plot."""
        px, py, pw, ph = self.f.plot
        x0, x1 = max(x, px), min(x + w, px + pw)
        y0, y1 = max(y, py), min(y + h, py + ph)
        if x1 > x0 and y1 > y0:
            self.svg.rect(x0, y0, x1 - x0, y1 - y0, fill, opacity)

    def _bands(self, l0: int, l1: int) -> None:
        f, t = self.f, self.theme
        _, py, _, ph = f.plot
        headers = set(self.tree.get("header") or []) if self.tree else set()
        for r in range(l0, l1 + 1):
            y = f.lane_top + f.row_top(r)
            y0, y1 = max(y, py), min(y + f.row_h(r), py + ph)
            if y1 <= y0:
                continue
            if f.lane_at[r] in headers:
                self.svg.rect(0, y0, f.width, y1 - y0, t.grid, 0.55)
                if y >= py:
                    self.svg.rect(0, round(y), f.width, 1, t.muted)
            elif r % 2 == 1:
                self.svg.rect(0, y0, f.width, y1 - y0, t.band)

    def _shade(self) -> None:
        """shade=: weekends, hours and ranges tinted across the plot (``renderFrame``); not on
        the Order scale."""
        f, t = self.f, self.theme
        if f.order:
            return
        shaded = shading.stretches(
            self.spec["time"].get("shade"), self.time_axis, f.left, f.right, f.scale
        )
        px, py, pw, ph = f.plot
        for a, b in shaded:
            x0, x1 = max(px, f.px(a)), min(px + pw, f.px(b))
            if x1 > x0:
                self.svg.rect(x0, py, max(1, x1 - x0), ph, t.muted, shading.SHADE_ALPHA)

    def _axis_ticks(self) -> ax.AxisTicks:
        f = self.f
        width = f.plot[2]
        target = width * 11 / (f.fs - 1)
        kind = self.spec["time"]["kind"]
        if f.order or kind == "order":
            order = ax.TimeAxis(
                {"kind": "order", "unit": "", "origin_ns": "0", "origin": 0, "timezone": "UTC"}
            )
            t = order.ticks(f.left, f.right, target)
            if self.seq is not None and self.seq.count and kind != "order":
                i = max(0, min(self.seq.count - 1, math.ceil(f.left)))
                t.pinned = f"from {self.time_axis.format_full(self.seq.time(i))}"
            return t
        return self.time_axis.ticks(f.left, f.right, target)

    def _grid(self, ticks: ax.AxisTicks, gaps: list[tuple[float, str | None]]) -> None:
        f, t = self.f, self.theme
        _, py, _, ph = f.plot
        for x, _label in gaps:
            gx = round(x) + 0.5
            self.svg.line(gx, py, gx, py + ph, t.grid, stroke_dasharray="2 3")
        for tick in self.time_axis.grid_ticks(ticks):
            x = round(f.px(tick.x)) + 0.5
            self.svg.line(x, py, x, py + ph, t.grid)

    def _axis(self, ticks: ax.AxisTicks) -> None:
        for band in self.f.axis_bands():
            self._axis_band(ticks, band)

    def _axis_band(self, ticks: ax.AxisTicks, band: tuple[float, int, bool]) -> None:
        f, t, s = self.f, self.theme, self.svg
        px, _, pw, _ = f.plot
        rows = f.axis_rows(band)
        s.rect(0, band[0], f.width, band[1], t.bg)
        s.line(px, rows["line"], px + pw, rows["line"], t.muted)
        size = f.font(-1)
        last_end = -math.inf
        marks: list[str] = []
        # a tick at a larger unit's start stands out (the browser's drawAxis)
        larger = {c.x for c in ticks.context}
        for tick in ticks.minor:
            x = f.px(tick.x)
            mx = round(x) + 0.5
            if px <= mx <= px + pw:
                marks.append(f"M{_f(mx)} {_f(rows['tick0'])}V{_f(rows['tick1'])}")
            if x < px or x > px + pw:
                continue
            w = text_width(tick.label, size)
            cx = min(px + pw - w / 2, max(px + w / 2, x))
            if cx - w / 2 > last_end + 6:
                major = tick.x in larger
                s.text(
                    tick.label,
                    cx,
                    rows["label"],
                    size,
                    t.text if major else t.muted,
                    anchor="middle",
                    weight=500 if major else None,
                )
                last_end = cx + w / 2
        s.path("".join(marks), stroke=t.muted, fill="none")
        # context row: boundaries, and the unit of the left edge pinned there
        y = rows["context"]
        pinned_end = px + 4 + text_width(ticks.pinned, size)
        first = f.px(ticks.context[0].x) if ticks.context else math.inf
        if ticks.pinned and first > pinned_end + 8:
            s.text(_ellipsize(ticks.pinned, pw - 4, size), px + 4, y, size, t.muted)
        for c in ticks.context:
            x = f.px(c.x)
            if x < px - 1 or x > px + pw:
                continue
            s.rect(round(x), rows["mark"], 1, ax.js_round(f.fs * 1.17), t.muted)
            # whole or not at all: "Nove" at the right edge reads as a word of its own
            if x + 4 + text_width(c.label, size) <= px + pw:
                s.text(c.label, x + 4, y, size, t.muted)

    def _lane_lines(self, name: str, room: float, row: int) -> list[str]:
        """A lane's name in lines no wider than ``room`` (``laneLines``)."""
        f = self.f
        wrap = (self.spec["lanes"].get("layout") or {}).get("wrap") is True
        return lane_lines(
            name, room, max(1, math.floor((f.row_h(row) - 2) / _name_line_height(f.fs))), wrap,
            lambda x: text_width(x, f.fs),
        )  # fmt: skip

    def _name_lines(self, lines: list[str], x: float, y: float, anchor: str) -> None:
        """Lines of a lane's name centered on ``y`` (``fillLines``)."""
        f = self.f
        step = _name_line_height(f.fs)
        top = y - (len(lines) - 1) * step / 2
        for i, line in enumerate(lines):
            self.svg.text(
                line, x, top + i * step, f.fs, self.theme.text, anchor=anchor, middle=True
            )

    def _lanes(self, l0: int, l1: int) -> None:
        f, t, s = self.f, self.theme, self.svg
        px, py, _, ph = f.plot
        lanes = self.spec["lanes"]
        if lanes.get("show_names") is not False:
            tree = self.tree
            headers = set(tree.get("header") or []) if tree else set()
            tri = max(3, ax.js_round(f.fs * 0.32))
            # Lanes.wrap: long names on as many lines as the lane has room for
            wrap = (lanes.get("layout") or {}).get("wrap") is True
            for r in range(l0, l1 + 1):
                lane = f.lane_at[r]
                y = f.lane_top + f.row_mid(r)
                if y < py or y > py + ph:
                    continue
                name = self.labels[lane]
                lined = wrap or "\n" in name
                if not tree or lane >= len(tree["depth"]):
                    # a pinned lane's name leaves room for its pin
                    room = px - 12 - (PIN_ROOM if r < f.pinned_rows else 0)
                    if lined:
                        self._name_lines(self._lane_lines(name, room, r), px - 8, y, "end")
                        continue
                    s.text(
                        _ellipsize(name, room, f.fs),
                        px - 8,
                        y,
                        f.fs,
                        t.text,
                        anchor="end",
                        middle=True,
                    )
                    continue
                x = self._indent(f.fs, tree["depth"][lane])
                folded = not self.is_open[lane]
                if tree["size"][lane] > 1:
                    cx = x - ax.js_round(f.fs * 0.6)
                    if folded:
                        pts = [
                            (cx - tri * 0.6, y - tri),
                            (cx + tri * 0.8, y),
                            (cx - tri * 0.6, y + tri),
                        ]
                    else:
                        pts = [
                            (cx - tri, y - tri * 0.6),
                            (cx + tri, y - tri * 0.6),
                            (cx, y + tri * 0.8),
                        ]
                    d = "M" + "L".join(f"{_f(a)} {_f(b)}" for a, b in pts) + "Z"
                    s.path(d, fill=t.muted)
                bold = lane in headers
                room = px - 8 - x
                if lined and not bold:
                    lines = self._lane_lines(name, room, r)
                    if len(lines) > 1:
                        self._name_lines(lines, x, y, "start")
                        continue
                shown = _ellipsize(name, room, f.fs, bold)
                if folded and tree["size"][lane] > 1:
                    more = f" +{ax.fmt_number(tree['size'][lane] - 1)}"
                    if text_width(name + more, f.fs, bold) <= room and shown == name:
                        s.text(name, x, y, f.fs, t.text, middle=True, bold=bold)
                        s.text(
                            more, x + text_width(name, f.fs, bold), y, f.fs, t.muted, middle=True
                        )
                        continue
                s.text(shown, x, y, f.fs, t.text, middle=True, bold=bold)
        if lanes.get("title"):
            size = f.font(-1)
            title = _ellipsize(lanes["title"], px - 12, size)
            bands = f.axis_bands()
            y = f.axis_rows(bands[0])["label"] if bands else f.axis_h - ax.js_round(f.fs * 0.75)
            s.text(title, px - 8, y, size, t.muted, anchor="end")
        if f.pinned_rows:  # pinned lanes: a pin by each name, a line under them
            for r in range(min(f.pinned_rows, len(f.lane_at))):
                y = f.lane_top + f.row_mid(r)
                s.add(f'<circle cx="4" cy="{_f(y - 2.5)}" r="2.5" fill="{t.muted}"/>')
                s.line(4, y, 4, y + 4.5, t.muted, 1.5)
            y = round(py + f.row_top(f.pinned_rows)) + 0.5
            s.line(0, y, px + f.plot[2], y, t.muted)
        scroll, total = f.scroll_bar or (f.scroll, f.rows_h())
        if total > ph + 1:  # a scroll bar: there are more lanes than the picture shows
            s.rect(f.width - 5, py, 3, ph, t.grid)
            s.rect(f.width - 5, py + scroll / total * ph, 3, max(12, ph / total * ph), t.muted)

    # -- events

    def _events(self, spec: dict[str, Any], l0: int, l1: int) -> None:
        name = spec["name"]
        levels = spec.get("levels")
        if levels:
            got = self._event_window(spec, levels, l0, l1)
            if got is None:
                return
            if got[0] == "bins":
                self._bins(spec, got[1], l0, l1)
                return
            data = self._decode_events(got[1])
            index = self.data.arr(got[1]["index"])
        else:
            data = self._decode_events(spec)
            index = None
        selected = self._selected(name, data["count"], index)
        dy = self._draw_events(spec, data, selected, l0, l1)
        self.drawn_events[name] = (data, index, dy)

    def _event_window(
        self, spec: dict[str, Any], levels: dict[str, Any], l0: int, l1: int
    ) -> tuple[str, dict[str, Any]] | None:
        """What the browser draws of an events layer sent as levels: ("events", a window's
        spec) when few enough are in view, else ("bins", a level's)."""
        f = self.f
        scale = "order" if f.order else "time"
        d = self.scene.detail.get(spec["name"])
        if not isinstance(d, sc.Detail):
            return None
        x = d.x[scale]
        lane = d.layout.marks.lane
        count = 0
        for r in range(l0, l1 + 1):
            i0 = int(np.searchsorted(lane, f.lane_at[r], "left"))
            i1 = int(np.searchsorted(lane, f.lane_at[r], "right"))
            seg = x[i0:i1]
            count += int(
                np.searchsorted(seg, f.right, "right") - np.searchsorted(seg, f.left, "left")
            )
        if count <= levels["raw"]:
            answer, buffers = self.scene.window(spec["name"], scale, f.left, f.right, None)
            self.data.add(buffers)
            return "events", answer["spec"]
        pyramid = levels[scale]
        want = events_level(pyramid["top"], f.scale)
        sent = pyramid["levels"]
        if sent and want > sent[-1]["k"] and levels["windows"]:
            answer, buffers = self.scene.window(spec["name"], scale, f.left, f.right, want)
            if answer["range"][0] <= f.left and answer["range"][1] >= f.right:
                self.data.add(buffers)
                return "bins", answer["spec"]
        if not sent:
            return None
        at = 0
        for i, level in enumerate(sent):
            if level["k"] <= want:
                at = i
        return "bins", sent[at]

    def _hide_codes(self, name: str) -> np.ndarray | None:
        """Per color category of layer ``name``: whether it is hidden (``plot.hidden``);
        None: none are (``hiding.ts``)."""
        layer = next((ly for ly in self.spec["layers"] if ly["name"] == name), None)
        legend = (layer or {}).get("color", {}).get("legend")
        if not legend or legend["kind"] != "categories" or not legend.get("hideable"):
            return None
        off = set(self.plot.hidden.get(legend["title"], ()))
        hide = np.array([it["label"] in off for it in legend["items"]], dtype=bool)
        return hide if hide.any() else None

    def _shown_range(self, name: str) -> tuple[float, float] | None:
        """The range shown of layer ``name``'s colors by numbers (``plot.shown``), or None."""
        layer = next((ly for ly in self.spec["layers"] if ly["name"] == name), None)
        legend = (layer or {}).get("color", {}).get("legend")
        if not legend or legend["kind"] != "continuous" or not legend.get("hideable"):
            return None
        return self.plot.shown.get(legend["title"])

    def _hidden(
        self, name: str, codes: dict[str, Any] | None, numbers: dict[str, Any] | None = None
    ) -> np.ndarray | None:
        """Per mark (``codes``: each one's category, ``numbers``: its number of a continuous
        color): whether it is hidden; None: none are."""
        shown = self._shown_range(name)
        if shown is not None and numbers:
            v = self.data.arr(numbers)
            return ~((v >= shown[0]) & (v <= shown[1]))  # (NaN: no number, hidden)
        hide = self._hide_codes(name)
        if hide is None or not codes:
            return None
        c = self.data.arr(codes).astype(np.int64)
        out = np.zeros(len(c), dtype=bool)
        ok = c < len(hide)
        out[ok] = hide[c[ok]]
        return out

    def _bins_hidden(self, name: str, spec: dict[str, Any]) -> np.ndarray | None:
        """Per bin of a layer sent as levels: whether every category in it is hidden, or none
        of its numbers is in the range shown."""
        shown = self._shown_range(name)
        if shown is not None and spec.get("vlo") and spec.get("vhi"):
            vlo, vhi = self.data.arr(spec["vlo"]), self.data.arr(spec["vhi"])
            return ~((vhi >= shown[0]) & (vlo <= shown[1]))
        cats = spec.get("cats")
        hide = self._hide_codes(name)
        if hide is None or not cats:
            return None
        bits = 0
        for c in np.flatnonzero(hide[:31]).tolist():
            bits |= 1 << c
        if len(hide) > 31 and hide[31:].all():
            bits |= 1 << 31
        held = self.data.arr(cats).astype(np.int64)
        return (held != 0) & ((held & ~bits & 0xFFFFFFFF) == 0)

    def _decode_events(self, spec: dict[str, Any]) -> dict[str, Any]:
        d = self.data
        n = spec["count"]
        x = d.arr(spec["rank"] if self.f.order else spec["time"]).astype(np.float64)
        size = (
            d.arr(spec["size"]["values"]).astype(np.float64)
            if spec["size"]["values"]
            else np.full(n, float(spec["size"]["value"] or 8))
        ) * self.f.mark_scale
        symbol = (
            d.arr(spec["symbol"]["values"]).astype(np.int64)
            if spec["symbol"]["values"]
            else np.full(
                n, max(0, _symbol_index(spec["symbol"]["value"] or "circle")), dtype=np.int64
            )
        )
        return {
            "count": n,
            "x": x,
            "lane": d.arr(spec["lane"]).astype(np.int64),
            "starts": d.arr(spec["lane_starts"]).astype(np.int64),
            "size": size,
            "color": self._colors(spec["color"], d, n),
            "symbol": symbol,
            "text": d.strings(spec["text"]) if spec.get("text") else None,
            "importance": d.arr(spec["importance"]) if spec.get("importance") else None,
            "image": d.arr(spec["image"]["index"]) if spec.get("image") else None,
            "image_sources": d.strings(spec["image"]["sources"]) if spec.get("image") else [],
            "segments": d.arr(spec["route"]["segments"]) if spec.get("route") else None,
            "hidden": self._hidden(
                spec["name"], spec["color"].get("codes"), spec["color"].get("numbers")
            ),
        }

    def _colors(self, color: dict[str, Any], d: _Buffers, n: int) -> np.ndarray:
        """RGBA bytes per mark: its own, the layer's color, or the theme's accent."""
        if color.get("rgba"):
            rgba = d.arr(color["rgba"]).reshape(-1, 4).astype(np.int64)
            return self._stepped(rgba, color.get("steps"))
        solid = color.get("solid")
        hex_color = self.theme.accent if not solid or solid == "theme" else solid
        out = np.empty((n, 4), dtype=np.int64)
        out[:, :3] = _rgb(hex_color)
        out[:, 3] = color.get("alpha", 255)
        return out

    def _stepped(self, rgba: np.ndarray, steps: list[list[str]] | None) -> np.ndarray:
        """RGBA bytes in the step of the background: on a dark one, each light step of the
        default palette in ``steps`` (pairs ``[light, dark]``) becomes its dark step."""
        if not self.theme.dark or not steps:
            return rgba
        out = rgba.copy()
        for light, dark in steps:
            hit = (rgba[:, :3] == _rgb(light)).all(axis=1)
            out[hit, :3] = _rgb(dark)
        return out

    def _selected(self, name: str, n: int, index: np.ndarray | None) -> np.ndarray:
        """Which of these marks are selected (``index``: each one's among the layer's)."""
        marks = self.f.marks.get(name)
        if marks is None or not len(marks):
            return np.zeros(n, dtype=bool)
        if index is None:
            out = np.zeros(n, dtype=bool)
            out[marks[(marks >= 0) & (marks < n)]] = True
            return out
        return np.isin(index.astype(np.int64), marks.astype(np.int64))

    def _cull(
        self, x: np.ndarray, starts: np.ndarray, l0: int, l1: int, a: float, b: float
    ) -> np.ndarray:
        """The marks of the lanes on rows l0..l1 from a to b."""
        f = self.f
        parts = []
        for r in range(max(0, l0), min(l1, len(f.lane_at) - 1) + 1):
            lane = f.lane_at[r]
            if lane + 1 >= len(starts):
                continue
            s0, s1 = int(starts[lane]), int(starts[lane + 1])
            i0 = s0 + int(np.searchsorted(x[s0:s1], a, "left"))
            i1 = i0 + int(np.searchsorted(x[i0:s1], b, "right"))
            parts.append(np.arange(i0, i1))
        return np.concatenate(parts) if parts else np.zeros(0, dtype=np.int64)

    def _draw_events(
        self, spec: dict[str, Any], data: dict[str, Any], selected: np.ndarray, l0: int, l1: int
    ) -> np.ndarray:
        """The marks in view; each one's offset (dodged)."""
        f, t = self.f, self.theme
        px, py, pw, ph = f.plot
        x, size = data["x"], data["size"]
        margin = 12 / f.scale
        vis = self._cull(x, data["starts"], l0, l1, f.left - margin, f.left + pw / f.scale + margin)
        if data["hidden"] is not None:  # not the marks of hidden categories
            vis = vis[~data["hidden"][vis]]
        self.in_view += len(vis)
        dy = np.zeros(data["count"])
        if spec.get("overlap") == "dodge" and f.dodge and spec.get("labels") != "stems":
            dy = self._dodge(data, l0, l1)
        rows = f.slot[data["lane"][vis]]
        xs = f.px(x[vis])
        ys = f.lane_top + f.row_mid(rows) + dy[vis]
        rs = size[vis] / 2
        col = data["color"][vis]
        alpha = col[:, 3] / 255 * np.where(f.fade & ~selected[vis], 0.2, 1)
        # the browser clips marks at the plot's edges; a picture leaves out those whose center
        # is outside it
        keep = (ys >= py) & (ys <= py + ph) & (xs >= px) & (xs <= px + pw)
        groups: dict[tuple[int, int, int, float, bool], list[str]] = {}
        sym = data["symbol"][vis]
        for j in np.nonzero(keep)[0].tolist():
            c = col[j]
            key = (int(c[0]), int(c[1]), int(c[2]), round(float(alpha[j]), 2), _hollow(int(sym[j])))
            groups.setdefault(key, []).append(
                symbol_path(int(sym[j]), float(xs[j]), float(ys[j]), float(rs[j]))
            )
        for (r, g, b, a, hollow), paths in groups.items():
            color = _hex(r, g, b)
            opacity = a if a < 1 else None
            if hollow:
                self.svg.path(
                    "".join(paths),
                    fill="none",
                    stroke=color,
                    stroke_width=1.6,
                    stroke_opacity=opacity,
                )
            else:
                self.svg.path("".join(paths), fill=color, fill_opacity=opacity)
        rings = [
            symbol_path(0, float(xs[j]), float(ys[j]), float(rs[j]) + 2)
            for j in np.nonzero(keep & selected[vis])[0].tolist()
        ]
        if rings:
            self.svg.path("".join(rings), fill="none", stroke=t.select, stroke_width=1.8)
        self._routes(spec, data, dy, l0, l1)
        self.raw_layers.append(
            (
                spec,
                {
                    **data,
                    "vis": vis[keep],
                    "xs": xs[keep] - px,
                    "ys": ys[keep],
                    "selected": selected,
                },
            )
        )
        return dy

    def _dodge(self, data: dict[str, Any], l0: int, l1: int) -> np.ndarray:
        """Each mark's vertical offset: those that would overlap spread over sub-rows
        (``dodgeLayer``), over three views of time as the browser does."""
        f = self.f
        x, sizes, starts = data["x"], data["size"], data["starts"]
        span = f.right - f.left
        a, b = f.left - span, f.right + span
        dy = np.zeros(data["count"])
        ranges = []
        max_size = 1.0
        for r in range(max(0, l0 - 2), min(l1 + 2, len(f.lane_at) - 1) + 1):
            lane = f.lane_at[r]
            if lane + 1 >= len(starts):
                continue
            s0, s1 = int(starts[lane]), int(starts[lane + 1])
            i0 = s0 + int(np.searchsorted(x[s0:s1], a, "left"))
            i1 = i0 + int(np.searchsorted(x[i0:s1], b, "right"))
            if i1 > i0:
                max_size = max(max_size, float(sizes[i0:i1].max()))
            ranges.append((i0, i1, float(f.row_h(r))))
        # each lane's sub-rows from its own height; one count of them for the layer
        hidden = data["hidden"]
        for i0, i1, h in ranges:
            rows = rows_for(h, max_size, spacing(h, max_size, math.inf))
            idx = np.arange(i0, i1) if hidden is None else i0 + np.flatnonzero(~hidden[i0:i1])
            dy[idx] = dodge((x[idx] - f.left) * f.scale, max_size * 0.85, rows)
        pairs = max(
            (float(np.abs(dy[i0:i1]).max()) for i0, i1, _ in ranges if i1 > i0), default=0.0
        )
        for i0, i1, h in ranges:
            dy[i0:i1] *= spacing(h, max_size, pairs)
        return dy

    def _routes(
        self, spec: dict[str, Any], data: dict[str, Any], dy: np.ndarray, l0: int, l1: int
    ) -> None:
        route = spec.get("route")
        seg = data["segments"]
        if not route or seg is None or not route["count"]:
            return
        f, t = self.f, self.theme
        pw = f.plot[2]
        x, lane, col = data["x"], data["lane"], data["color"]
        right = f.left + pw / f.scale
        solid = route.get("color")
        color = (t.text if solid == "theme" else solid) if solid else None
        by_color: dict[str, list[str]] = {}
        n = 0
        for k in range(route["count"]):
            if n >= ROUTE_BUDGET:
                break
            i, j = int(seg[2 * k]), int(seg[2 * k + 1])
            if data["hidden"] is not None and (data["hidden"][i] or data["hidden"][j]):
                continue
            xa, xb = x[i], x[j]
            if (xa < f.left and xb < f.left) or (xa > right and xb > right):
                continue
            la, lb = int(f.slot[lane[i]]), int(f.slot[lane[j]])
            if la < 0 or lb < 0 or (la < l0 and lb < l0) or (la > l1 and lb > l1):
                continue
            ya = f.lane_top + f.row_mid(la) + dy[i]
            yb = f.lane_top + f.row_mid(lb) + dy[j]
            cut = _clip_segment(f.px(xa), ya, f.px(xb), yb, f.plot)
            if cut is None:
                continue
            c = color or _hex(int(col[i][0]), int(col[i][1]), int(col[i][2]))
            by_color.setdefault(c, []).append(
                f"M{_f(cut[0])} {_f(cut[1])}L{_f(cut[2])} {_f(cut[3])}"
            )
            n += 1
        for c, parts in by_color.items():
            self.svg.path(
                "".join(parts),
                fill="none",
                stroke=c,
                stroke_width=float(route["width"]),
                stroke_opacity=0.55,
            )

    def _bins(self, layer: dict[str, Any], spec: dict[str, Any], l0: int, l1: int) -> None:
        """A level's bins: of many events a bar from the first to the last, as tall as its
        count (on a log scale); of one event that event (``BinsLayer``)."""
        f, d = self.f, self.data
        px, py, pw, ph = f.plot
        n = spec["count"]
        starts = d.arr(spec["lane_starts"]).astype(np.int64)
        lo, hi = d.arr(spec["lo"]), d.arr(spec["hi"])
        counts = d.arr(spec["n"]).astype(np.int64)
        lanes = np.repeat(np.arange(len(starts) - 1), np.diff(starts))
        color = self._colors({**layer["color"], "rgba": spec.get("rgba")}, d, n)
        symbol = (
            d.arr(spec["symbol"]).astype(np.int64)
            if spec.get("symbol")
            else np.full(n, max(0, _symbol_index(layer["symbol"]["value"] or "circle")))
        )
        size = (
            d.arr(spec["size"]).astype(np.float64)
            if spec.get("size")
            else np.full(n, float(layer["size"]["value"] or 8))
        ) * f.mark_scale
        top = math.log1p(max(2, spec["most"]))
        held = self._held(layer["name"], starts, lo, hi) if f.fade else None
        vis = []
        for r in range(l0, l1 + 1):
            lane = f.lane_at[r]
            if lane + 1 >= len(starts):
                continue
            s0, s1 = int(starts[lane]), int(starts[lane + 1])
            i0 = s0 + int(np.searchsorted(hi[s0:s1], f.left, "left"))
            i1 = i0 + int(np.searchsorted(lo[i0:s1], f.right, "right"))
            vis.extend(range(i0, i1))
        off = self._bins_hidden(layer["name"], spec)
        if off is not None:  # bins of hidden categories only
            vis = [i for i in vis if not off[i]]
        self.in_view += int(counts[vis].sum()) if vis else 0
        marks: dict[tuple[int, int, int, float], list[str]] = {}
        for i in vis:
            row = int(f.slot[lanes[i]])
            c = color[i]
            faded = held is not None and not held[i]
            if counts[i] > 1:
                x0, x1 = f.px(lo[i]), f.px(hi[i])
                x1 = max(x1, x0 + 1)
                cy, h = bar_box(
                    f.lane_top + f.row_top(row),
                    f.row_h(row),
                    0,
                    1,
                    BIN_FILL,
                    1e6,
                    -2 - max(0.22, math.log1p(counts[i]) / top),
                )
                a0 = max(x0, px - 8)
                b0 = min(max(x1 - (1 if x1 - x0 > 3 else 0), x0 + 1), px + pw + 8)
                a = c[3] / 255 * (0.22 if faded else 1)
                self._clipped_rect(a0, cy - h / 2, max(1, b0 - a0), h, _hex(*c[:3].tolist()), a)
            else:
                x = f.px(lo[i])
                y = f.lane_top + f.row_mid(row)
                r = size[i] / 2
                if px <= x <= px + pw and py <= y <= py + ph:
                    a = c[3] / 255 * (0.2 if faded else 1)
                    key = (int(c[0]), int(c[1]), int(c[2]), round(a, 2))
                    marks.setdefault(key, []).append(symbol_path(int(symbol[i]), x, y, r))
        for (r, g, b, a), paths in marks.items():
            self.svg.path("".join(paths), fill=_hex(r, g, b), fill_opacity=a if a < 1 else None)
        self.binned.add(layer["name"])

    def _held(self, name: str, starts: np.ndarray, lo: np.ndarray, hi: np.ndarray) -> np.ndarray:
        """Which bins hold a selected event (``BinsLayer.select``): those a selection does
        not fade."""
        held = np.zeros(len(lo), dtype=bool)
        at = self.plot._marked.get(name)
        if not at:
            return held
        rows = np.frombuffer(at, dtype="<f8").reshape(-1, 3)
        xs, lanes = rows[:, 1 if self.f.order else 0], rows[:, 2].astype(np.int64)
        for lane in np.unique(lanes):
            if lane + 1 >= len(starts):
                continue
            s0, s1 = int(starts[lane]), int(starts[lane + 1])
            x = xs[lanes == lane]
            i = s0 + np.searchsorted(hi[s0:s1], x, "left")
            ok = i < s1
            i, x = i[ok], x[ok]
            held[i[lo[i] <= x]] = True
        return held

    def _marked(self, l0: int, l1: int) -> None:
        """The selected events of layers drawn as bins: rings over the bins (``drawMarked``)."""
        f = self.f
        px, py, pw, ph = f.plot
        rings = []
        for name in self.binned:
            at = self.plot._marked.get(name)
            if not at:
                continue
            rows = np.frombuffer(at, dtype="<f8").reshape(-1, 3)
            for t, order, lane in rows.tolist():
                row = int(f.slot[int(lane)])
                if row < l0 or row > l1 or row < 0:
                    continue
                x = f.px(order if f.order else t)
                y = f.lane_top + f.row_mid(row)
                r = max(2.5, min(5, f.row_h(row) * 0.22))
                if px - r <= x <= px + pw + r and py <= y <= py + ph:
                    rings.append(symbol_path(0, x, y, r))
        if rings:
            self.svg.path("".join(rings), fill="none", stroke=self.theme.select, stroke_width=2)

    def _labels(self, l0: int, l1: int) -> None:
        """Events' text beside their marks, the more important first, none over another."""
        f, t = self.f, self.theme
        px, py, pw, ph = f.plot
        size = f.font(-1)
        half = f.fs / 2
        for spec, data in self.raw_layers:
            text = data["text"]
            if not text or spec["name"] in self.stems_fit:
                continue
            vis, xs, ys = data["vis"], data["xs"], data["ys"]
            order = list(range(len(vis)))
            imp = data["importance"]
            if imp is not None:
                order.sort(key=lambda j: (-float(imp[vis[j]]), float(xs[j])))
            taken: list[tuple[float, float, float, float]] = []
            for j in order:
                label = text[int(vis[j])]
                if not label:
                    continue
                x = px + float(xs[j]) + float(data["size"][vis[j]]) / 2 + 3
                y = float(ys[j])
                w = text_width(label, size)
                box = (x, y - half, x + w, y + half)
                if any(
                    box[0] < q[2] + 2 and box[2] + 2 > q[0] and box[1] < q[3] and box[3] > q[1]
                    for q in taken
                ):
                    continue
                taken.append(box)
                if y < py or y > py + ph or x > px + pw:
                    continue
                shown = _ellipsize(label, px + pw - x, size)
                self.svg.text(shown, x, y, size, t.text, middle=True, halo=t.bg)
                if len(taken) > LABEL_BUDGET:
                    break

    def _stems(self, spec: dict[str, Any], data: dict[str, Any], l0: int, l1: int) -> bool:
        """The text of a stems layer in boxes above and below its lanes' lines, joined to the
        events by stems; events without room for a box counted in badges ("+N")
        (``drawStems``). False when the lanes have no room for a level of boxes."""
        f, t, s = self.f, self.theme, self.svg
        text = data["text"]
        if not text:
            return False
        px, _, pw, _ = f.plot
        shape = "curved" if spec.get("stem_shape") == "curved" else "straight"
        line_h = ax.js_round(f.fs * 1.3)
        pad_x, pad_y, gap = 9, 5, 7
        sizes = data["size"]
        mark_r = max(2.0, float(sizes[:1000].max()) / 2) if len(sizes) else 2.0
        start = mark_r + (26 if shape == "curved" else 12)
        title_size, time_size, badge_size = max(6, f.fs - 1), max(6, f.fs - 2.5), max(6, f.fs - 2)
        width = spec.get("label_width")
        max_w = math.inf if width == 0 else float(width) if width is not None else 16.0 * f.fs
        x, starts, imp = data["x"], data["starts"], data["importance"]
        # images (image=): a square at a box's left, IMAGE_LINES lines high; a layer with any
        # makes all its boxes that high
        pictures = data.get("image")
        thumb = st.IMAGE_LINES * line_h
        has_image = (
            (lambda i: bool(pictures[i] != st.NO_IMAGE))
            if pictures is not None
            else (lambda i: False)
        )
        any_image = pictures is not None and bool((pictures != st.NO_IMAGE).any())
        lines_of: dict[int, list[tuple[str, bool]]] = {}
        per_row: dict[int, list[st.StemItem]] = {}
        most = 1
        # laid out over the view (the browser lays them out over three, to pan)
        for r in range(max(0, l0 - 1), min(l1 + 1, len(f.lane_at) - 1) + 1):
            lane = f.lane_at[r]
            if lane + 1 >= len(starts):
                continue
            s0, s1 = int(starts[lane]), int(starts[lane + 1])
            i0 = s0 + int(np.searchsorted(x[s0:s1], f.left, "left"))
            i1 = i0 + int(np.searchsorted(x[i0:s1], f.right, "right"))
            items = []
            for i in range(i0, i1):
                if not text[i] or (data["hidden"] is not None and data["hidden"][i]):
                    continue
                parts = text[i].split("\n")
                head = parts[0] if len(parts) > 1 else None
                body = " ".join(parts if head is None else parts[1:])
                inner = max_w - 2 * pad_x
                lines = (
                    [(h, True) for h in st.wrap_text(head, inner, 1, _measure(time_size))]
                    if head is not None
                    else []
                )
                lines += [(b, False) for b in st.wrap_text(body, inner, 2, _measure(title_size))]
                lines_of[i] = lines
                most = max(most, len(lines))
                w = max(text_width(tx, time_size if hd else title_size) for tx, hd in lines)
                importance = float(imp[i]) if imp is not None else 0.0
                img = thumb + pad_x if has_image(i) else 0
                items.append(
                    st.StemItem(
                        i,
                        float(x[i] - f.left) * f.scale,
                        math.ceil(w) + 2 * pad_x + img,
                        importance,
                    )
                )
            per_row[r] = items
        box_h = max(most * line_h, thumb if any_image else 0) + 2 * pad_y
        # as many levels as fit in each lane's own height
        levels_of = {r: st.levels_for(f.row_h(r), box_h, gap, start) for r in per_row}
        if max(levels_of.values(), default=0) <= 0:
            return False
        if f.order and self.seq is not None:
            ext = (-0.5, self.seq.count - 0.5)
        else:
            ext = tuple(self.spec["time"]["extent"])
        left = (max(f.left, ext[0]) - f.left) * f.scale
        right = max(left, (min(f.right, ext[1]) - f.left) * f.scale)
        space = {
            "gap": gap,
            "inset": 12,
            "left": left,
            "right": right,
            "shape": shape,
        }
        placed: dict[int, list[st.StemPlaced]] = {}
        clusters: dict[int, tuple[int, int, float, float]] = {}  # badge: n, row, px0, px1
        on_line: list[int] = []
        badge_index = -1
        for r, items in per_row.items():
            space["levels"] = levels_of[r]
            first = st.place_stems(items, **space)
            boxed = {p.index for p in first}
            hidden = [(it.index, it.x) for it in items if it.index not in boxed]
            if not hidden:
                placed[r] = first
                continue
            badges = []
            boxed_xs = [it.x for it in items if it.index in boxed]
            for c in st.cluster_hidden(hidden, 48, boxed_xs):
                w = math.ceil(text_width(f"+{len(c.indices)}", badge_size, bold=True)) + 16
                badges.append(st.StemItem(badge_index, (c.x0 + c.x1) / 2, w, -math.inf, badge=True))
                clusters[badge_index] = (len(c.indices), r, c.x0, c.x1)
                badge_index -= 1
            every = st.place_stems([*items, *badges], **space)
            placed[r] = every
            put = {p.index for p in every}
            on_line += [b.index for b in badges if b.index not in put]
        bg, ink, muted = _rgb(t.bg), _rgb(t.text), _rgb(t.muted)
        color = data["color"]

        def rgb(i: int) -> tuple[float, ...]:
            return (
                tuple(float(v) for v in muted) if i < 0 else tuple(float(v) for v in color[i][:3])
            )

        def mix(a: Sequence[float], b: Sequence[float], k: float) -> str:
            return _hex(*(ax.js_round(u + (v - u) * k) for u, v in zip(a, b, strict=True)))

        shown = []
        for r, boxes in placed.items():
            if r < l0 or r > l1:
                continue
            cy = f.lane_top + f.row_mid(r)
            for p in boxes:
                x0 = px + p.x0
                if x0 > px + pw or x0 + p.w < px:
                    continue
                shown.append(
                    (p, cy, x0, cy + st.level_offset(p.level, box_h, gap, start) - box_h / 2)
                )
        badge_h = line_h + 4
        for p, cy, _x0, top in shown:
            up = p.level > 0
            badge = p.index < 0
            ex, cx = px + p.x, px + p.cx
            y0 = cy + (-mark_r - 2 if up else mark_r + 2)
            y1 = (
                top + box_h / 2 + (badge_h / 2 if up else -badge_h / 2)
                if badge
                else top + box_h
                if up
                else top
            )
            d = f"M{_f(ex)} {_f(y0)}"
            if abs(cx - ex) > 0.5:  # an S-curve next to the line, then straight to the box
                bend = cy + (-start + 4 if up else start - 4)
                mid = (y0 + bend) / 2
                d += f"C{_f(ex)} {_f(mid)} {_f(cx)} {_f(mid)} {_f(cx)} {_f(bend)}"
            d += f"L{_f(cx)} {_f(y1)}"
            s.path(
                d,
                fill="none",
                stroke=mix(rgb(p.index), rgb(p.index), 0),
                stroke_opacity=0.7 if badge else 0.85,
                stroke_width=1.0 if badge else 1.4,
                stroke_linecap="round",
                stroke_dasharray="2 3" if badge else None,
            )
        rings = [
            symbol_path(0, px + p.x, cy, mark_r + 1) for p, cy, _x0, _top in shown if p.index >= 0
        ]
        s.path("".join(rings), fill="none", stroke=t.bg, stroke_width=2)
        for p, _cy, x0, top in shown:
            i = p.index
            if i < 0:
                n = clusters[i][0]
                by = round(top + box_h / 2 - badge_h / 2) + 0.5
                bx = round(x0) + 0.5
                s.rect(
                    bx,
                    by,
                    p.w,
                    badge_h,
                    mix(bg, muted, 0.12),
                    rx=_f(badge_h / 2),
                    stroke=mix(bg, muted, 0.5),
                )
                s.text(
                    f"+{n}",
                    x0 + p.w / 2,
                    by + badge_h / 2,
                    badge_size,
                    t.muted,
                    anchor="middle",
                    middle=True,
                    bold=True,
                )
                continue
            c = rgb(i)
            selected = bool(data["selected"][i])
            bx, by = round(x0) + 0.5, round(top) + 0.5
            s.rect(bx, by + 1.5, p.w, box_h, "#0f172a", 0.06, rx=6)  # a soft shadow
            edge = t.select if selected else mix(bg, c, 0.45)
            width = 2 if selected else None
            s.rect(bx, by, p.w, box_h, mix(bg, c, 0.09), rx=6, stroke=edge, stroke_width=width)
            text_x = x0 + pad_x
            if pictures is not None and has_image(i):  # the image, cropped to a square
                ix, iy = round(x0 + pad_x), round(top + pad_y)
                s.rect(ix, iy, thumb, thumb, mix(bg, c, 0.2), rx=4)
                s.image(ix, iy, thumb, thumb, data["image_sources"][int(pictures[i])])
                text_x += thumb + pad_x
            for k, (line, head) in enumerate(lines_of.get(i, [])):
                fill = mix(c, ink, 0.35) if head else t.text
                y = top + pad_y + line_h * (k + 0.5)
                s.text(
                    line,
                    text_x,
                    y,
                    time_size if head else title_size,
                    fill,
                    middle=True,
                    weight=500,
                )
        for index in on_line:  # badges on the line: a capsule around their events, "+N" after
            n, row, c0, c1 = clusters[index]
            if row < l0 or row > l1:
                continue
            cy = f.lane_top + f.row_mid(row)
            label = f"+{n}"
            h = max(2 * mark_r + 8, f.fs + 4)
            x0 = px + c0 - mark_r - 5
            x1 = px + c1 + mark_r + 7 + text_width(label, badge_size, bold=True) + 6
            if x1 < px or x0 > px + pw:
                continue
            s.rect(
                round(x0) + 0.5,
                round(cy - h / 2) + 0.5,
                x1 - x0,
                h,
                "none",
                rx=_f(h / 2),
                stroke=mix(bg, muted, 0.6),
            )
            s.text(
                label, x1 - 6, cy + 0.5, badge_size, t.muted, anchor="end", middle=True, bold=True
            )
        return True

    # -- bars

    def _bars_of(self, spec: dict[str, Any]) -> dict[str, Any] | None:
        """The bars the browser draws of an intervals layer: all of them, or for a layer sent
        as levels a level's or a window's."""
        levels = spec.get("levels")
        if not levels:
            return self._decode_bars(spec)
        f = self.f
        scale = "order" if f.order else "time"
        pyramid = levels[scale]
        sent = pyramid["levels"]
        if not sent:
            return None
        want = bars_level(pyramid["top"], f.scale)
        at = len(sent) - 1
        for i in range(len(sent) - 1, -1, -1):
            if sent[i]["k"] >= want:
                at = i
        d = self.scene.detail.get(spec["name"])
        few = False
        if isinstance(d, sc.BarDetail):
            x_lo, x_hi = d.x[scale]
            rows = iv.window_rows(x_lo, x_hi, d.bars.lane_starts, f.left, f.right)
            few = 0 < len(rows) <= levels["raw"]
        if levels["windows"] and (want > sent[-1]["k"] or few):
            k = max(want, sent[-1]["k"] + 1)
            answer, buffers = self.scene.window(spec["name"], scale, f.left, f.right, k)
            if answer["range"][0] <= f.left and answer["range"][1] >= f.right:
                self.data.add(buffers)
                return self._decode_bars(answer["spec"])
        return self._decode_bars(sent[at])

    def _patterns(self, spec: dict[str, Any], n: int) -> np.ndarray | None:
        """Each bar's pattern (an index into PATTERNS), or None: all solid."""
        pat = spec.get("pattern") or {}
        if pat.get("values"):
            return self.data.arr(pat["values"]).astype(np.int64)
        kind = PATTERNS.index(pat["value"]) if pat.get("value") in PATTERNS else 0
        return np.full(n, kind, np.int64) if kind else None

    def _decode_bars(self, spec: dict[str, Any]) -> dict[str, Any]:
        d = self.data
        n = spec["count"]
        rank = d.arr(spec["rank"]).astype(np.float64).reshape(-1, 2) if n else np.zeros((0, 2))
        if self.f.order:
            lo, hi = rank[:, 0].copy(), rank[:, 1].copy()
        else:
            lo, hi = d.arr(spec["start"]).astype(np.float64), d.arr(spec["end"]).astype(np.float64)
        lane = d.arr(spec["lane"]).astype(np.int64)
        starts = d.arr(spec["lane_starts"]).astype(np.int64)
        color = self._colors(spec["color"], d, n)
        if spec.get("alpha"):
            a = d.arr(spec["alpha"]).astype(np.int64)
            color[:, 3] = np.floor(color[:, 3] * a / 255 + 0.5).astype(np.int64)
        max_dur = np.zeros(max(0, len(starts) - 1))
        if n:
            np.maximum.at(max_dur, lane, hi - lo)
        index = d.arr(spec["index"]).astype(np.int64) if spec.get("index") else None
        return {
            "spec": spec,
            "count": n,
            "lo": lo,
            "hi": hi,
            "lane": lane,
            "starts": starts,
            "row": d.arr(spec["row"]).astype(np.float64),
            "rows": d.arr(spec["rows"]).astype(np.float64),
            "kind": d.arr(spec["kind"]).astype(np.int64),
            "color": color,
            "progress": d.arr(spec["progress"]) if spec.get("progress") else None,
            "baseline": d.arr(spec["baseline"]).astype(np.float64)
            if spec.get("baseline")
            else None,
            "deadline": d.arr(spec["deadline"]).astype(np.float64)
            if spec.get("deadline")
            else None,
            "pattern": self._patterns(spec, n),
            "text": d.strings(spec["text"]) if spec.get("text") else None,
            "links": d.arr(spec["links"]["pairs"]) if spec.get("links") else None,
            "critical": d.arr(spec["critical"]["segments"])
            if (spec.get("critical") or {}).get("count")
            else None,
            "max_dur": max_dur,
            "selected": self._selected(
                spec["name"], n, np.where(index == MERGED, -1, index) if index is not None else None
            ),
            "start": d.arr(spec["start"]).astype(np.float64),
            "end": d.arr(spec["end"]).astype(np.float64),
            "index": index,
            "hidden": self._hidden(
                spec["name"], spec["color"].get("codes"), spec["color"].get("numbers")
            ),
        }

    def _bar_cull(self, b: dict[str, Any], l0: int, l1: int) -> np.ndarray:
        f = self.f
        a, z = f.left - 2 / f.scale, f.right + 2 / f.scale
        lo, hi, starts = b["lo"], b["hi"], b["starts"]
        parts = []
        for r in range(l0, l1 + 1):
            lane = f.lane_at[r]
            if lane + 1 >= len(starts):
                continue
            s0, s1 = int(starts[lane]), int(starts[lane + 1])
            i0 = s0 + int(np.searchsorted(lo[s0:s1], a - b["max_dur"][lane], "left"))
            i1 = i0 + int(np.searchsorted(lo[i0:s1], z, "right"))
            idx = np.arange(i0, i1)
            keep = hi[idx] >= a
            if b["hidden"] is not None:  # not the bars of hidden categories
                keep &= ~b["hidden"][idx]
            parts.append(idx[keep])
        return np.concatenate(parts) if parts else np.zeros(0, dtype=np.int64)

    def _max_bar(self, b: dict[str, Any]) -> float:
        if b["spec"]["height"] >= 0.99:
            return 1e6
        return self.theme.bar_height or max(16, ax.js_round(self.f.fs * 2.2))

    def _box(self, b: dict[str, Any], i: int) -> tuple[float, float, float, float, bool]:
        f = self.f
        x0, x1 = f.px(b["lo"][i]), f.px(b["hi"][i])
        row = int(f.slot[b["lane"][i]])
        cy, h = bar_box(
            f.lane_top + f.row_top(row),
            f.row_h(row),
            b["row"][i],
            b["rows"][i],
            b["spec"]["height"],
            self._max_bar(b),
        )
        return x0, max(x1, x0 + 1), cy, h, bool(b["kind"][i] == KIND_MILESTONE)

    def _summary(
        self,
        b: dict[str, Any],
        i: int,
        ends: tuple[float, float, float, float],
        rgb: str,
        a: float,
        pattern: Any,
        outlines: list[str],
    ) -> None:
        """A summary bar (``summary=``): a bracket over the bars under it, the part past its
        progress lighter, cut to the plot."""
        f, px, py, pw, ph = self.f, *self.f.plot
        a0, a1, cy, h = ends
        shape = summary_points(a0, a1, cy, h)
        for axis, at, less in (
            (0, px, False),
            (0, px + pw, True),
            (1, py, False),
            (1, py + ph, True),
        ):
            shape = clip_points(shape, axis, at, less)
        if len(shape) < 3:
            return
        opacity = a if a < 1 else None
        self.svg.path(_path(shape, close=True), fill=rgb, fill_opacity=opacity)
        p = b["progress"][i] if b["progress"] is not None else -1
        if p >= 0:
            x0, x1 = f.px(b["lo"][i]), f.px(b["hi"][i])
            rest = clip_points(shape, 0, x0 + p * (x1 - x0), False)
            if len(rest) >= 3:
                c = b["color"][i]
                bg = _rgb(self.theme.bg)
                light = tuple(
                    ax.js_round(v * 0.45 + bg[k] * 0.55) for k, v in enumerate(c[:3].tolist())
                )
                self.svg.path(_path(rest, close=True), fill=_hex(*light), fill_opacity=opacity)
        top = cy - h / 2
        pattern(i, (max(a0, px), max(top, py), min(a1, px + pw), top + 0.4 * h), a)
        if b["selected"][i]:
            ring = summary_points(a0 - 1.5, a1 + 1.5, cy, h + 3)
            outlines.append(
                _path(
                    clip_points(clip_points(ring, 0, px - 2, False), 0, px + pw + 2, True),
                    close=True,
                )
            )

    def _draw_bars(self, b: dict[str, Any], l0: int, l1: int) -> None:
        """Bars in view (``drawBars``): rectangles, milestones as diamonds, the part past the
        progress lighter, open bars fading out, selected ones outlined."""
        f, t, s = self.f, self.theme, self.svg
        px, py, pw, ph = f.plot
        vis = self._bar_cull(b, l0, l1)
        b["vis"] = vis
        self.in_view += len(vis)
        bg = _rgb(t.bg)
        fades = b["spec"].get("fade_open") is not False
        outlines: list[str] = []
        # each bar's pattern's lines and dots, by opacity (one path each)
        patterned: dict[float, tuple[list[float], list[float]]] = {}

        def pattern(i: int, box: tuple[float, float, float, float], a: float) -> None:
            kind = int(b["pattern"][i]) if b["pattern"] is not None else 0
            if kind:
                lines, dots = pattern_marks(kind, *box)
                held = patterned.setdefault(round(PATTERN_INK * a, 3), ([], []))
                held[0].extend(lines)
                held[1].extend(dots)

        for i in vis.tolist():
            x0, x1, cy, h, milestone = self._box(b, i)
            c = b["color"][i]
            selected = bool(b["selected"][i])
            a = c[3] / 255 * (0.22 if f.fade and not selected else 1)
            rgb = _hex(*c[:3].tolist())
            if milestone:
                r = h * 0.62
                if x0 + r < px or x0 - r > px + pw or cy + r < py or cy - r > py + ph:
                    continue
                d = _path([(x0, cy - r), (x0 + r, cy), (x0, cy + r), (x0 - r, cy)], close=True)
                s.path(d, fill=rgb, fill_opacity=a if a < 1 else None)
                # (in the square inside the diamond: pictures use no clip paths)
                pattern(i, (x0 - r / 2, cy - r / 2, x0 + r / 2, cy + r / 2), a)
                if selected:
                    outlines.append(d)
                continue
            # the browser's ends (a little past the plot), then cut to it
            a0 = max(x0, px - 8)
            w = max(1, min(max(x1 - (1 if x1 - x0 > 3 else 0), x0 + 1), px + pw + 8) - a0)
            if b["kind"][i] == KIND_SUMMARY:
                self._summary(b, i, (a0, a0 + w, cy, h), rgb, a, pattern, outlines)
                continue
            c0, c1 = max(a0, px), min(a0 + w, px + pw)
            y0, y1 = max(cy - h / 2, py), min(cy + h / 2, py + ph)
            if c1 <= c0 or y1 <= y0:
                continue
            fill = rgb
            opacity = a
            if b["kind"][i] == KIND_OPEN and fades:
                stops = [(0, rgb, a), (max(0, 1 - 48 / w), rgb, a), (1, rgb, a * 0.12)]
                fill, opacity = s.gradient(a0, a0 + w, stops), 1
            # rounded as the browser rounds them (at most half the bar's height or width)
            r = min(self.theme.radius, w / 2, h / 2)
            r = r if r >= 0.5 else 0
            s.rect(c0, y0, c1 - c0, y1 - y0, fill, opacity, rx=_f(r) if r else None)
            p = b["progress"][i] if b["progress"] is not None else -1
            if p >= 0:
                cut = max(c0, min(c1, x0 + p * (x1 - x0)))
                light = tuple(
                    ax.js_round(v * 0.45 + bg[k] * 0.55) for k, v in enumerate(c[:3].tolist())
                )
                if c1 > cut and cut - c0 < 0.5:  # nothing done: the whole bar, lighter
                    s.rect(c0, y0, c1 - c0, y1 - y0, _hex(*light), a, rx=_f(r) if r else None)
                elif c1 > cut:
                    s.path(
                        _end_rounded(cut, y0, c1, y1, r),
                        fill=_hex(*light),
                        **{"fill-opacity": a if a < 1 else None},
                    )
            # (inside the rounded corners)
            inset = 0.3 * r
            pattern(i, (c0 + inset, y0 + inset, c1 - inset, y1 - inset), a)
            if selected:
                o0, o1 = max(a0 - 1.5, px - 2), min(a0 + w + 1.5, px + pw + 2)
                outlines.append(
                    f"M{_f(o0)} {_f(cy - h / 2 - 1.5)}H{_f(o1)}V{_f(cy + h / 2 + 1.5)}H{_f(o0)}Z"
                )
        for opacity, (lines, dots) in patterned.items():
            stroke, dotted = _pattern_path(lines, dots)
            s.path(
                stroke, fill="none", stroke=t.bg, stroke_width=PATTERN_WIDTH, stroke_opacity=opacity
            )
            s.path(dotted, fill=t.bg, fill_opacity=opacity)
        if outlines:
            s.path("".join(outlines), fill="none", stroke=t.select, stroke_width=1.8)

    def _bar_front(self, b: dict[str, Any], l0: int, l1: int, labels: bool) -> None:
        self._plan(b, l0, l1)
        self._links(b, l0, l1)
        self._critical(b, l0, l1)
        if labels:
            self._bar_labels(b)

    def _plan(self, b: dict[str, Any], l0: int, l1: int) -> None:
        """Each bar's baseline as a thin bar under it, and its deadline as a tick, red when
        the bar ends after it (``drawPlan``; not on the Order scale)."""
        baseline, deadline = b["baseline"], b["deadline"]
        if (baseline is None and deadline is None) or self.f.order:
            return
        f, t = self.f, self.theme
        px, _, pw, _ = f.plot
        right = f.left + pw / f.scale
        bars, diamonds, ticks, late = [], [], [], []
        for i in range(b["count"]):
            if b["kind"][i] == KIND_MERGED or (b["hidden"] is not None and b["hidden"][i]):
                continue
            row = int(f.slot[b["lane"][i]])
            if row < l0 or row > l1:
                continue
            a, z = (baseline[2 * i], baseline[2 * i + 1]) if baseline is not None else (np.nan,) * 2
            due = deadline[i] if deadline is not None else np.nan
            lo = np.nanmin([a, due]) if not (np.isnan(a) and np.isnan(due)) else np.nan
            hi = np.nanmax([z, due]) if not (np.isnan(z) and np.isnan(due)) else np.nan
            if np.isnan(lo) or hi < f.left or lo > right:
                continue
            _, _, cy, h, _ = self._box(b, i)
            top, height = plan_bar(cy, h)
            if not (np.isnan(a) or np.isnan(z)):
                x0 = max(f.px(a), px - 4)
                if z > a:
                    x1 = min(max(f.px(z), f.px(a) + 1), px + pw + 4)
                    bars.append(f"M{_f(x0)} {_f(top)}H{_f(x1)}V{_f(top + height)}H{_f(x0)}Z")
                else:
                    r, mid = height + 1, top + height / 2
                    diamonds.append(
                        f"M{_f(x0)} {_f(top - 1)}L{_f(x0 + r)} {_f(mid)}"
                        f"L{_f(x0)} {_f(top + height + 1)}L{_f(x0 - r)} {_f(mid)}Z"
                    )
            if not np.isnan(due):
                x = round(f.px(due)) + 0.5
                tick = f"M{_f(x)} {_f(cy - h / 2 - 3)}V{_f(top + height + 1)}"
                (late if b["end"][i] > due else ticks).append(tick)
        self.svg.path("".join(bars + diamonds), fill=t.muted)
        self.svg.path("".join(ticks), fill="none", stroke=t.muted, stroke_width=2)
        self.svg.path("".join(late), fill="none", stroke=t.over, stroke_width=2)

    def _links(self, b: dict[str, Any], l0: int, l1: int) -> None:
        """Arrows of dependencies (``drawLinks``)."""
        pairs = b["links"]
        if pairs is None:
            return
        f, t = self.f, self.theme
        px, _, pw, _ = f.plot
        lo, hi = b["lo"], b["hi"]
        right = f.left + pw / f.scale
        lines, heads = [], []
        for k in range(len(pairs) // 2):
            i, j = int(pairs[2 * k]), int(pairs[2 * k + 1])
            if b["hidden"] is not None and (b["hidden"][i] or b["hidden"][j]):
                continue
            ra, rb = int(f.slot[b["lane"][i]]), int(f.slot[b["lane"][j]])
            if ra < 0 or rb < 0 or (ra < l0 and rb < l0) or (ra > l1 and rb > l1):
                continue
            if (hi[i] < f.left and lo[j] < f.left) or (hi[i] > right and lo[j] > right):
                continue
            pa, pb = self._box(b, i), self._box(b, j)
            axx = pa[0] + pa[3] * 0.62 if pa[4] else pa[1]
            bx = pb[0] - pb[3] * 0.62 if pb[4] else pb[0]
            ay, by = pa[2], pb[2]
            if bx - axx >= 14:
                pts = [(axx, ay), (axx + 6, ay), (axx + 6, by), (bx - 1, by)]
            else:
                if by > ay:
                    my = max(ay + pa[3] / 2 + 3, by - pb[3] / 2 - 3)
                else:
                    my = min(ay - pa[3] / 2 - 3, by + pb[3] / 2 + 3)
                pts = [
                    (axx, ay),
                    (axx + 6, ay),
                    (axx + 6, my),
                    (bx - 8, my),
                    (bx - 8, by),
                    (bx - 1, by),
                ]
            if all(x < px or x > px + pw for x, _ in pts):
                continue
            lines.append("M" + "L".join(f"{_f(x)} {_f(y)}" for x, y in pts))
            if px <= bx <= px + pw:
                heads.append(
                    f"M{_f(bx)} {_f(by)}L{_f(bx - 6)} {_f(by - 3.5)}L{_f(bx - 6)} {_f(by + 3.5)}Z"
                )
        self.svg.path("".join(lines), fill="none", stroke=t.muted, stroke_width=1.2)
        self.svg.path("".join(heads), fill=t.muted)

    def _critical(self, b: dict[str, Any], l0: int, l1: int) -> None:
        """The critical path: a line through each part of a bar on it (``drawCritical``)."""
        seg = b["critical"]
        if seg is None:
            return
        f = self.f
        px, _, pw, _ = f.plot
        right = f.left + pw / f.scale
        parts = []
        for k in range(0, len(seg) - 2, 3):
            i = int(seg[k])
            row = int(f.slot[b["lane"][i]])
            if row < l0 or row > l1 or (b["hidden"] is not None and b["hidden"][i]):
                continue
            code_a, code_b = int(seg[k + 1]), int(seg[k + 2])
            ta = (b["lo"] if code_a & 1 == 0 else b["hi"])[code_a >> 1]
            tb = (b["lo"] if code_b & 1 == 0 else b["hi"])[code_b >> 1]
            if tb < f.left or ta > right:
                continue
            cy = self._box(b, i)[2]
            x0 = f.px(ta)
            x1 = max(x0 + 1, f.px(tb))
            parts.append(
                f"M{_f(max(x0, px - 2) + 1)} {_f(cy)}L{_f(min(x1, px + pw + 2) - 1)} {_f(cy)}"
            )
        self.svg.path(
            "".join(parts),
            fill="none",
            stroke=self.theme.text,
            stroke_width=2,
            stroke_linecap="round",
        )

    def _bar_labels(self, b: dict[str, Any]) -> None:
        """Each bar's text where label= puts it, milestones' beside them, durations right of
        the bars (``BarLayer.drawLabels``)."""
        f, t = self.f, self.theme
        px, py, pw, ph = f.plot
        size = f.font(-1)
        text = b["text"]
        vis = b.get("vis", np.zeros(0, dtype=np.int64)).tolist()
        at = b["spec"].get("text_at") or "inside"

        def width(s: str) -> float:
            return text_width(s, size)

        def cut(s: str, room: float) -> str:
            return _fit(s, room, size)

        placed: dict[int, PlacedText] = {}
        if text:
            around = None if at == "inside" else self._text_bars(b, vis)
            for i in vis:
                label = text[i]
                if not label:
                    continue
                x0, x1, cy, h, milestone = self._box(b, i)
                if not py <= cy <= py + ph:
                    continue
                if milestone:
                    if not px <= x0 <= px + pw:
                        continue
                    beside = beside_milestone(
                        label, x0, h * 0.62 + 4, px, px + pw, size, at == "left"
                    )
                    if beside:
                        placed[i] = PlacedText(beside[0], beside[1], cy, False)
                    continue
                tb = around[i] if around is not None else TextBar(x0, x1, cy, h)
                # a summary's bracket is too thin for text: beside it
                summary = b["kind"][i] == KIND_SUMMARY and at in ("inside", "auto")
                got = place_bar_text(
                    label, "right" if summary else at, tb, px, px + pw, size, width, cut
                )
                if got:
                    placed[i] = got
        if b["spec"].get("durations"):
            for i in vis:
                if b["kind"][i] in (KIND_OPEN, KIND_MERGED):
                    continue
                x0, x1, cy, h, milestone = self._box(b, i)
                if not py <= cy <= py + ph or (text and text[i] and milestone):
                    continue
                label = self.time_axis.format_span(
                    self.time_axis.elapsed(b["start"][i], b["end"][i])
                )
                w = text_width(label, size)
                p = placed.get(i)
                if p and not p.inside and p.y == cy and p.x > x1:
                    # after the text right of the bar, when that leaves room
                    x = p.x + width(p.text) + 6
                    if x + w <= px + pw:
                        self.svg.text(label, x, cy, size, t.muted, middle=True)
                    continue
                reach = h * 0.62 if milestone else 0
                x = (x0 if milestone else x1) + reach + 5
                if x + w > px + pw:
                    x = x0 - reach - 5 - w
                if x < px or x + w > px + pw:
                    right = min(x1, px + pw) - 5
                    if (
                        milestone
                        or b["kind"][i] == KIND_SUMMARY
                        or (text and text[i])
                        or h < 9
                        or right - w < max(x0, px) + 5
                    ):
                        continue
                    ink = self._ink_on(b, i, x0, x1, right - w, right)
                    self.svg.text(label, right - w, cy, size, ink, middle=True)
                    continue
                self.svg.text(label, x, cy, size, t.muted, middle=True)
        for i, p in placed.items():
            if p.inside:
                x0, x1, *_ = self._box(b, i)
                ink = self._ink_on(b, i, x0, x1, p.x, p.x + width(p.text))
                self.svg.text(p.text, p.x, p.y, size, ink, middle=True)
            else:  # beside or above the bar: the plot's text color, with a halo
                self.svg.text(p.text, p.x, p.y, size, t.text, middle=True, halo=t.bg)

    def _text_bars(self, b: dict[str, Any], vis: list[int]) -> dict[int, TextBar]:
        """The bars in view as place_bar_text reads them (``BarLayer.textBars``)."""
        f = self.f
        out: dict[int, TextBar] = {}
        rows: dict[tuple[int, float], list[int]] = {}
        for i in vis:
            r = int(f.slot[b["lane"][i]])
            x0, x1, cy, h, _ = self._box(b, i)
            pitch = float(f.row_h(r)) * b["spec"]["height"] / max(1, b["rows"][i])
            first = b["row"][i] < 0.5
            above = cy - h / 2 - (f.lane_top + float(f.row_top(r))) if first else pitch - h
            out[i] = TextBar(x0, x1, cy, h, above)
            rows.setdefault((r, float(b["row"][i])), []).append(i)
        for members in rows.values():
            members.sort(key=lambda i: out[i].x0)
            neighbors([out[i] for i in members])
        return out

    def _ink_on(
        self, b: dict[str, Any], i: int, x0: float, x1: float, start: float, end: float
    ) -> str:
        """Text color on bar i (from ``x0`` to ``x1``) for text from ``start`` to ``end``:
        by the colors under it, the bar's and past its progress the lighter tint
        (``BarLayer.inkOn``)."""
        c = b["color"][i]
        if c[3] < 150:
            return self.theme.text
        rgb = c[:3].tolist()
        p = b["progress"][i] if b["progress"] is not None else -1
        cut = x0 + p * (x1 - x0) if p >= 0 else math.inf
        under = []
        if start < cut:
            under.append(rgb)
        if end > cut:
            bg = _rgb(self.theme.bg)
            under.append([ax.js_round(v * 0.45 + bg[k] * 0.55) for k, v in enumerate(rgb)])
        return ink_for(under)

    # -- values

    def _values(self, spec: dict[str, Any], l0: int, l1: int) -> None:
        """A values layer's lines in their lanes' bands (``ValueLayer.draw``)."""
        f = self.f
        got = self._value_samples(spec)
        if got is None:
            return
        d = self.data
        time = d.arr(got["time"]).astype(np.float64)
        value = d.arr(got["value"]).astype(np.float64)
        runs = got["runs"]
        run_starts = d.arr(runs["starts"]).astype(np.int64)
        run_lane = d.arr(runs["lane"]).astype(np.int64)
        run_color = self._stepped(
            d.arr(runs["color"]).reshape(-1, 4).astype(np.int64), spec["color"].get("steps")
        )
        ylim = d.arr(got["ylim"]).astype(np.float64)
        self.values_ylim[spec["name"]] = ylim
        color = spec["color"]
        theme_color = not color.get("legend") and (
            not color.get("solid") or color["solid"] == "theme"
        )
        xs = self.seq.position(time) if f.order and self.seq is not None else time
        px, _, pw, _ = f.plot
        right = f.left + pw / f.scale
        kind = spec["kind"]
        run_hidden = self._hidden(spec["name"], runs.get("code"))
        for k in range(len(run_starts) - 1):
            lane = int(run_lane[k])
            row = int(f.slot[lane])
            if row < l0 or row > l1 or row < 0 or (run_hidden is not None and run_hidden[k]):
                continue
            a, b = int(run_starts[k]), int(run_starts[k + 1])
            i0 = max(a, a + int(np.searchsorted(xs[a:b], f.left, "left")) - 1)
            i1 = min(b, i0 + int(np.searchsorted(xs[i0:b], right, "right")) + 1)
            if i1 <= i0:
                continue
            lo, hi = float(ylim[2 * lane]), float(ylim[2 * lane + 1])
            y_of = self._y_of(lo, hi, row)
            lines = self._points(xs, value, i0, i1, y_of, kind == "step")
            if not lines:
                continue
            if theme_color:
                rgb, alpha = self.theme.accent, 1.0
            elif color.get("solid") and not color.get("legend"):
                rgb, alpha = color["solid"], color.get("alpha", 255) / 255
            else:
                c = run_color[k]
                rgb, alpha = _hex(*c[:3].tolist()), (c[3] or 255) / 255
            clipped = [p for line in lines for p in _clip_polyline(line, px, px + pw)]
            if kind == "area":
                base = y_of(0 if lo <= 0 <= hi else lo)
                area = "".join(
                    f"M{_f(line[0][0])} {_f(base)}" + "".join(f"L{_f(x)} {_f(y)}" for x, y in line)
                    + f"L{_f(line[-1][0])} {_f(base)}Z"
                    for line in clipped
                )  # fmt: skip
                self.svg.path(area, fill=rgb, fill_opacity=0.22 * alpha)
            d_line = "".join(
                f"M{_f(line[0][0])} {_f(line[0][1])}"
                + "".join(f"L{_f(x)} {_f(y)}" for x, y in line[1:])
                for line in clipped
            )
            self.svg.path(
                d_line, fill="none", stroke=rgb, stroke_width=float(spec["width"]),
                stroke_opacity=alpha if alpha < 1 else None, stroke_linejoin="round",
            )  # fmt: skip
        self.values_drawn.append((run_lane, ylim))

    def _value_samples(self, spec: dict[str, Any]) -> dict[str, Any] | None:
        """The samples the browser draws of a values layer: all, or of one sent as levels
        those of the level the zoom needs (a window's when finer than those sent)."""
        levels = spec.get("levels")
        if not levels:
            return spec
        f = self.f
        ta, tb = f.left, f.right
        if f.order and self.seq is not None:
            n = self.seq.count
            ta = self.seq.time(max(0, min(n - 1, math.floor(f.left))))
            tb = self.seq.time(max(0, min(n - 1, math.ceil(f.right))))
        px_per = (f.right - f.left) * f.scale / (tb - ta) if tb > ta else f.scale
        want = values_level(levels["top"], px_per)
        sent = levels["levels"]
        if not sent:
            return None
        if want > sent[-1]["k"] and levels["windows"]:
            answer, buffers = self.scene.window(spec["name"], "time", ta, tb, want)
            if answer["range"][0] <= ta and answer["range"][1] >= tb:
                self.data.add(buffers)
                return answer["spec"]
        at = len(sent) - 1
        for i in range(len(sent) - 1, -1, -1):
            if sent[i]["k"] >= want:
                at = i
        return sent[at]

    def _y_of(self, lo: float, hi: float, row: int) -> Any:
        f = self.f
        row_h = f.row_h(row)
        pad = max(2, row_h * 0.14)
        top = f.lane_top + f.row_top(row) + pad
        h = max(1, row_h - 2 * pad)
        if not hi > lo:
            return lambda _v: top + h / 2
        return lambda v: top + h - (v - lo) / (hi - lo) * h

    def _points(
        self, xs: np.ndarray, val: np.ndarray, i0: int, i1: int, y_of: Any, step: bool
    ) -> list[list[tuple[float, float]]]:
        """Polylines of samples i0..i1 (a missing value starts a new one); where samples are
        denser than pixels, each pixel column's first, lowest, highest and last (``points``)."""
        f = self.f
        px_of = f.px(xs[i0:i1])
        ys = y_of(val[i0:i1])
        finite = np.isfinite(val[i0:i1])
        lines: list[list[tuple[float, float]]] = []
        line: list[tuple[float, float]] = []
        if i1 - i0 <= f.plot[2] * 2:
            last_y = math.nan
            for x, y, ok in zip(
                px_of.tolist(),
                np.broadcast_to(ys, px_of.shape).tolist(),
                finite.tolist(),
                strict=True,
            ):
                if not ok:
                    if line:
                        lines.append(line)
                    line, last_y = [], math.nan
                    continue
                if step and line:
                    line.append((x, last_y))
                line.append((x, y))
                last_y = y
            if line:
                lines.append(line)
            return lines
        col = math.nan
        first = lo = hi = last = 0.0

        def flush() -> None:
            if math.isnan(col):
                return
            line.append((col, first))
            if lo != first:
                line.append((col, lo))
            if hi != lo:
                line.append((col, hi))
            if last != hi:
                line.append((col, last))

        cols = np.floor(px_of + 0.5)
        for c, y, ok in zip(
            cols.tolist(), np.broadcast_to(ys, px_of.shape).tolist(), finite.tolist(), strict=True
        ):
            if not ok:
                flush()
                col = math.nan
                if line:
                    lines.append(line)
                line = []
                continue
            if c != col:
                flush()
                col = c
                first = lo = hi = last = y
            else:
                lo, hi, last = min(lo, y), max(hi, y), y
        flush()
        if line:
            lines.append(line)
        return lines

    def _value_scales(self, l0: int, l1: int) -> None:
        """Each values lane's high and low, small at the left of its band."""
        f = self.f
        px = f.plot[0]
        size = f.font(-3)
        for run_lane, ylim in self.values_drawn:
            seen: set[int] = set()
            for lane in run_lane.tolist():
                row = int(f.slot[lane])
                if row < l0 or row > l1 or row < 0 or lane in seen or f.row_h(row) < f.fs * 3:
                    continue
                seen.add(lane)
                lo, hi = float(ylim[2 * lane]), float(ylim[2 * lane + 1])
                if not hi >= lo:
                    continue
                y_of = self._y_of(lo, hi, row)
                self.svg.text(
                    ax.fmt_number(hi, 3), px + 3, y_of(hi), size, self.theme.muted, middle=True
                )
                if hi > lo:
                    self.svg.text(
                        ax.fmt_number(lo, 3), px + 3, y_of(lo), size, self.theme.muted, middle=True
                    )

    # -- annotations and connections

    def _place(self, t: float) -> float | None:
        """A time (ticks) on the scale drawn: itself, or its place in the order."""
        if not self.f.order:
            return t
        if self.seq is None or not self.seq.count:
            return None
        return self.seq.lower(t) - 0.5

    def _note_label(
        self,
        text: str,
        x: float,
        y: float,
        color: str,
        within: tuple[float, float, float, float] | None = None,
    ) -> None:
        f, t = self.f, self.theme
        px, py, pw, ph = within or f.plot
        size = f.font(-1)
        w = text_width(text, size) + 8
        lx = max(px + 1, min(x, px + pw - w - 1))
        if y + f.fs + 4 > py + ph or lx + w > px + pw + 1:
            return
        self.svg.rect(lx, y, w, f.fs + 4, t.bg, 0.9)
        self.svg.text(text, lx + 4, y + f.fs, size, color)

    def _row_of(self, lane: int | None) -> int | None:
        """The row a lane shows in: its own, or that of the lane it is folded into."""
        f = self.f
        if lane is None or not 0 <= lane < len(f.slot):
            return None
        if f.slot[lane] >= 0:
            return int(f.slot[lane])
        size = (self.tree or {}).get("size") or []
        for k in range(min(lane, len(size)) - 1, -1, -1):
            if f.slot[k] >= 0 and k + size[k] > lane:
                return int(f.slot[k])
        return None

    def _end_x(self, e: dict[str, Any]) -> float | None:
        """Where a note's end is on the scale drawn (None: not on the Order scale)."""
        if not self.f.order:
            return e["x"]
        return e.get("r")

    def _notes(self) -> None:
        """Annotations (bands, or a line at one time), connections (arrows) and measures
        (dimension lines), as ``notes.ts`` draws them, cut to the plot; lines across all
        lanes last, over the rest."""
        notes = self.plot._notes or {}
        f, t = self.f, self.theme
        px, py, pw, ph = f.plot
        plot = f.plot
        lines = []
        for n in notes.get("bands") or []:
            if n["point"] and n["lane"] is None:
                lines.append(n)
                continue
            a, b = self._band_place(n, "x0", "r0"), self._band_place(n, "x1", "r1")
            if a is None or b is None:
                continue
            y0, y1 = py, py + ph
            if n["lane"] is not None:
                row = self._row_of(n["lane"])
                if row is None:
                    continue
                y0 = f.lane_top + f.row_top(row) + 1
                y1 = y0 + f.row_h(row) - 2
            xa = f.px(a)
            xb = xa if n["point"] else max(f.px(b), xa + 1)
            if xb < px - 200 or xa > px + pw or y1 < py or y0 > py + ph:
                continue
            color = n.get("color") or t.accent
            if n["point"]:
                x = round(xa) + 0.5
                seg = _clip_segment(x, y0, x, y1, plot)
                if seg:
                    self.svg.line(*seg, color, 1.5, stroke_dasharray="2 3")
            else:
                self._clipped_rect(xa, y0, xb - xa, y1 - y0, color, 0.1)
                x0, x1, top, bottom = xa + 0.5, xb - 0.5, y0 + 0.5, y1 - 0.5
                for seg in (
                    _clip_segment(x0, top, x1, top, plot),
                    _clip_segment(x0, bottom, x1, bottom, plot),
                    _clip_segment(x0, top, x0, bottom, plot),
                    _clip_segment(x1, top, x1, bottom, plot),
                ):
                    if seg:
                        self.svg.line(*seg, color, 1, stroke_opacity=0.7)
            if n.get("text"):
                self._note_label(n["text"], xa + 3, max(py, y0) + 2, color)
        for n in notes.get("arrows") or []:
            self._arrow(n)
        self._measures(notes.get("measures") or [])
        size = f.font(-1)
        for n in lines:  # as markers were drawn: dashed, the label on the background
            at = self._band_place(n, "x0", "r0")
            if at is None:
                continue
            x = round(f.px(at)) + 0.5
            if x < px - 1 or x > px + pw + 1:
                continue
            color = n.get("color") or t.over  # red, as a deadline or now is drawn
            self.svg.line(x, py, x, py + ph, color, 1.5, stroke_dasharray="5 3")
            if n.get("text"):
                w = text_width(n["text"], size) + 8
                lx = min(x + 3, px + pw - w)
                self.svg.rect(lx, py + 3, w, f.fs + 4, t.bg)
                self.svg.text(n["text"], lx + 4, py + 3 + f.fs, size, color)

    def _now_line(self) -> None:
        """now=: a solid red line at the time the picture is drawn, labeled "now", over the
        notes (``drawNow``)."""
        now = self._now_tick()
        if now is None:
            return
        at = self._place(now)
        if at is None:
            return
        f, t = self.f, self.theme
        px, py, pw, ph = f.plot
        x = round(f.px(at)) + 0.5
        if x < px - 1 or x > px + pw + 1:
            return
        self.svg.line(x, py, x, py + ph, t.over, 1.5)
        size = f.font(-1)
        w = text_width("now", size) + 8
        lx = min(x + 3, px + pw - w)
        self.svg.rect(lx, py + 3, w, f.fs + 4, t.bg)
        self.svg.text("now", lx + 4, py + 3 + f.fs, size, t.over)

    def _band_place(self, n: dict[str, Any], x: str, r: str) -> float | None:
        if not self.f.order:
            return n[x]
        if n.get(r) is not None:
            return n[r]
        return self._place(n[x])

    def _arrow(self, n: dict[str, Any]) -> None:
        """An arrow from one edge to another: it leaves a start leftwards and an end
        rightwards, and comes into a start from the left and into an end from the right."""
        f, t = self.f, self.theme
        px, py, pw, ph = f.plot
        plot = f.plot
        ends = []
        for key in ("a", "b"):
            e = n[key]
            row = self._row_of(e["lane"])
            x = self._end_x(e)
            if row is None or x is None:
                return
            ends.append((f.px(x), f.lane_top + f.row_mid(row)))
        (xa, ya), (xb, yb) = ends
        if max(xa, xb) < px or min(xa, xb) > px + pw:
            return
        out = 1 if n["a"].get("side", "end") == "end" else -1
        into = 1 if n["b"].get("side", "start") == "start" else -1
        color = n.get("color") or t.accent
        bend = max(24, min(160, abs(xb - xa) / 2))
        ex = xb - into * 3
        # the curve as a polyline, cut to the plot (no clip paths: slides keep shapes)
        pts = []
        for k in range(25):
            u = k / 24
            v = 1 - u
            x = (
                v**3 * xa
                + 3 * v * v * u * (xa + out * bend)
                + 3 * v * u * u * (ex - into * bend)
                + u**3 * ex
            )
            y = v**3 * ya + 3 * v * v * u * ya + 3 * v * u * u * yb + u**3 * yb
            pts.append((x, y))
        run: list[tuple[float, float]] = []
        for (x0, y0), (x1, y1) in itertools.pairwise(pts):
            seg = _clip_segment(x0, y0, x1, y1, plot)
            if seg and (not run or run[-1] == (seg[0], seg[1])):
                run = run or [(seg[0], seg[1])]
                run.append((seg[2], seg[3]))
                continue
            if len(run) > 1:
                self.svg.path(_path(run), fill="none", stroke=color, stroke_width=1.5)
            run = [(seg[0], seg[1]), (seg[2], seg[3])] if seg else []
        if len(run) > 1:
            self.svg.path(_path(run), fill="none", stroke=color, stroke_width=1.5)
        if px <= xb <= px + pw and py + 4 <= yb <= py + ph - 4:
            head = [(xb, yb), (xb - into * 8, yb - 4), (xb - into * 8, yb + 4)]
            self.svg.path(_path(head, close=True), fill=color)
        if n.get("text"):
            w = text_width(n["text"], f.font(-1)) + 8
            self._note_label(n["text"], (xa + xb) / 2 - w / 2, (ya + yb) / 2 - f.fs / 2 - 2, color)

    def _measure_text(self, n: dict[str, Any]) -> str:
        """A measure's label (``measureText``): its text with its fields filled in; without
        text the time, on the Order scale the events between, and between samples the
        change in value."""
        values = {
            "span": n["span"],
            "a": n["a"]["x"],
            "b": n["b"]["x"],
            "events": n.get("events"),
            "change": n.get("change"),
        }
        return measuring.fill(self.time_axis, n.get("text"), values, self.f.order)

    def _measures(self, measures: list[dict[str, Any]]) -> None:
        """Measures as dimension lines (``drawMeasures``): from each end's mark an extension
        line to the line's height, the line with an arrowhead at each end, the label at its
        middle (beyond its right end when it does not fit). The line is in the measure's
        lane, else the upper of its ends' lanes, else at the top of the plot; measures that
        overlap in a lane stack."""
        f, t = self.f, self.theme
        px, py, pw, ph = f.plot
        timed = [n for n in measures if (n.get("kind") or "time") == "time"]
        laid, _, _ = self._layout_measures(timed)
        if f.head_h:
            self.svg.rect(px, py - f.head_h, pw, f.head_h, t.band)
        if f.foot_h:
            self.svg.rect(px, py + ph, pw, f.foot_h, t.band)
        for d in laid:
            self._dimension(d)
        for n in measures:  # a change between samples, at their values
            if (n.get("kind") or "time") != "time":
                shape = self._value_shape(n)
                if shape is not None:
                    self._value_measure(shape)

    def _value_shape(self, n: dict[str, Any]) -> dict[str, Any] | None:
        """A measure of the change between two samples (``valueShape``): its ends' points on
        the later sample's lane's scale, its vertical line's x, its horizontal line's height
        ("both"), and its labels. None: not drawn (an end or its value not shown)."""
        f = self.f
        kind = n.get("kind")
        a, b = n["a"], n["b"]
        ua, ub = self._end_x(a), self._end_x(b)
        if ua is None or ub is None or a.get("value") is None or b.get("value") is None:
            return None
        late = b if ub >= ua else a
        if late.get("lane") is None:
            return None
        ya = self._value_y(a["layer"], late["lane"], a["value"])
        yb = self._value_y(b["layer"], late["lane"], b["value"])
        if ya is None or yb is None or not (math.isfinite(ya) and math.isfinite(yb)):
            return None
        xa, xb = f.px(ua), f.px(ub)
        xl, xe = max(xa, xb), min(xa, xb)
        size = f.font(-1)
        h = f.fs + 4
        px, _, pw, _ = f.plot
        right = px + pw
        change = f"Δ {measuring.change_text(n.get('change') or 0.0)}"
        cw = text_width(change, size) + 8
        if n.get("text") is None:
            text = change if kind == "value" else self._measure_text({**n, "text": "{time}"})
        else:
            text = self._measure_text(n)
        tw = text_width(text, size) + 8
        yh = ya if ub >= ua else yb

        def beside(x: float, w: float) -> float:
            return x + 6 if x + 6 + w <= right else x - 6 - w

        mode = n.get("label") or "auto"
        xv, cx, cy = xl, 0.0, 0.0
        if kind == "value":
            xv = xl + 10 + (n.get("level") or 0) * VALUE_STEP
            lx: float | None = beside(xv, tw)
            ly = (ya + yb) / 2 - h / 2
        else:
            lx = max(px + 1, min((xe + xl) / 2 - tw / 2, right - tw - 1))
            ly = yh + 2 if mode == "below" else yh - h - 1
            cx, cy = beside(xl, cw), (ya + yb) / 2 - h / 2
        if mode == "hover":
            lx = None
        color = self.theme.over if n.get("over") else n.get("color") or self.theme.accent
        return {
            "kind": kind, "xa": xa, "ya": ya, "xb": xb, "yb": yb, "xv": xv, "yh": yh,
            "text": text, "lx": lx, "ly": ly, "change": change, "cx": cx, "cy": cy,
            "color": color, "ends": n.get("ends") or "arrows",
            "extend": n.get("extend") or "mark",
        }  # fmt: skip

    def _value_measure(self, s: dict[str, Any]) -> None:
        """A measure of a change (``drawValueMeasure``): "value", a vertical dimension line
        beside the later sample with an extension line from each sample (across the plot for
        "lanes"); "both", an L from the earlier sample: the time along, the change up. A dot
        on each sample; the labels on the background."""
        f = self.f
        px, py, pw, ph = f.plot
        color = s["color"]
        if s["kind"] == "value" and s["extend"] != "none":
            for x, y in ((s["xa"], s["ya"]), (s["xb"], s["yb"])):
                x0, x1 = (px, px + pw) if s["extend"] == "lanes" else (x, s["xv"] + 4)
                seg = _clip_segment(x0, y, x1, y, f.plot)
                if seg:
                    self.svg.line(*seg, color, 1, stroke_dasharray="3 2")
        if s["kind"] == "both" and s["extend"] == "lanes":
            for y in (s["ya"], s["yb"]):
                seg = _clip_segment(px, y, px + pw, y, f.plot)
                if seg:
                    self.svg.line(*seg, color, 1, stroke_dasharray="3 2")
        late, early = max(s["xa"], s["xb"]), min(s["xa"], s["xb"])
        y_late = s["yb"] if s["xb"] >= s["xa"] else s["ya"]
        if s["kind"] == "value":
            self._dimension_line(s["xv"], s["ya"], s["xv"], s["yb"], s["ends"], color)
        else:
            self._dimension_line(early, s["yh"], late, s["yh"], s["ends"], color)
            self._dimension_line(late, s["yh"], late, y_late, s["ends"], color)
        dots = [
            symbol_path(0, x, y, SAMPLE_DOT)
            for x, y in ((s["xa"], s["ya"]), (s["xb"], s["yb"]))
            if px <= x <= px + pw and py <= y <= py + ph
        ]
        if dots:
            self.svg.path("".join(dots), fill=color)
        if s["lx"] is not None:
            self._note_label(s["text"], s["lx"], s["ly"], color)
            if s["kind"] == "both":
                self._note_label(s["change"], s["cx"], s["cy"], color)

    def _dimension_line(
        self, x0: float, y0: float, x1: float, y1: float, style: str, color: str
    ) -> None:
        """A dimension line across or up (``dimension``): on the background, with its ends."""
        plot = self.f.plot
        length = math.hypot(x1 - x0, y1 - y0)
        ux, uy = ((x1 - x0) / length, (y1 - y0) / length) if length else (1.0, 0.0)
        inside = length >= 2 * ARROW_LEN + 2
        halo = _clip_segment(x0, y0, x1, y1, plot)
        if halo:
            self.svg.line(*halo, self.theme.bg, 7, stroke_opacity=0.85)
            self.svg.line(*halo, color, 1.5)
        for x, y, way in ((x0, y0, -1), (x1, y1, 1)):
            if style == "none" or not (plot[0] <= x <= plot[0] + plot[2]):
                continue
            if style == "ticks":
                self.svg.line(x - TICK, y + TICK, x + TICK, y - TICK, color, 1.5)
            elif style == "dots":
                self.svg.path(symbol_path(0, x, y, END_DOT), fill=color)
            else:
                dx, dy = (way * ux, way * uy) if inside else (-way * ux, -way * uy)
                if not inside:
                    tail = _clip_segment(
                        x, y, x + way * ux * 2 * ARROW_LEN, y + way * uy * 2 * ARROW_LEN, plot
                    )
                    if tail:
                        self.svg.line(*tail, color, 1.5)
                bx, by = x - dx * ARROW_LEN, y - dy * ARROW_LEN
                head = [(x, y), (bx - dy * 3.5, by + dx * 3.5), (bx + dy * 3.5, by - dx * 3.5)]
                self.svg.path(_path(head, close=True), fill=color)

    def _layout_measures(
        self, measures: list[dict[str, Any]]
    ) -> tuple[list[dict[str, Any]], int, int]:
        f = self.f
        _, py, _, ph = f.plot
        return place_measures(
            self._measure_geometry(measures), f.fs, f.plot, f.lane_top, f.lane_h,
            py - f.head_h, py + ph, row_top=f.row_top, row_h=f.row_h,
        )  # fmt: skip

    def _measure_bands(self) -> tuple[int, int]:
        """The heights of the header and footer bands of measures (px), with the frame as it
        is."""
        measures = [
            n
            for n in (self.plot._notes or {}).get("measures") or []
            if (n.get("kind") or "time") == "time"
        ]
        if not measures:
            return 0, 0
        _, head, foot = self._layout_measures(measures)
        return head, foot

    def _measure_geometry(self, measures: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """Each measure's geometry (``measureGeoms``)."""
        f = self.f
        out = []
        size = f.font(-1)
        for n in measures:
            xs = [self._end_x(n[k]) for k in ("a", "b")]
            if xs[0] is None or xs[1] is None:
                continue
            rows = [self._row_of(n[k]["lane"]) for k in ("a", "b")]
            row = self._row_of(n["lane"]) if n.get("lane") is not None else None
            lane = n.get("lane")
            if row is None:
                shown = [r for r in rows if r is not None]
                row = min(shown) if shown else None
                lane = None if row is None else n["a"]["lane"] if row == rows[0] else n["b"]["lane"]
            text = self._measure_text(n)
            at = n.get("at") or "auto"
            value_y = None
            if isinstance(at, dict) and lane is not None:
                value_y = self._value_y(at["layer"], lane, at["value"])
            out.append(
                {
                    "xa": f.px(xs[0]),
                    "xb": f.px(xs[1]),
                    "ua": xs[0],
                    "ub": xs[1],
                    "rows": rows,
                    "ys": [self._sample_y(n[k]) for k in ("a", "b")],
                    "marks": [self._mark_y(n[k]) for k in ("a", "b")],
                    "row": row,
                    "at": "value" if isinstance(at, dict) else at,
                    "value_y": value_y,
                    "level": n.get("level"),
                    "nudge": n.get("nudge") or 0.0,
                    "text": text,
                    "tw": text_width(text, size) + 8,
                    "label": n.get("label") or "auto",
                    "ends": n.get("ends") or "arrows",
                    "extend": n.get("extend") or "mark",
                    "group": n["id"] if n.get("group") is not None else None,
                    "off": n.get("group") or 0,
                    "color": self.theme.over
                    if n.get("over")
                    else n.get("color") or self.theme.accent,
                }
            )
        return out

    def _value_y(self, layer: str, lane: int, value: float) -> float | None:
        """Where a value of a values layer is drawn in a lane (None: not drawn there)."""
        ylim = self.values_ylim.get(layer)
        if ylim is None or 2 * lane + 1 >= len(ylim):
            return None
        row = int(self.f.slot[lane])
        lo, hi = float(ylim[2 * lane]), float(ylim[2 * lane + 1])
        if row < 0 or not (math.isfinite(lo) and math.isfinite(hi)):
            return None
        return self._y_of(lo, hi, row)(value)

    def _sample_y(self, end: dict[str, Any]) -> float | None:
        """Where an end that is a sample is drawn (``sampleY``; None: no sample, not shown)."""
        ylim = self.values_ylim.get(end.get("layer") or "")
        lane, value = end.get("lane"), end.get("value")
        if ylim is None or lane is None or value is None or 2 * lane + 1 >= len(ylim):
            return None
        row = int(self.f.slot[lane])
        if row < 0:
            return None
        return self._y_of(float(ylim[2 * lane]), float(ylim[2 * lane + 1]), row)(value)

    def _mark_y(self, end: dict[str, Any]) -> tuple[float, float] | None:
        """Where an end's mark is drawn: its middle and half its height (``markY``). A bar in
        a lane of bars that overlap has a row of its own; an event moved aside its own height.
        None: not known (a bin, merged bars)."""
        f = self.f
        layer, g = end.get("layer"), end.get("index")
        if layer is None or g is None or g < 0:
            return None
        b = self.drawn_bars.get(layer)
        if b is not None:
            i = _local_index(b["index"], g, b["count"])
            if i is None:
                return None
            _, _, cy, h, _ = self._box(b, i)
            return cy, h / 2
        got = self.drawn_events.get(layer)
        if got is None:
            return None
        data, index, dy = got
        i = _local_index(index, g, data["count"])
        if i is None:
            return None
        row = int(f.slot[data["lane"][i]])
        if row < 0:
            return None
        return f.lane_top + f.row_mid(row) + float(dy[i]), min(6, f.row_h(row) / 4)

    def _dimension(self, d: dict[str, Any]) -> None:
        f = self.f
        px, py, pw, ph = f.plot
        plot = f.area  # the lanes and the bands of measures
        y = d["y"]
        color = d["color"]
        lo, hi = min(d["xa"], d["xb"]), max(d["xa"], d["xb"])
        if hi < px - 1 or lo > px + pw + 1 or y < plot[1] or y > plot[1] + plot[3]:
            return
        marks = d.get("marks") or (None, None)
        ends = (
            (d["xa"], d["rows"][0], d["ys"][0], marks[0]),
            (d["xb"], d["rows"][1], d["ys"][1], marks[1]),
        )
        extend = d.get("extend") or "mark"
        for x, row, ys, mark in ends if extend == "mark" else ():
            if ys is not None:  # a sample: from its dot
                y0, y1 = ys, y + (1 if y > ys else -1) * 4
            elif row is None:  # a time: a short tick through the line
                y0, y1 = y - 5, y + 5
            else:
                # from the mark's edge (its own row among bars that overlap), else the row's
                # middle
                yc, half = mark or (f.lane_top + f.row_mid(row), min(6, f.row_h(row) / 4))
                if abs(y - yc) < half + 2:  # through the mark: no extension line
                    continue
                away = 1 if y > yc else -1
                y0, y1 = yc + away * half, y + away * 4
            seg = _clip_segment(x, y0, x, y1, plot)
            if seg:
                self.svg.line(*seg, color, 1, stroke_dasharray="3 2")
        if extend == "lanes":  # through every lane and band, as cursors
            for x in (d["xa"], d["xb"]):
                seg = _clip_segment(x, plot[1], x, plot[1] + plot[3], plot)
                if seg:
                    self.svg.line(*seg, color, 1, stroke_dasharray="3 2")
        style = d.get("ends") or "arrows"
        inside = hi - lo >= 2 * ARROW_LEN + 2
        reach = (
            (0 if inside else 2 * ARROW_LEN) if style == "arrows" else 0 if style == "none" else 4
        )
        # a band of the background under the line and its heads: it shows over marks
        halo = _clip_segment(lo - reach, y, hi + reach, y, plot)
        if halo:
            self.svg.line(*halo, self.theme.bg, 7, stroke_opacity=0.85)
        seg = _clip_segment(lo, y, hi, y, plot)
        if seg:
            self.svg.line(*seg, color, 1.5)
        for x, way in ((lo, -1), (hi, 1)):
            if not px <= x <= px + pw or style == "none":
                continue
            if style == "ticks":
                self.svg.line(x - TICK, y + TICK, x + TICK, y - TICK, color, 1.5)
                continue
            if style == "dots":
                self.svg.path(symbol_path(0, x, y, END_DOT), fill=color)
                continue
            tip = way if inside else -way  # too short: the heads outside, pointing in
            base = x - tip * ARROW_LEN
            if not inside:
                tail = _clip_segment(x, y, x + way * 2 * ARROW_LEN, y, plot)
                if tail:
                    self.svg.line(*tail, color, 1.5)
                base = x + way * ARROW_LEN
            head = [(x, y), (base, y - 3.5), (base, y + 3.5)]
            self.svg.path(_path(head, close=True), fill=color)
        dots = [
            symbol_path(0, x, ys, SAMPLE_DOT)
            for x, _, ys, _ in ends
            if ys is not None and px <= x <= px + pw and py <= ys <= py + ph
        ]
        if dots:
            self.svg.path("".join(dots), fill=color)
        if d["text"] and d["lx"] is not None:  # a label without room shows on hover only
            self._note_label(d["text"], d["lx"], d["ly"], color, f.area)

    # -- gaps

    def _visible_gaps(self, pinned: str) -> list[tuple[float, str | None]]:
        """The long gaps to show on the Order scale, or skip='s breaks on the Time scale, the
        longest first (``visibleGaps``)."""
        f = self.f
        seq = self.spec.get("sequence") or {}
        if not f.order:
            breaks = (self.spec["time"].get("skip") or {}).get("breaks") or []
            gaps = [(float(at), float(span)) for at, span in breaks]
        elif seq.get("gaps"):
            rows = self.data.arr(seq["gaps"]).astype(np.float64)
            gaps = [(float(rows[i]), float(rows[i + 1])) for i in range(0, len(rows) - 1, 2)]
        else:
            # elapsed time (skip=: the sequence's positions mapped back to time)
            skip = self.time_axis.skip
            times = self.seq.times if self.seq is not None else None
            if times is not None and skip is not None:
                times = np.asarray([skip.time(float(t)) for t in times])
            gaps = find_gaps(times)
        px, _, pw, _ = f.plot
        size = f.font(-1)
        candidates = [(f.px(at), span) for at, span in gaps if f.left <= at <= f.right]
        candidates = [(x, span) for x, span in candidates if px + 4 < x < px + pw - 4]
        candidates.sort(key=lambda c: -c[1])
        labels_from = px + 4 + text_width(pinned, size) + 12 if pinned else px
        shown: list[tuple[float, str | None]] = []
        labeled: list[tuple[float, float]] = []
        for x, span in candidates:
            if any(abs(g[0] - x) < GAP_PX for g in shown):
                continue
            # skip='s breaks are not labeled: their row holds the dates
            text = self.time_axis.format_span(span) if f.order else ""
            half = text_width(text, size) / 2 + 4
            fits = (
                bool(text)
                and x - half >= labels_from
                and x + half <= px + pw
                and not any(x - half < b and x + half > a for a, b in labeled)
            )
            if fits:
                labeled.append((x - half, x + half))
            shown.append((x, text if fits else None))
            if len(shown) >= 60:
                break
        return shown

    def _gap_marks(self, gaps: list[tuple[float, str | None]]) -> None:
        f, t = self.f, self.theme
        bands = f.axis_bands()
        for band in bands:
            y = band[0] + 1 if band[2] else band[0] + band[1] - 1
            d = "".join(
                _path([(x - 4, y + 3), (x - 1, y - 3)]) + _path([(x + 1, y + 3), (x + 4, y - 3)])
                for x, _ in gaps
            )
            self.svg.path(d, fill="none", stroke=t.muted, stroke_width=1.2)
        if not bands:
            return
        top = f.axis_rows(bands[0])["context"]
        for x, label in gaps:
            if label:
                self.svg.text(label, x, top, f.font(-1), t.muted, anchor="middle")

    # -- the legend

    def _legend_rows(self, fs: int) -> list[tuple[str, Any]]:
        """The legend as rows (``buildLegend``): ("layer", name), ("title", text),
        ("item", (icon, label)), ("more", text), ("ramp", (colors, lo, hi)), ("gap", px)."""
        layers = self.spec["layers"]
        out: list[tuple[str, Any]] = []
        for layer in layers:
            blocks: list[list[tuple[str, Any]]] = []
            color = layer["color"].get("legend")
            if color and color["kind"] == "categories":
                block: list[tuple[str, Any]] = [("title", color["title"])] if color["title"] else []
                symbol = None
                if layer["type"] == "events":
                    symbol = (
                        "circle"
                        if layer["symbol"]["values"]
                        else (layer["symbol"]["value"] or "circle")
                    )
                dark = dict(layer["color"].get("steps") or []) if self.theme.dark else {}
                # events shaped by the color's column: each color's symbol (one block)
                sym = (
                    (layer.get("symbol") or {}).get("legend") if layer["type"] == "events" else None
                )
                sym_of = (
                    {it["label"]: it["symbol"] for it in sym["items"]}
                    if sym and sym["title"] == color["title"]
                    else {}
                )
                # bars patterned by the color's column: each color's pattern beside it
                pat = layer.get("pattern") or {}
                by_color = (
                    {it["label"]: PATTERNS.index(it["pattern"]) for it in pat["legend"]["items"]}
                    if layer["type"] == "intervals"
                    and pat.get("legend")
                    and pat["legend"]["title"] == color["title"]
                    else {}
                )
                one = PATTERNS.index(pat["value"]) if pat.get("value") in PATTERNS else 0
                for item in color["items"][:LEGEND_ITEMS]:
                    # a hidden category (plot.hidden): its icon and name muted
                    off = bool(color.get("hideable")) and item["label"] in self.plot.hidden.get(
                        color["title"], ()
                    )
                    c = self.theme.muted if off else dark.get(item["color"], item["color"])
                    icon = (
                        ("symbol", sym_of.get(item["label"], symbol), c, 10)
                        if symbol
                        else ("line", c)
                        if layer["type"] == "values"
                        else ("bar", c, by_color.get(item["label"], one))
                    )
                    count = (
                        ax.fmt_number(item["count"])
                        if self.plot.legend_counts and item.get("count") is not None
                        else None
                    )
                    block.append(("item", (icon, item["label"], off, count)))
                if len(color["items"]) > LEGEND_ITEMS:
                    block.append(("more", f"+{len(color['items']) - LEGEND_ITEMS} more"))
                blocks.append(block)
            elif color and color["kind"] == "continuous":
                block = [("title", color["title"])] if color["title"] else []
                lo, hi = color["clim"]
                # a range shown (plot.shown): the bar's part of it, and its numbers
                part = None
                shown = self.plot.shown.get(color["title"]) if color.get("hideable") else None
                if shown is not None:
                    span = hi - lo or 1.0
                    a = min(1.0, max(0.0, (shown[0] - lo) / span))
                    b = min(1.0, max(0.0, (shown[1] - lo) / span))
                    part = (a, b, ax.fmt_number(shown[0], 3), ax.fmt_number(shown[1], 3))
                block.append(
                    ("ramp", (color["colors"], ax.fmt_number(lo, 3), ax.fmt_number(hi, 3), part))
                )
                blocks.append(block)
            pat = layer.get("pattern") or {}
            if (
                layer["type"] == "intervals"
                and pat.get("legend")
                and pat["legend"]["title"] != (color or {}).get("title")
            ):
                # bars patterned by a column of their own: the patterns, in the bars' color
                rgba = layer["color"].get("rgba")
                solid = layer["color"].get("solid")
                ink = (
                    self.theme.muted
                    if rgba
                    else solid
                    if solid and solid != "theme"
                    else self.theme.accent
                )
                items = pat["legend"]["items"]
                block = [("title", pat["legend"]["title"])] if pat["legend"]["title"] else []
                for item in items[:LEGEND_ITEMS]:
                    icon = ("bar", ink, PATTERNS.index(item["pattern"]))
                    block.append(("item", (icon, item["label"])))
                if len(items) > LEGEND_ITEMS:
                    block.append(("more", f"+{len(items) - LEGEND_ITEMS} more"))
                blocks.append(block)
            if layer["type"] == "events":
                sym = layer["symbol"].get("legend")
                if sym and not (
                    color and color["kind"] == "categories" and sym["title"] == color["title"]
                ):
                    rgba = layer["color"].get("rgba")
                    solid = layer["color"].get("solid")
                    ink = (
                        self.theme.muted
                        if rgba
                        else solid
                        if solid and solid != "theme"
                        else self.theme.accent
                    )
                    block = [("title", sym["title"])] if sym["title"] else []
                    for item in sym["items"][:LEGEND_ITEMS]:
                        block.append(("item", (("symbol", item["symbol"], ink, 10), item["label"])))
                    if len(sym["items"]) > LEGEND_ITEMS:
                        block.append(("more", f"+{len(sym['items']) - LEGEND_ITEMS} more"))
                    blocks.append(block)
                size = layer["size"].get("legend")
                if size:
                    block = [("title", size["title"])] if size["title"] else []
                    for item in size["items"]:
                        block.append(
                            (
                                "item",
                                (
                                    ("symbol", "circle", self.theme.muted, item["size"]),
                                    item["label"],
                                ),
                            )
                        )
                    blocks.append(block)
            if not blocks:
                continue
            if len(layers) > 1:
                out.append(("layer", layer["name"]))
            for k, block in enumerate(blocks):
                if k:
                    out.append(("gap", 6))
                out.extend(block)
        return out

    def _legend_width(self, fs: int) -> float:
        if not self.legend:
            return 0
        widest = 0.0
        for kind, value in self.legend:
            if kind == "item":
                widest = max(widest, self._item_width(value, fs))
            elif kind == "ramp":
                widest = max(widest, 120)
            elif kind in ("title", "more"):
                widest = max(widest, text_width(value, fs))
            elif kind == "layer":
                widest = max(widest, text_width(value, fs, bold=True))
        return math.ceil(widest) + 18  # padding and border

    def _draw_legend(self) -> None:
        if not self.legend:
            return
        f = self.f
        fs = f.fs
        line = fs * 1.35
        heights = []
        for kind, value in self.legend:
            if kind == "item":
                heights.append(max(line, _icon_size(value[0])))
            elif kind == "ramp":
                heights.append(8 + line)
            elif kind == "gap":
                heights.append(value)
            elif kind == "layer":
                heights.append(line + 4)
            else:
                heights.append(line + (2 if kind == "title" else 0))
        w = self._legend_width(fs)
        x, y = f.width - 8 - w + 9, f.axis_top + 7
        for (kind, value), rh in zip(self.legend, heights, strict=True):
            self._legend_entry(kind, value, x, y, rh)
            y += rh

    def _legend_entry(self, kind: str, value: Any, x: float, y: float, rh: float) -> None:
        """One entry of the legend, its top left at (x, y), in a row ``rh`` high."""
        t, s, fs = self.theme, self.svg, self.f.fs
        line = fs * 1.35
        if kind == "layer":
            s.text(value, x, y + rh / 2, fs, t.text, middle=True, bold=True)
        elif kind == "title" or kind == "more":
            s.text(value, x, y + rh / 2, fs, t.muted, middle=True)
        elif kind == "item":
            icon, label = value[:2]
            size = _icon_size(icon)
            self._icon(icon, x, y + (rh - size) / 2)
            off = bool(value[2:] and value[2])  # hidden: muted and struck through
            x1 = x + size + 4
            s.text(label, x1, y + rh / 2, fs, t.muted if off else t.text, middle=True)
            if off:
                mid = round(y + rh / 2) + 0.5
                s.line(x1, mid, x1 + text_width(label, fs), mid, t.muted)
            count = value[3] if len(value) > 3 else None
            if count:
                s.text(count, x1 + text_width(label, fs) + 6, y + rh / 2, fs, t.muted, middle=True)
        elif kind == "ramp":
            colors, lo, hi, part = value
            stops = [(i / max(1, len(colors) - 1), c, 1.0) for i, c in enumerate(colors)]
            top = y + (rh - 8 - line) / 2
            s.rect(x, top, 120, 8, s.gradient(x, x + 120, stops), rx=2)
            ink = t.muted
            if part is not None:  # its ends under the bar, in the text's color
                lo, hi, ink = part[2], part[3], t.text
            s.text(lo, x, top + 8 + line / 2, fs, ink, middle=True)
            s.text(hi, x + 120, top + 8 + line / 2, fs, ink, anchor="end", middle=True)
            if part is not None:  # the range shown framed, the rest faded (.atl-legend-window)
                a, b = part[0], part[1]
                if a > 0:
                    s.rect(x, top, 120 * a, 8, t.bg, 0.7)
                if b < 1:
                    s.rect(x + 120 * b, top, 120 * (1 - b), 8, t.bg, 0.7)
                s.rect(
                    x + 120 * a + 0.75, top - 1.25, max(0.0, 120 * (b - a) - 1.5), 10.5, "none",
                    stroke=t.text, **{"stroke-width": 1.5}, rx=2,
                )  # fmt: skip

    def _item_width(self, value: Any, fs: float) -> float:
        """A category's entry: its icon, name and count (``.atl-legend-row``)."""
        icon, label = value[:2]
        w = _icon_size(icon) + 4 + text_width(label, fs)
        count = value[3] if len(value) > 3 else None
        return w + (6 + text_width(count, fs) if count else 0)

    def _band_layout(
        self, width: float, fs: float
    ) -> tuple[list[tuple[str, Any, float, float, float]], int]:
        """The legend as a band (``.atl-legend-band``): its entries in rows that wrap, 12 px
        apart, a block 10 px further (and each layer's name after the first); padding 2 px
        above, 4 below and 10 at the sides. Each entry as (kind, value, x, y, row height),
        and the band's height."""
        line = fs * 1.35
        entries: list[tuple[str, Any, float, float]] = []  # kind, value, margin, width
        margin = 0.0
        layers = 0
        for kind, value in self.legend:
            if kind == "gap":
                margin = 10.0
                continue
            if kind == "layer":
                layers += 1
                margin = 10.0 if layers > 1 else 0.0
            w = (
                self._item_width(value, fs)
                if kind == "item"
                else 120.0
                if kind == "ramp"
                else text_width(value, fs, bold=kind == "layer")
            )
            entries.append((kind, value, margin, w))
            margin = 0.0
        heights = {
            "item": lambda v: max(line, _icon_size(v[0])),
            "ramp": lambda v: 8 + line,
        }
        rows: list[list[tuple[str, Any, float, float]]] = [[]]
        x = 10.0
        for kind, value, m, w in entries:
            if rows[-1] and x + 12 + m + w > width - 10:
                rows.append([])
                x = 10.0
            gap = 12.0 if rows[-1] else 0.0
            x0 = x + gap + m
            rows[-1].append((kind, value, x0, w))
            x = x0 + w
        placed = []
        y = 2.0
        for row in rows:
            h = max((heights.get(k, lambda v: line)(v) for k, v, _, _ in row), default=line)
            for kind, value, x0, _ in row:
                placed.append((kind, value, x0, y, h))
            y += h + 2
        return placed, math.ceil(y - 2 + 4)

    def _draw_band(self, top: float) -> None:
        """The legend in its band, from y ``top``."""
        for kind, value, x, y, h in self.legend_band:
            self._legend_entry(kind, value, x, top + y, h)

    def _icon(self, icon: tuple[Any, ...], x: float, y: float) -> None:
        s = self.svg
        if icon[0] == "symbol":
            _, name, color, size = icon
            box = size + 6
            index = max(0, _symbol_index(name))
            hollow = 5 <= index < ICON_FROM
            d = symbol_path(index, x + box / 2, y + box / 2, size / 2)
            if hollow:
                s.path(d, fill="none", stroke=color, stroke_width=1.5)
            else:
                s.path(d, fill=color)
        elif icon[0] == "bar":
            kind = icon[2] if len(icon) > 2 else 0
            if not kind:
                s.rect(x + 1, y + 4.5, 14, 7, icon[1], rx=1.5)
                return
            # patterned: the bar twice as tall, for the pattern to show (``barIcon``)
            s.rect(x + 1, y + 2, 14, 12, icon[1], rx=1.5)
            lines, dots = pattern_marks(kind, 1, 2, 15, 14)
            stroke, dotted = _pattern_path(
                [v + (x if k % 2 == 0 else y) for k, v in enumerate(lines)],
                [v + (x if k % 2 == 0 else y) for k, v in enumerate(dots)],
            )
            s.path(
                stroke,
                fill="none",
                stroke=self.theme.bg,
                stroke_width=PATTERN_WIDTH,
                stroke_opacity=PATTERN_INK,
            )
            s.path(dotted, fill=self.theme.bg, fill_opacity=PATTERN_INK)
        else:
            d = _path([(x + 1, y + 11), (x + 5, y + 6.5), (x + 9, y + 9.5), (x + 15, y + 4)])
            s.path(
                d,
                fill="none",
                stroke=icon[1],
                stroke_width=2,
                stroke_linejoin="round",
                stroke_linecap="round",
            )


def _measure(size: float) -> Callable[[str], float]:
    return lambda text: text_width(text, size)


def _icon_size(icon: tuple[Any, ...]) -> float:
    return icon[3] + 6 if icon[0] == "symbol" else 16


def _symbol_index(name: str) -> int:
    return SYMBOLS.index(name) if name in SYMBOLS else -1


def _fit_range(a: float, b: float, margin: float, time: Mapping[str, Any]) -> tuple[float, float]:
    """The range shown for a to b with a margin each side (``TimeCamera.fit``)."""
    lo, hi = a, b
    if not hi > lo:
        per = ax.UNIT_NS.get(time.get("unit") or "", 1)
        least = 0.05 / per if time["kind"] in ("datetime", "duration") else 1e-9
        pad = max(abs(lo) * 1e-6, least) * 50
        lo, hi = lo - pad, hi + pad
    pad = (hi - lo) * margin
    return lo - pad, hi + pad


def _zoom_range(lo: float, hi: float, time: Mapping[str, Any]) -> tuple[float, float]:
    """The range grown or shrunk about its middle to zoom_min and zoom_max (the camera's
    ``setSpans``)."""
    zoom = time.get("zoom")
    if not zoom:
        return lo, hi
    span = hi - lo
    least, most = zoom.get("min") or 0.0, zoom.get("max") or math.inf
    want = min(max(span, least), max(most, least))
    if want == span:
        return lo, hi
    mid = (lo + hi) / 2
    return mid - want / 2, mid + want / 2


ARROW_LEN = 7
"""The length of a measure's arrowheads, in pixels."""
SAMPLE_DOT = 2.5
TICK = 4  # half the length of a measure's oblique tick
VALUE_STEP = 12  # the step right of each level of a measure of a change ("value"), px
END_DOT = 3  # the radius of a measure's end dot
"""The radius of the dot on a sample a measure ends at, in pixels."""


def lane_levels(lane_h: float, fs: float) -> int:
    """How many levels of measures a lane holds at the top before ``"auto"`` ones go to the
    header (``laneLevels``)."""
    return max(1, math.floor((lane_h - 6 - (fs + 4)) / (fs + 8)) + 1)


def band_height(levels: int, fs: int) -> int:
    """The height of a band of ``levels`` levels of measures (0: no band; ``bandHeight``)."""
    return 6 + fs + 4 + (levels - 1) * (fs + 8) if levels > 0 else 0


def _stack(items: list[dict[str, Any]]) -> dict[int, int]:
    """Levels for measures of one place (``stack``): those with a level keep it; the others,
    by their earlier end, take the first level where they overlap none (touching ends may
    share one). A group (a chain, a baseline) goes as one: each member at the first level
    free for all, plus its offset. One whose level would be ``cap`` or more takes none (-1),
    with its group."""
    out: dict[int, int] = {}
    ends: dict[int, float] = {}
    pinned: dict[int, list[tuple[float, float]]] = {}
    for it in items:
        if it["level"] is None:
            continue
        pinned.setdefault(it["level"], []).append((it["lo"], it["hi"]))
        out[it["i"]] = it["level"]
    units: list[dict[str, Any]] = []
    grouped: dict[int, dict[str, Any]] = {}
    for it in items:
        if it["level"] is not None:
            continue
        g = it.get("group")
        u = None if g is None else grouped.get(g)
        if u is None:
            u = {"lo": it["lo"], "i": it["i"], "members": []}
            units.append(u)
            if g is not None:
                grouped[g] = u
        u["members"].append(it)
        u["lo"] = min(u["lo"], it["lo"])
        u["i"] = min(u["i"], it["i"])
    units.sort(key=lambda u: (u["lo"], u["i"]))
    for u in units:
        members = u["members"]

        def free(k: int, u: dict[str, Any] = u, members: list[dict[str, Any]] = members) -> bool:
            for m in members:
                lvl = k + m.get("off", 0)
                if ends.get(lvl, -math.inf) > u["lo"] or any(
                    lo < m["hi"] and m["lo"] < hi for lo, hi in pinned.get(lvl, [])
                ):
                    return False
            return True

        k = 0
        while not free(k):
            k += 1
        top = k + max(m.get("off", 0) for m in members)
        cap = members[0].get("cap")
        if cap is not None and top >= cap:
            for m in members:
                out[m["i"]] = -1
            continue
        for m in members:
            lvl = k + m.get("off", 0)
            ends[lvl] = max(ends.get(lvl, -math.inf), m["hi"])
            out[m["i"]] = lvl
    return out


class _LevelSpans:
    """What takes room on a level of measures (``LevelSpans``): their lines, and the labels
    put beside them. ``free(a, b)``: whether [a, b], with 4 px either side, overlaps none (a
    label beside a line never overlaps its own line). Lines sorted with the furthest right
    end so far, labels kept sorted: a level of thousands of measures is quick."""

    def __init__(self, lines: list[tuple[float, float]]) -> None:
        lines = sorted(lines, key=lambda s: s[0])
        self.line_l = [s[0] for s in lines]
        self.line_r = list(itertools.accumulate((s[1] for s in lines), max))
        self.lab_l: list[float] = []
        self.lab_r: list[float] = []
        self.widest = 0.0

    def free(self, a: float, b: float) -> bool:
        lo, hi = a - 4, b + 4
        n = bisect.bisect_left(self.line_l, hi)  # lines with l < hi
        if n and self.line_r[n - 1] > lo:
            return False
        j = bisect.bisect_left(self.lab_l, hi) - 1
        while j >= 0 and self.lab_l[j] >= lo - self.widest - 1:
            if self.lab_r[j] > lo:
                return False
            j -= 1
        return True

    def add(self, lft: float, rgt: float) -> None:
        j = bisect.bisect_right(self.lab_l, lft)
        self.lab_l.insert(j, lft)
        self.lab_r.insert(j, rgt)
        self.widest = max(self.widest, rgt - lft)


def place_measures(
    geoms: list[dict[str, Any]],
    fs: float,
    plot: tuple[float, float, float, float],
    lane_top: float,
    lane_h: float,
    head_top: float,
    foot_top: float,
    *,
    row_top: Callable[[int], float] | None = None,
    row_h: Callable[[int], float] | None = None,
) -> tuple[list[dict[str, Any]], int, int]:
    """Where measures' lines go (``placeMeasures``): per place and row, levels from
    ``_stack`` on the scale shown (zooming never changes them); ``"auto"`` ones the lane
    cannot hold continue in the header, and a measure in no lane shown goes there. Then
    labels: on the line where they fit, else beside it where that is free on its level, else
    none (``lx`` None). Each measure gets ``place``, ``k``, ``y``, ``lx`` and ``ly``; with the
    heights of the header and footer bands (px), which make room for a label above a band's
    first level or below its last."""
    h, step = fs + 4, fs + 8
    # rows of their own heights (``rowTop``, ``rowH``, from the lanes' top); else lane_h each
    top_of = row_top or (lambda r: r * lane_h)
    h_of = row_h or (lambda _r: lane_h)
    caps: dict[int | None, int] = {}

    def cap_of(row: int | None) -> int:
        if row not in caps:
            caps[row] = lane_levels(lane_h if row is None else float(h_of(row)), fs)
        return caps[row]

    kind = []
    for g in geoms:
        at = g["at"]
        if at == "value" and g["value_y"] is None:
            at = "top"
        if at not in ("header", "footer") and g["row"] is None:
            at = "header"
        kind.append(at)
    lo = [min(g["ua"], g["ub"]) for g in geoms]
    hi = [max(g["ua"], g["ub"]) for g in geoms]

    def key(i: int) -> tuple[Any, ...]:
        at = "top" if kind[i] == "auto" else kind[i]
        if at in ("header", "footer"):
            return (at,)
        if at == "value":
            return (at, geoms[i]["row"], geoms[i]["value_y"])
        return (at, geoms[i]["row"])

    groups: dict[tuple[Any, ...], list[int]] = {}
    for i in range(len(geoms)):
        k = key(i)
        if k[0] not in ("header", "footer"):
            groups.setdefault(k, []).append(i)
    level: dict[int, int] = {}
    place: dict[int, tuple[Any, ...]] = {}
    over: list[int] = []

    def item(i: int, lvl: int | None, with_cap: bool) -> dict[str, Any]:
        return {
            "lo": lo[i],
            "hi": hi[i],
            "level": lvl,
            "i": i,
            "cap": cap_of(geoms[i]["row"]) if with_cap and kind[i] == "auto" else None,
            "group": geoms[i].get("group"),
            "off": geoms[i].get("off") or 0,
        }

    for k, members in groups.items():
        got = _stack([item(i, geoms[i]["level"], True) for i in members])
        for i in members:
            if got[i] < 0:
                over.append(i)
            else:
                level[i], place[i] = got[i], k
    bands = {"header": 0, "footer": 0}
    for band in ("header", "footer"):
        own = [i for i in range(len(geoms)) if key(i) == (band,)]
        got = _stack([item(i, geoms[i]["level"], False) for i in own])
        members = list(own)
        if band == "header" and over:
            # the lanes' overflow comes after the header's own measures, around them
            members += over
            lanes = set(over)
            got = _stack([item(i, None if i in lanes else got[i], False) for i in members])
        for i in members:
            level[i], place[i] = got[i], (band,)
            bands[band] = max(bands[band], got[i] + 1)
    # a band makes room for a label above its first level and below its last
    room = {"header": [0, 0], "footer": [0, 0]}
    for i, p in place.items():
        if p[0] not in room or not geoms[i]["text"]:
            continue
        if geoms[i].get("label") == "above" and level[i] == 0:
            room[p[0]][0] = math.ceil(h / 2)
        if geoms[i].get("label") == "below" and level[i] == bands[p[0]] - 1:
            room[p[0]][1] = math.ceil(h / 2)

    def band_px(b: str) -> int:
        return band_height(bands[b], int(fs)) + sum(room[b]) if bands[b] else 0

    laid: list[dict[str, Any]] = []
    for i, g in enumerate(geoms):
        k, at = level[i], place[i][0]
        top = 0 if g["row"] is None else lane_top + float(top_of(g["row"]))
        row_height = lane_h if g["row"] is None else float(h_of(g["row"]))
        if at == "header":
            y = head_top + room["header"][0] + 3 + h / 2 + k * step
        elif at == "footer":
            y = foot_top + room["footer"][0] + 3 + h / 2 + k * step
        elif at == "bottom":
            y = top + row_height - 3 - h / 2 - k * step
        elif at == "middle":
            y = top + row_height / 2 + k * step
        elif at == "between":
            y = top + row_height - k * step
        elif at == "value":
            y = (g["value_y"] if g["value_y"] is not None else top) + k * step
        else:
            y = top + 3 + h / 2 + k * step
        y += g["nudge"]
        laid.append({**g, "place": place[i], "k": k, "y": y, "lx": None, "ly": y - h / 2})
    # labels, level by level: the lines first, then each label where it has room
    lines: dict[tuple[Any, ...], list[tuple[float, float]]] = {}
    for d in laid:
        lines.setdefault((*d["place"], d["k"]), []).append(
            (min(d["xa"], d["xb"]), max(d["xa"], d["xb"]))
        )
    spans = {k: _LevelSpans(v) for k, v in lines.items()}
    px, _, pw, _ = plot
    right = px + pw
    area_top, area_bottom = head_top, foot_top + band_px("footer")

    def centered(lft: float, rgt: float, tw: float) -> float:
        return max(px + 1, min((lft + rgt) / 2 - tw / 2, right - tw - 1))

    by_left = sorted(range(len(laid)), key=lambda i: (min(laid[i]["xa"], laid[i]["xb"]), i))
    # labels put somewhere first (they take their room), then the automatic ones
    for i in by_left:
        d = laid[i]
        mode = d.get("label") or "auto"
        if not d["text"] or mode in ("auto", "hover"):
            continue
        lft, rgt = min(d["xa"], d["xb"]), max(d["xa"], d["xb"])
        tw = d["tw"]
        if mode in ("on", "above", "below"):
            d["lx"] = centered(lft, rgt, tw)
            # above or below its line; in a lane at the edge of the plot, where that would
            # be cut off, on the other side
            up, down = d["y"] - h - 1, d["y"] + 2
            if mode == "above":
                d["ly"] = down if up < area_top and down + h <= area_bottom else up
            elif mode == "below":
                d["ly"] = up if down + h > area_bottom and up >= area_top else down
        else:
            d["lx"] = lft - 6 - tw if mode == "start" else rgt + 6
        if mode != "above" and mode != "below" and (mode != "on" or tw > rgt - lft):
            spans[(*d["place"], d["k"])].add(d["lx"], d["lx"] + tw)
    for i in by_left:
        d = laid[i]
        if not d["text"] or (d.get("label") or "auto") != "auto":
            continue
        lft, rgt = min(d["xa"], d["xb"]), max(d["xa"], d["xb"])
        tw = d["tw"]
        s = spans[(*d["place"], d["k"])]
        if tw + 2 * ARROW_LEN <= rgt - lft:
            d["lx"] = centered(lft, rgt, tw)
        elif rgt + 6 + tw <= right and s.free(rgt + 6, rgt + 6 + tw):
            d["lx"] = rgt + 6
        elif lft - 6 - tw >= px and s.free(lft - 6 - tw, lft - 6):
            d["lx"] = lft - 6 - tw
        if d["lx"] is not None and tw + 2 * ARROW_LEN > rgt - lft:
            s.add(d["lx"], d["lx"] + tw)
    return laid, band_px("header"), band_px("footer")


def _clip_segment(
    x0: float, y0: float, x1: float, y1: float, plot: tuple[float, float, float, float]
) -> tuple[float, float, float, float] | None:
    """A segment cut to the plot (Liang–Barsky), or None when outside it."""
    px, py, pw, ph = plot
    dx, dy = x1 - x0, y1 - y0
    t0, t1 = 0.0, 1.0
    for p, q in ((-dx, x0 - px), (dx, px + pw - x0), (-dy, y0 - py), (dy, py + ph - y0)):
        if p == 0:
            if q < 0:
                return None
            continue
        r = q / p
        if p < 0:
            t0 = max(t0, r)
        else:
            t1 = min(t1, r)
        if t0 > t1:
            return None
    return x0 + t0 * dx, y0 + t0 * dy, x0 + t1 * dx, y0 + t1 * dy


def _clip_polyline(
    line: list[tuple[float, float]], a: float, b: float
) -> list[list[tuple[float, float]]]:
    """The parts of a polyline from x = a to x = b."""
    if len(line) == 1:
        return [line] if a <= line[0][0] <= b else []
    out: list[list[tuple[float, float]]] = []
    part: list[tuple[float, float]] = []
    for (x0, y0), (x1, y1) in itertools.pairwise(line):
        dx = x1 - x0
        if dx == 0:
            t_in, t_out = (0.0, 1.0) if a <= x0 <= b else (1.0, 0.0)
        else:
            ta, tb = (a - x0) / dx, (b - x0) / dx
            t_in, t_out = max(0.0, min(ta, tb)), min(1.0, max(ta, tb))
        if t_in > t_out:
            if part:
                out.append(part)
                part = []
            continue
        if not part or t_in > 0:
            if part:
                out.append(part)
            part = [(x0 + t_in * dx, y0 + t_in * (y1 - y0))]
        part.append((x0 + t_out * dx, y0 + t_out * (y1 - y0)))
        if t_out < 1:
            out.append(part)
            part = []
    if part:
        out.append(part)
    return out


def png(svg_text: str, scale: float = 2) -> bytes:
    """An SVG drawn as a PNG at ``scale`` pixels per pixel, with ``resvg-py``."""
    try:
        import resvg_py
    except ImportError:
        raise ImportError(
            "PNG images need resvg-py: pip install 'anytimeline[png]' (or save an .svg)"
        ) from None
    return bytes(resvg_py.svg_to_bytes(svg_string=svg_text, zoom=float(scale)))


def save(plot: Timeline, path: Any, **options: Any) -> None:
    """Write ``plot`` as ``path``: .svg, or .png (``scale`` pixels per pixel)."""
    from pathlib import Path

    target = Path(path)
    suffix = target.suffix.lower()
    scale = options.pop("scale", 2)
    if suffix not in (".svg", ".png"):
        raise ValueError(
            f"save_image writes .svg or .png files, not {suffix or 'files without a suffix'!r}"
        )
    text = svg(plot, **options)
    if suffix == ".svg":
        target.write_text(text, encoding="utf-8")
    else:
        target.write_bytes(png(text, scale))


__all__ = ["THEMES", "Theme", "png", "save", "svg", "text_width"]


def _local_index(index: np.ndarray | None, g: int, count: int) -> int | None:
    """Where the mark Python knows as ``g`` is among those drawn (None: not drawn; merged)."""
    if index is None:
        return g if 0 <= g < count else None
    real = np.nonzero(index != MERGED)[0]  # merged bars are left out; the rest are in order
    at = index[real]
    j = int(np.searchsorted(at, g))
    return int(real[j]) if j < len(at) and int(at[j]) == g else None


def _name_line_height(fs: int) -> int:
    """The distance between the lines of a wrapped lane name (``nameLineHeight``)."""
    return ax.js_round(fs * 1.25)


def lane_lines(
    name: str, room: float, most: int, wrap: bool, measure: Callable[[str], float]
) -> list[str]:
    """A lane's name in at most ``most`` lines no wider than ``room`` (``laneLines``): its
    own lines (Lanes.label), each wrapped at spaces (Lanes.wrap) or cut; the last ends in
    "…" when text is left over."""
    parts = name.split("\n")
    out: list[str] = []
    i = 0
    while i < len(parts) and len(out) < most:
        if wrap:
            out.extend(st.wrap_text(parts[i], room, most - len(out), measure))
        else:
            out.append(_cut(parts[i], room, measure))
        i += 1
    if i < len(parts) and not out[-1].endswith("…"):
        line = out[-1]
        while line and measure(line + "…") > room:
            line = line[:-1]
        out[-1] = line.rstrip() + "…"
    return out


def _cut(text: str, room: float, measure: Callable[[str], float]) -> str:
    """``text`` cut to ``room`` px, ending in "…" when cut (``fit`` in wrapText)."""
    if measure(text) <= room:
        return text
    return st.wrap_text(text, room, 1, measure)[0]
