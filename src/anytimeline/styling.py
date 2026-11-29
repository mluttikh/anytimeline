"""Encodings: colors, symbols and sizes per event, decided in Python and sent as bytes.

The argument names follow one vocabulary on every layer: ``color=`` (a column or one
color), ``colormap=``, ``clim=``, ``palette=``, ``opacity=``, ``symbol=``, ``symbols=``,
``size=``, ``size_range=``.
"""

from __future__ import annotations

import re
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from typing import Any, get_args

import numpy as np

from anytimeline.data import is_missing
from anytimeline.types import Pattern, Symbol

PALETTE = [
    "#2a78d6", "#eb6834", "#1baf7a", "#eda100",
    "#e87ba4", "#008300", "#6250d6", "#e34948",
]  # fmt: skip
"""anytimeline's categorical colors, in order: blue, orange, aqua, yellow, magenta, green,
violet and red, each a step for a light background. The order keeps neighbors apart for
colorblind readers; ``tests/test_palette.py`` checks it."""

PALETTE_DARK = [
    "#3987e5", "#d95926", "#199e70", "#c98500",
    "#d55181", "#0ca30c", "#9085e9", "#e66767",
]  # fmt: skip
"""The same eight hues, each a step for a dark background (the browser and ``to_svg`` swap
them in there)."""

DARK_STEPS = dict(zip(PALETTE, PALETTE_DARK, strict=True))

TAB10 = [
    "#1f77b4", "#ff7f0e", "#2ca02c", "#d62728", "#9467bd",
    "#8c564b", "#e377c2", "#7f7f7f", "#bcbd22", "#17becf",
]  # fmt: skip
"""matplotlib's tab10: the categorical colors before 0.7, in order."""

OKABE_ITO = ["#e69f00", "#56b4e9", "#009e73", "#f0e442", "#0072b2", "#d55e00", "#cc79a7"]
"""Okabe and Ito's colors for colorblind readers (2008), without their black."""

PETROFF10 = [
    "#3f90da", "#ffa90e", "#bd1f01", "#94a4a2", "#832db6",
    "#a96b59", "#e76300", "#b9ac70", "#717581", "#92dadd",
]  # fmt: skip
"""Petroff's ten colors (2021), matplotlib's ``petroff10``."""

PALETTES = {"anytimeline": PALETTE, "tab10": TAB10, "okabe-ito": OKABE_ITO, "petroff10": PETROFF10}
"""The palettes ``palette=`` takes by name (and ``"status"``, by meaning: ``STATUS``)."""

STATUS_COLORS = {
    "ok": "#008300",
    "active": "#2a78d6",
    "warning": "#eda100",
    "bad": "#e34948",
    "neutral": "#a0a0a0",
}
"""``palette="status"``: a color per kind of state, from best to worst and then the states
that say nothing (green, blue, yellow and red of the default palette, so they have its dark
steps, and a gray). Green and red stay closest for colorblind readers: bars in a "bad"
state are also hatched."""

STATUS = {
    "ok": (
        "up", "ok", "okay", "healthy", "good", "done", "complete", "completed", "success",
        "succeeded", "successful", "pass", "passed", "passing", "resolved", "available",
        "online", "green", "on",
    ),
    "active": (
        "active", "running", "in progress", "started", "doing", "busy", "deploying",
        "building", "blue",
    ),
    "warning": (
        "degraded", "warning", "warn", "slow", "flaky", "at risk", "partial", "unstable",
        "retrying", "yellow", "amber",
    ),
    "bad": (
        "down", "error", "failed", "fail", "failing", "failure", "late", "overdue", "crit",
        "critical", "outage", "blocked", "broken", "offline", "unavailable", "red",
    ),
    "neutral": (
        "unknown", "idle", "pending", "queued", "waiting", "todo", "to do", "planned",
        "skipped", "cancelled", "canceled", "paused", "maintenance", "off", "none", "n/a",
    ),
}  # fmt: skip
"""The words of each kind of state (``palette="status"``), compared in lowercase with
``_`` and ``-`` as spaces: Mermaid's ``done``, ``active`` and ``crit``, a service's ``up``,
``degraded`` and ``down``, a test's ``passed`` and ``failed``, and the like."""

