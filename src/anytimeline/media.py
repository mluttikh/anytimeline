"""Images of events (``events(image=...)``, ``story(image=...)``): each row's image as a
source the browser and pictures can show. Links (http, https) and data URLs are kept as
they are; a file (a path) or bytes are read here and embedded as a data URL, so a page or a
notebook carries them and shows them offline."""

from __future__ import annotations

import base64
import os
import re
from pathlib import Path
from typing import Any

import numpy as np

from anytimeline.data import is_missing

NONE = 0xFFFFFFFF
"""An event without an image (its index into the sources)."""

MAX_BYTES = 2_000_000
"""The largest image embedded (a file or bytes): a thumbnail needs far less."""

TYPES = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
}
"""The image files embedded, by suffix."""

SCHEME = re.compile(r"[a-z][a-z0-9+.\-]+:")
"""A link's scheme (``javascript:``): two letters or more, as ``C:`` is a Windows drive."""


def sources(values: np.ndarray, column: str) -> tuple[np.ndarray, list[str]]:
    """Each row's index into a list of distinct sources (``NONE``: no image), and the list.
    Raises ValueError for a value that is no image (a file not found, another kind of link,
    a file too large)."""
    index = np.full(len(values), NONE, dtype=np.uint32)
    found: dict[Any, int] = {}
    out: list[str] = []
    missing = is_missing(values)
    for i, v in enumerate(values.tolist()):
        if missing[i] or (isinstance(v, str) and not v.strip()):
            continue
        key = v if isinstance(v, (str, bytes)) else os.fspath(v)
        if key not in found:
            found[key] = len(out)
            out.append(source(v, column, i))
        index[i] = found[key]
    return index, out


def source(value: Any, column: str = "image", row: int = 0) -> str:
    """One image as a source: a link or data URL as it is, a file or bytes embedded."""
    if isinstance(value, bytes):
        return _embed(value, _sniff(value), column, row)
    if isinstance(value, str):
        low = value.strip().lower()
        if low.startswith(("http://", "https://", "data:image/")):
            return value.strip()
        if SCHEME.match(low) and not Path(value).exists():
            # another kind of link (javascript:, file:, ...): never shown
            raise ValueError(
                f"{column}= row {row}: {value[:60]!r} is no image; give an http or https "
                "link, a data:image/ URL, a file or bytes"
            )
    if isinstance(value, (str, os.PathLike)):
        path = Path(value)
        if not path.is_file():
            raise ValueError(f"{column}= row {row}: no such image file: {str(value)[:120]!r}")
        kind = TYPES.get(path.suffix.lower())
        if kind is None:
            raise ValueError(
                f"{column}= row {row}: {path.name!r} is not an image this can show; "
                f"use one of {sorted(TYPES)}"
            )
        return _embed(path.read_bytes(), kind, column, row)
    raise ValueError(
        f"{column}= row {row}: {type(value).__name__} is no image; give a link, a file or bytes"
    )


def _sniff(data: bytes) -> str:
    """The type of image bytes, from their first bytes."""
    if data.startswith(b"\x89PNG"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"GIF8"):
        return "image/gif"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    head = data[:256].lstrip().lower()
    if head.startswith((b"<svg", b"<?xml")) and b"<svg" in data[:4096].lower():
        return "image/svg+xml"
    return ""


def _embed(data: bytes, kind: str, column: str, row: int) -> str:
    if not kind:
        raise ValueError(f"{column}= row {row}: bytes that are no PNG, JPEG, GIF, WebP or SVG")
    if len(data) > MAX_BYTES:
        raise ValueError(
            f"{column}= row {row}: an image of {len(data) / 1e6:.1f} MB; at most "
            f"{MAX_BYTES / 1e6:.0f} MB is embedded (a thumbnail is shown: make it smaller, "
            "or give a link)"
        )
    return f"data:{kind};base64,{base64.b64encode(data).decode('ascii')}"
