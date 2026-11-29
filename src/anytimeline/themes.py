"""Themes: the plot's colors and font, from Python (``Timeline(theme=...)``).

A theme starts from a built-in one (``base``), each with a light and a dark set of colors,
and changes some of them::

    Timeline(theme="print")
    Timeline(theme=Theme(font="Inter", accent="#0b7285", grid=False))
    plot.theme = plot.theme.replace(band=False)

``scheme`` says which set: ``"auto"`` follows the notebook or page (light or dark), as the
plot did before themes; ``"light"`` and ``"dark"`` keep one. Colors you give apply to both
sets. The same theme draws the widget, saved pages, and pictures (``save_image``, SVG).
Data colors (palettes, a layer's ``color=``) are the layers'; the theme's accent colors marks
without a color.
"""

from __future__ import annotations

import dataclasses
import re
from dataclasses import dataclass
from typing import Any, Literal, get_args

from . import styling

ThemeName = Literal["auto", "light", "dark", "minimal", "print", "high-contrast"]
THEME_NAMES: tuple[str, ...] = get_args(ThemeName)
Scheme = Literal["auto", "light", "dark"]
SCHEMES: tuple[str, ...] = get_args(Scheme)

FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'
"""The plot's font when a theme names none (widget.css)."""

TOKENS = ("bg", "text", "muted", "grid", "band", "select", "accent", "over", "border")
"""The colors of a set, as widget.css names them (``--atl-bg`` ...)."""

LIGHT = {
    "bg": "#ffffff", "text": "#1b2430", "muted": "#5e6875", "grid": "#e6e9ed",
    "band": "#f7f8fa", "select": "#1b2430", "accent": "#2775d4", "over": "#e03131",
    "border": "#dde1e6",
}  # fmt: skip
"""The light colors of widget.css."""
DARK = {
    "bg": "#12171d", "text": "#e5e9ed", "muted": "#98a3af", "grid": "#252d37",
    "band": "#161c23", "select": "#e5e9ed", "accent": "#3987e5", "over": "#ff6b6b",
    "border": "#2b3440",
}  # fmt: skip
"""The dark colors of widget.css."""

_PRINT = {
    "bg": "#ffffff", "text": "#000000", "muted": "#3d3d3d", "grid": "#d4d4d4",
    "band": "#ffffff", "select": "#000000", "accent": "#1f5fbf", "over": "#c00000",
    "border": "#bdbdbd",
}  # fmt: skip
_HIGH_LIGHT = {
    "bg": "#ffffff", "text": "#000000", "muted": "#1f1f1f", "grid": "#767676",
    "band": "#ffffff", "select": "#000000", "accent": "#0047ab", "over": "#b00000",
    "border": "#000000",
}  # fmt: skip
_HIGH_DARK = {
    "bg": "#000000", "text": "#ffffff", "muted": "#e6e6e6", "grid": "#8c8c8c",
    "band": "#000000", "select": "#ffffff", "accent": "#6cb4ff", "over": "#ff7070",
    "border": "#ffffff",
}  # fmt: skip


def _without(colors: dict[str, str], *keys: str) -> dict[str, str]:
    """A set with these lines or bands off: drawn in the background color."""
    return {**colors, **dict.fromkeys(keys, colors["bg"])}


BASES: dict[str, tuple[Scheme, dict[str, str], dict[str, str]]] = {
    "auto": ("auto", LIGHT, DARK),
    "light": ("light", LIGHT, DARK),
    "dark": ("dark", LIGHT, DARK),
    # no grid, no lane bands: the data and the axis
    "minimal": ("auto", _without(LIGHT, "grid", "band"), _without(DARK, "grid", "band")),
    # black on white, no bands, a light grid: for paper and slides
    "print": ("light", _PRINT, _PRINT),
    # text at least 15:1, lines at least 4.5:1, no bands
    "high-contrast": ("auto", _HIGH_LIGHT, _HIGH_DARK),
}
"""Each built-in theme: its scheme, and its light and dark colors."""

_FONT_NAME = re.compile(r"^[\w\s\"',.-]+$")


def _color(value: Any, name: str) -> str:
    if not isinstance(value, str):
        raise TypeError(f"{name} must be a color such as '#0b7285', got {value!r}")
    try:
        return styling.hex_of(styling.rgba(value))
    except ValueError:
        raise ValueError(
            f"{name} must be a hex color such as '#0b7285' or a basic name, got {value!r}"
        ) from None


