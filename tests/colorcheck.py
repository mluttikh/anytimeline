"""Color checks for palettes: WCAG contrast, OKLab distance and color-vision simulation.

The distance is Euclidean in OKLab, times 100 (ΔE). Colorblind vision is simulated with
the transforms of Machado, Oliveira and Fernandes (2009) at full severity, in linear RGB.
For categorical colors: 8 is a comfortable distance under simulation, 15 under normal
vision. The thresholds the tests use are in ``test_palette.py``.
"""

from __future__ import annotations

import math

MACHADO = {
    "protan": (
        (0.152286, 1.052583, -0.204868),
        (0.114503, 0.786281, 0.099216),
        (-0.003882, -0.048116, 1.051998),
    ),
    "deutan": (
        (0.367322, 0.860646, -0.227968),
        (0.280085, 0.672501, 0.047413),
        (-0.011820, 0.042940, 0.968881),
    ),
    "tritan": (
        (1.255528, -0.076749, -0.178779),
        (-0.078411, 0.930809, 0.147602),
        (0.004733, 0.691367, 0.303900),
    ),
}


def srgb(hex_color: str) -> tuple[float, float, float]:
    h = hex_color.lstrip("#")
    r, g, b = (int(h[i : i + 2], 16) / 255 for i in (0, 2, 4))
    return r, g, b


def linear(hex_color: str) -> tuple[float, float, float]:
    r, g, b = (c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb(hex_color))
    return r, g, b


def luminance(hex_color: str) -> float:
    r, g, b = linear(hex_color)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(a: str, b: str) -> float:
    """The WCAG contrast ratio of two colors (1 to 21)."""
    hi, lo = sorted((luminance(a), luminance(b)), reverse=True)
    return (hi + 0.05) / (lo + 0.05)


def _oklab(rgb: tuple[float, float, float]) -> tuple[float, float, float]:
    r, g, b = rgb
    l_ = math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
    m_ = math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
    s_ = math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
    return (
        0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_,
        1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_,
        0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_,
    )


def oklch(hex_color: str) -> tuple[float, float]:
    """OKLCH lightness and chroma."""
    lum, a, b = _oklab(linear(hex_color))
    return lum, math.hypot(a, b)


def _seen(hex_color: str, vision: str | None) -> tuple[float, float, float]:
    rgb = linear(hex_color)
    if vision is None:
        return rgb
    m = MACHADO[vision]
    r, g, b = (
        min(1.0, max(0.0, m[i][0] * rgb[0] + m[i][1] * rgb[1] + m[i][2] * rgb[2])) for i in range(3)
    )
    return r, g, b


def distance(a: str, b: str, vision: str | None = None) -> float:
    """ΔE (OKLab × 100) of two colors, as seen with ``vision`` (None: normal vision)."""
    p, q = _oklab(_seen(a, vision)), _oklab(_seen(b, vision))
    return 100 * math.dist(p, q)


def colorblind_distance(a: str, b: str) -> float:
    """The smaller ΔE of two colors under simulated protanopia and deuteranopia."""
    return min(distance(a, b, "protan"), distance(a, b, "deutan"))