_STATUS_OF = {w: kind for kind, words in STATUS.items() for w in words}


def status_of(value: Any) -> str | None:
    """The kind of state (a key of ``STATUS``) a value names, or None."""
    return _STATUS_OF.get(re.sub(r"[_\-\s]+", " ", label(value)).strip().lower())


def status_palette(cats: Sequence[Any], *, best_first: bool = True) -> dict[Any, str]:
    """``palette="status"`` for these categories: those that name a state in its kind's
    color, best first (or in the categories' order); the others get the default palette's
    other colors, after them."""
    kinds = list(STATUS)
    known = [(kinds.index(k), i, c) for i, c in enumerate(cats) if (k := status_of(c))]
    if best_first:
        known.sort()
    return {c: STATUS_COLORS[kinds[k]] for k, _, c in known}


MISSING_COLOR = "#878d94"
"""Rows without a color value: the lighter gray, 3:1 on white (its dark step: on dark)."""
MISSING_DARK = "#a8adb3"

OTHER_COLOR = "#4b525a"
"""Categories past the palette's colors (with the default palette: past the eighth): the
darker gray, apart from the missing one (its dark step: on dark)."""
OTHER_DARK = "#6b737c"

DARK_STEPS.update({OTHER_COLOR: OTHER_DARK, MISSING_COLOR: MISSING_DARK})

SYMBOLS = get_args(Symbol)
"""The shapes of events, in the browser's order."""

ICON_FROM = 13
"""The first icon among SYMBOLS (flag, warning, deploy, person): filled, never open."""

SYMBOL_CYCLE = SYMBOLS[:ICON_FROM]
"""The shapes a category column gets, in this order: the geometric ones (icons mean
something, so they are only given by name)."""

PATTERNS = get_args(Pattern)
"""The fills of bars; a category column gets them in this order."""

DEFAULT_SIZE = 8.0
"""Diameter of a mark in CSS pixels."""

_COLORMAPS = {
    "viridis": [
        "#440154", "#472d7b", "#3b528b", "#2c728e", "#21918c",
        "#28ae80", "#5ec962", "#addc30", "#fde725",
    ],
    "magma": [
        "#000004", "#1c1044", "#4f127b", "#812581", "#b5367a",
        "#e55064", "#fb8761", "#fec287", "#fcfdbf",
    ],
    "Blues": [
        "#f7fbff", "#deebf7", "#c6dbef", "#9dcae1", "#6aaed6",
        "#4191c6", "#2070b4", "#08509b", "#08306b",
    ],
    "Reds": [
        "#fff5f0", "#fee0d2", "#fcbba1", "#fc9272", "#fb694a",
        "#ee3a2c", "#ca181d", "#a30f15", "#67000d",
    ],
    "RdBu": [
        "#67001f", "#b2182b", "#d6604d", "#f4a582", "#fddbc7", "#f7f7f7",
        "#d1e5f0", "#92c5de", "#4393c3", "#2166ac", "#053061",
    ],
}  # fmt: skip
_COLORMAPS["RdBu_r"] = _COLORMAPS["RdBu"][::-1]

_NAMED = {
    "black": "#000000", "white": "#ffffff", "gray": "#808080", "grey": "#808080",
    "red": "#d62728", "green": "#2ca02c", "blue": "#1f77b4", "orange": "#ff7f0e",
    "purple": "#9467bd", "brown": "#8c564b", "pink": "#e377c2", "olive": "#bcbd22",
    "cyan": "#17becf", "yellow": "#ffd43b", "teal": "#0ca678", "navy": "#1c3d78",
    "transparent": "#00000000",
}  # fmt: skip
_NAMED.update({f"tab:{n}": c for n, c in zip(
    ("blue", "orange", "green", "red", "purple", "brown", "pink", "gray", "olive", "cyan"),
    TAB10, strict=True,
)})  # fmt: skip
_HEX = re.compile(r"^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$")