@dataclass(frozen=True)
class Theme:
    """The plot's colors and font: a built-in theme (``base``) with some of them changed.

    ```python
    import anytimeline as atl

    atl.Timeline(theme="print")
    atl.Timeline(theme=atl.Theme(base="minimal", font="Inter", accent="#0b7285"))
    plot.theme = plot.theme.replace(grid=False)
    ```

    Args:
        base: The theme to start from: ``"auto"`` (light or dark as the notebook or page
            is), ``"light"``, ``"dark"``, ``"minimal"`` (no grid lines and no lane bands),
            ``"print"`` (black on white, no bands) or ``"high-contrast"``.
        scheme: ``"light"`` or ``"dark"`` to keep one; ``"auto"`` to follow the notebook or
            page. None: the base's (``"print"`` is light, ``"dark"`` dark, the others auto).
        background: The plot's background color.
        text: The color of titles, lane names and labels.
        muted: The color of the axis, counts and secondary text.
        grid: The color of the time grid's lines, or False for none.
        band: The color of every other lane's band, or False for none.
        accent: The color of marks without a color of their own, focus rings and links.
        selection: The color of the ring around selected marks.
        font: A font family for all the plot's text, such as ``"Inter"`` (the reader's
            system font when it is not installed).

    Colors are hex colors (``"#0b7285"``) or basic names, and apply in light and dark alike:
    with ``scheme="auto"``, change the background and the text together with care.
    """

    base: ThemeName = "auto"
    scheme: Scheme | None = None
    background: str | None = None
    text: str | None = None
    muted: str | None = None
    grid: str | bool | None = None
    band: str | bool | None = None
    accent: str | None = None
    selection: str | None = None
    font: str | None = None

    def __post_init__(self) -> None:
        if self.base not in BASES:
            raise ValueError(f"base must be one of {list(BASES)}, got {self.base!r}")
        if self.scheme is not None and self.scheme not in SCHEMES:
            raise ValueError(f"scheme must be one of {list(SCHEMES)} or None, got {self.scheme!r}")
        for name in ("background", "text", "muted", "accent", "selection"):
            value = getattr(self, name)
            if value is not None:
                object.__setattr__(self, name, _color(value, name))
        for name in ("grid", "band"):
            value = getattr(self, name)
            if value is True:
                object.__setattr__(self, name, None)  # (the base's)
            elif value is not None and value is not False:
                object.__setattr__(self, name, _color(value, name))
        if self.font is not None:
            if not isinstance(self.font, str):
                raise TypeError(f"font must be a font family's name, got {self.font!r}")
            if not self.font.strip() or not _FONT_NAME.match(self.font):
                raise ValueError(f"font must be a font family's name, got {self.font!r}")

    def replace(self, **changes: Any) -> Theme:
        """This theme with some of its fields changed: ``theme.replace(grid=False)``."""
        return dataclasses.replace(self, **changes)

    @property
    def resolved_scheme(self) -> Scheme:
        """The scheme in effect: this theme's, else its base's."""
        return self.scheme or BASES[self.base][0]

    def colors(self, dark: bool) -> dict[str, str]:
        """The colors of the light or the dark set (``TOKENS``), as ``#rrggbb``."""
        _, light, dark_set = BASES[self.base]
        out = dict(dark_set if dark else light)
        given = {
            "bg": self.background,
            "text": self.text,
            "muted": self.muted,
            "accent": self.accent,
            "select": self.selection,
        }
        out.update({k: v for k, v in given.items() if v is not None})
        for key, value in (("grid", self.grid), ("band", self.band)):
            if value is False:
                out[key] = out["bg"]
            elif isinstance(value, str):
                out[key] = value
        return out

    @property
    def font_family(self) -> str:
        """The CSS font family: the theme's font, then the system's."""
        if not self.font:
            return FONT
        name = self.font.strip()
        if name[0] not in "\"'" and " " in name and "," not in name:
            name = f'"{name}"'
        return f"{name}, {FONT}"

    def to_spec(self) -> dict[str, Any]:
        """What the browser applies (``theme.ts``): the scheme, both sets, and the font."""
        return {
            "scheme": self.resolved_scheme,
            "light": self.colors(False),
            "dark": self.colors(True),
            "font": self.font_family,
        }


def theme_of(value: Any, name: str = "theme") -> Theme:
    """A setting's theme: a Theme, or the name of a built-in one."""
    if isinstance(value, Theme):
        return value
    if isinstance(value, str):
        if value not in BASES:
            raise ValueError(f"{name} must be one of {list(BASES)} or a Theme, got {value!r}")
        return Theme(base=value)
    raise TypeError(f"{name} must be a theme's name or a Theme, got {value!r}")