def rgba(color: str) -> tuple[int, int, int, int]:
    """A CSS hex color or a basic name as RGBA bytes."""
    text = _NAMED.get(color.strip().lower(), color.strip())
    m = _HEX.match(text)
    if not m:
        raise ValueError(
            f"unknown color {color!r}; use a hex color such as '#1f77b4' or a basic name"
        )
    h = m.group(1)
    if len(h) in (3, 4):
        h = "".join(c * 2 for c in h)
    if len(h) == 6:
        h += "ff"
    r, g, b, a = (int(h[i : i + 2], 16) for i in range(0, 8, 2))
    return r, g, b, a


def is_color(text: str) -> bool:
    try:
        rgba(text)
    except ValueError:
        return False
    return True


def hex_of(color: tuple[int, int, int, int] | Sequence[int]) -> str:
    return "#" + "".join(f"{int(c):02x}" for c in color[:3])


def colormap_colors(name: str | Sequence[str]) -> list[str]:
    """The anchor colors of a colormap: a built-in name, a matplotlib name, or a list."""
    if not isinstance(name, str):
        return list(name)
    if name in _COLORMAPS:
        return _COLORMAPS[name]
    try:
        import matplotlib as mpl  # ty: ignore[import-not-found]
    except ImportError:
        raise ValueError(
            f"unknown colormap {name!r}; built in: {sorted(_COLORMAPS)} (any matplotlib name "
            "works when matplotlib is installed)"
        ) from None
    try:
        cmap = mpl.colormaps[name]
    except KeyError:
        raise ValueError(f"unknown colormap {name!r}") from None
    return [hex_of([round(255 * v) for v in cmap(i / 15)]) for i in range(16)]


def sample_colormap(name: str | Sequence[str], positions: np.ndarray) -> np.ndarray:
    """RGB bytes of a colormap at positions in [0, 1], interpolated between its anchors."""
    anchors = np.array([rgba(c)[:3] for c in colormap_colors(name)], dtype=np.float64)
    x = np.clip(positions, 0, 1) * (len(anchors) - 1)
    lo = np.floor(x).astype(int).clip(0, len(anchors) - 2)
    f = (x - lo)[:, None]
    return np.round(anchors[lo] * (1 - f) + anchors[lo + 1] * f).astype(np.uint8)


def natural_key(value: Any) -> tuple[Any, ...]:
    """Numbers before text, numbers by value, text with its digits compared as numbers."""
    if isinstance(value, bool | np.bool_):
        return (0, float(value))
    if isinstance(value, int | float | np.integer | np.floating):
        return (0, float(value))
    parts = re.split(r"(\d+)", str(value))
    return (1, *((0, int(p), "") if p.isdigit() else (1, 0, p) for p in parts if p))


def label(value: Any) -> str:
    """A value as text: whole numbers without ".0", other numbers to 6 significant digits."""
    if isinstance(value, bool | np.bool_):
        return str(bool(value))
    if isinstance(value, float | np.floating):
        return f"{float(value):g}"
    return str(value)


def ordered_categories(
    values: np.ndarray, declared: list[Any] | None = None, order: Sequence[Any] | None = None
) -> list[Any]:
    """The distinct present values: ``order`` first, then the declared order (Enum,
    Categorical), then the rest sorted naturally."""
    present = values[~is_missing(values)]
    distinct = list(dict.fromkeys(present.tolist()))
    head = [v for v in (order or []) if v in distinct]
    head += [v for v in (declared or []) if v in distinct and v not in head]
    rest = sorted((v for v in distinct if v not in head), key=natural_key)
    return head + rest


def is_continuous(values: np.ndarray) -> bool:
    return values.dtype.kind == "f" or (values.dtype.kind in "iu" and len(np.unique(values)) > 12)


@dataclass
class Encoding:
    """Per-event values of one encoding, and its legend (None: none to show)."""

    values: np.ndarray | None = None  # per event, None when one value for all
    value: Any = None  # one value for all
    legend: dict[str, Any] | None = None
    extra: dict[str, Any] = field(default_factory=dict)


def colors(
    values: np.ndarray | None,
    *,
    solid: str | None,
    title: str,
    declared: list[Any] | None = None,
    colormap: str | Sequence[str] | None = None,
    clim: Any = None,
    palette: Mapping[Any, str] | Sequence[str] | None = None,
    opacity: float = 1.0,
) -> Encoding:
    """RGBA bytes per event from a column (categories or numbers), or one color."""
    alpha = round(255 * max(0.0, min(1.0, opacity)))
    if values is None:
        if solid is None:
            return Encoding(value="theme", extra={"alpha": alpha})
        r, g, b, a = rgba(solid)
        return Encoding(value=hex_of((r, g, b)), extra={"alpha": round(a * alpha / 255)})
    out = np.zeros((len(values), 4), dtype=np.uint8)
    missing = is_missing(values)
    out[missing] = rgba(MISSING_COLOR)
    if palette is None and is_continuous(values):
        nums = values.astype(np.float64)
        ok = ~missing & np.isfinite(nums)
        lo, hi = _limits(nums[ok], clim)
        span = hi - lo or 1.0
        name = colormap or "viridis"
        out[ok, :3] = sample_colormap(name, (nums[ok] - lo) / span)
        out[ok, 3] = 255
        legend = {
            "kind": "continuous",
            "title": title,
            "colors": colormap_colors(name),
            "clim": [lo, hi],
        }
        # each row's number (NaN: missing): the browser draws those in Timeline.shown
        numbers = np.where(ok, nums, np.nan)
        out[:, 3] = (out[:, 3].astype(np.uint16) * alpha // 255).astype(np.uint8)
        return Encoding(values=out, legend=legend, extra={"numbers": numbers})
    reserved: set[str] = set()
    if isinstance(palette, str) and palette == "status":
        # (other categories get the default palette's other colors: blue says "active")
        reserved = set(STATUS_COLORS.values())
        # (best first, unless the column declares its order: an Enum's, a Categorical's)
        palette = status_palette(ordered_categories(values, declared), best_first=not declared)
    # a palette given as a dict also gives the order (legend first to last)
    cats = ordered_categories(
        values, declared, list(palette) if isinstance(palette, Mapping) else None
    )
    # each row's category (its index in the legend; missing values after the others)
    code_of = {k: i for i, k in enumerate(cats)}
    codes = np.array([code_of.get(v, -1) for v in values.tolist()], dtype=np.int32)
    codes[missing | (codes < 0)] = len(cats)
    counts = np.bincount(codes, minlength=len(cats) + 1)[: len(cats)]
    if isinstance(palette, Mapping):
        mapped = {k: palette[k] for k in cats if k in palette}
        rest = [k for k in cats if k not in mapped]
        chosen = {hex_of(rgba(c)) for c in mapped.values()} | reserved
        free = [c for c in PALETTE if c not in chosen and DARK_STEPS[c] not in chosen]
        mapped.update(_assign(rest, [counts[code_of[k]] for k in rest], free))
    elif palette is None:
        mapped = _assign(cats, counts.tolist(), PALETTE)
    else:
        pal = named_palette(palette)
        mapped = {k: pal[i % len(pal)] for i, k in enumerate(cats)}
    lookup = {k: rgba(c) for k, c in mapped.items()}
    table = np.array([lookup[k] for k in cats] + [rgba(MISSING_COLOR)], dtype=np.uint8)
    table[:, 3] = (table[:, 3].astype(np.uint16) * alpha // 255).astype(np.uint8)
    # (each with its count: the browser counts the marks drawn when some are hidden)
    items = [
        {"label": label(k), "color": hex_of(lookup[k]), "count": int(counts[code_of[k]])}
        for k in cats
    ]
    if missing.any():
        items.append(
            {
                "label": "missing",
                "color": MISSING_COLOR,
                "count": int((codes == len(cats)).sum()),
            }
        )
    legend = {"kind": "categories", "title": title, "items": items}
    names = [label(k) for k in cats] + ["missing"]
    extra = {"codes": codes, "palette": table, "names": names}
    used = [hex_of(c) for c in lookup.values()] + ([MISSING_COLOR] if missing.any() else [])
    steps = dark_steps(used)
    if steps:
        extra["steps"] = steps
    return Encoding(values=table[codes], legend=legend, extra=extra)


NO_CATEGORY = 0xFFFF
"""A mark's category in the browser when it has none of its own (never hidden)."""


def color_numbers(color: Encoding) -> np.ndarray | None:
    """Each row's number of a continuous color (float32; NaN: missing), or None."""
    if "numbers" not in color.extra or not color.legend or color.legend["kind"] != "continuous":
        return None
    return color.extra["numbers"].astype(np.float32)


def category_codes(color: Encoding) -> np.ndarray | None:
    """Each row's color category (its legend item; ``"missing"`` last) as uint16 for the
    browser, which hides categories by it; None: not colored by categories."""
    if "codes" not in color.extra or not color.legend or color.legend["kind"] != "categories":
        return None
    return np.minimum(color.extra["codes"], NO_CATEGORY - 1).astype(np.uint16)


def named_palette(palette: str | Sequence[str]) -> list[str]:
    """A palette's colors: by name (``PALETTES``), or the list itself."""
    if isinstance(palette, str):
        if palette == "status":
            return list(STATUS_COLORS.values())
        if palette not in PALETTES:
            raise ValueError(
                f"unknown palette {palette!r}; use one of {[*PALETTES, 'status']}, a list of "
                "colors or a dict of value → color"
            )
        return PALETTES[palette]
    return list(palette)


def _assign(cats: list[Any], counts: list[int], free: list[str]) -> dict[Any, str]:
    """Colors in order for categories: when there are more than colors, the most frequent
    get the colors but one (still in their order) and the rest the gray of "other". Colors
    never repeat: two categories in one color would read as one."""
    if not free:
        return dict.fromkeys(cats, OTHER_COLOR)
    if len(cats) <= len(free):
        return dict(zip(cats, free, strict=False))
    by_count = sorted(range(len(cats)), key=lambda i: (-counts[i], i))
    top = sorted(by_count[: len(free) - 1])
    out = dict.fromkeys(cats, OTHER_COLOR)
    out.update({cats[i]: free[j] for j, i in enumerate(top)})
    return out


def dark_steps(colors: Iterable[str]) -> list[list[str]]:
    """Pairs ``[light, dark]`` for the colors of anytimeline's palette among ``colors``,
    which a dark background shows in their dark step. A pair is left out when its dark
    step is one of the colors too: swapping back would then change that one."""
    used = {c.lower() for c in colors}
    return [[c, d] for c, d in DARK_STEPS.items() if c in used and d not in used]


def _limits(values: np.ndarray, clim: Any) -> tuple[float, float]:
    if values.size == 0:
        return 0.0, 1.0
    if clim is None:
        return float(values.min()), float(values.max())
    if clim == "robust":
        lo, hi = np.percentile(values, [0.5, 99.5])
        return float(lo), float(hi)
    if isinstance(clim, Sequence) and len(clim) == 2:
        return float(clim[0]), float(clim[1])
    raise ValueError(f"clim must be None, 'robust' or (low, high), got {clim!r}")


def symbols(
    values: np.ndarray | None,
    *,
    solid: str,
    title: str,
    declared: list[Any] | None = None,
    mapping: Mapping[Any, str] | Sequence[str] | None = None,
) -> Encoding:
    """A symbol index per event (into ``SYMBOLS``) from a category column, or one symbol."""
    if values is None:
        if solid not in SYMBOLS:
            raise ValueError(f"unknown symbol {solid!r}; use one of {list(SYMBOLS)}")
        return Encoding(value=solid)
    cats = ordered_categories(values, declared)
    if isinstance(mapping, Mapping):
        names = {k: mapping.get(k, SYMBOL_CYCLE[i % len(SYMBOL_CYCLE)]) for i, k in enumerate(cats)}
    else:
        seq = list(mapping) if mapping is not None else list(SYMBOL_CYCLE)
        names = {k: seq[i % len(seq)] for i, k in enumerate(cats)}
    bad = [s for s in names.values() if s not in SYMBOLS]
    if bad:
        raise ValueError(f"unknown symbol {bad[0]!r}; use one of {list(SYMBOLS)}")
    index = {k: SYMBOLS.index(s) for k, s in names.items()}
    missing = is_missing(values)
    out = np.zeros(len(values), dtype=np.uint8)
    for i, v in enumerate(values.tolist()):
        if not missing[i]:
            out[i] = index[v]
    items = [{"label": label(k), "symbol": names[k]} for k in cats]
    return Encoding(values=out, legend={"title": title, "items": items})


def patterns(
    values: np.ndarray | None,
    *,
    solid: str,
    title: str,
    declared: list[Any] | None = None,
    mapping: Mapping[Any, str] | Sequence[str] | None = None,
) -> Encoding:
    """A pattern index per bar (into ``PATTERNS``) from a category column, or one pattern
    (``symbols`` for bars): categories get ``mapping``'s, else the patterns in order."""
    if values is None:
        if solid not in PATTERNS:
            raise ValueError(f"unknown pattern {solid!r}; use one of {list(PATTERNS)}")
        return Encoding(value=solid)
    cats = ordered_categories(values, declared)
    if isinstance(mapping, Mapping):
        names = {k: mapping.get(k, "solid") for k in cats}
    else:
        seq = list(mapping) if mapping is not None else list(PATTERNS)
        names = {k: seq[i % len(seq)] for i, k in enumerate(cats)}
    bad = [s for s in names.values() if s not in PATTERNS]
    if bad:
        raise ValueError(f"unknown pattern {bad[0]!r}; use one of {list(PATTERNS)}")
    index = {k: PATTERNS.index(s) for k, s in names.items()}
    missing = is_missing(values)
    out = np.zeros(len(values), dtype=np.uint8)
    for i, v in enumerate(values.tolist()):
        if not missing[i]:
            out[i] = index[v]
    items = [{"label": label(k), "pattern": names[k]} for k in cats]
    return Encoding(values=out, legend={"title": title, "items": items})


def sizes(
    values: np.ndarray | None,
    *,
    solid: float,
    title: str,
    size_range: tuple[float, float] = (4.0, 16.0),
) -> Encoding:
    """A diameter in pixels per event, area-proportional to a numeric column, or one size."""
    if values is None:
        return Encoding(value=float(solid))
    nums = values.astype(np.float64)
    ok = np.isfinite(nums)
    lo, hi = (float(nums[ok].min()), float(nums[ok].max())) if ok.any() else (0.0, 1.0)
    span = hi - lo or 1.0
    a0, a1 = size_range[0] ** 2, size_range[1] ** 2
    frac = np.where(ok, (nums - lo) / span, 0.0)
    out = np.sqrt(a0 + frac * (a1 - a0)).astype(np.float32)
    samples = [lo, (lo + hi) / 2, hi] if hi > lo else [lo]
    items = [
        {"label": label(v), "size": float(np.sqrt(a0 + (v - lo) / span * (a1 - a0)))}
        for v in samples
    ]
    return Encoding(values=out, legend={"title": title, "items": items})
