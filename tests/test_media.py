"""Images of story boxes (image=): what is accepted, embedded and refused."""

from __future__ import annotations

import base64
import re
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np
import pytest

from anytimeline import Timeline, media, story

PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
)
SVG = b'<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><rect width="4"/></svg>'


def test_links_stay_and_files_and_bytes_are_embedded(tmp_path: Path) -> None:
    jpg = tmp_path / "photo.JPG"
    jpg.write_bytes(b"\xff\xd8\xff\xe0" + b"0" * 16)
    values = np.array(
        [
            "https://example.org/a.png",
            None,
            PNG,
            str(jpg),
            jpg,
            "",
            SVG,
            "https://example.org/a.png",
        ],
        dtype=object,
    )
    index, sources = media.sources(values, "img")
    assert index.tolist() == [0, media.NONE, 1, 2, 2, media.NONE, 3, 0]  # each once
    assert sources[0] == "https://example.org/a.png"
    assert sources[1].startswith("data:image/png;base64,")
    assert sources[2].startswith("data:image/jpeg;base64,")
    assert sources[3].startswith("data:image/svg+xml;base64,")
    assert media.source("data:image/gif;base64,R0lG") == "data:image/gif;base64,R0lG"


def test_what_is_no_image_is_refused(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="no image"):
        media.source("javascript:alert(1)")
    with pytest.raises(ValueError, match="no such image file"):
        media.source(str(tmp_path / "missing.png"))
    with pytest.raises(ValueError, match="no such image file"):  # a drive, not a link
        media.source("C:\\photos\\missing.png")
    text = tmp_path / "notes.txt"
    text.write_text("hi")
    with pytest.raises(ValueError, match="not an image"):
        media.source(text)
    with pytest.raises(ValueError, match="no PNG, JPEG"):
        media.source(b"hello")
    with pytest.raises(ValueError, match="at most 2 MB"):
        media.source(b"\x89PNG" + b"0" * media.MAX_BYTES)
    with pytest.raises(ValueError, match="row 1"):
        media.sources(np.array([PNG, "ftp://x/y.png"], dtype=object), "img")


def test_image_needs_stems() -> None:
    data = {"time": [0.0, 1.0], "t": ["a", "b"], "img": [PNG, None]}
    with pytest.raises(ValueError, match="stems=True"):
        Timeline().events(data, text="t", image="img")
    spec = Timeline().events(data, text="t", stems=True, image="img")._spec["layers"][0]
    assert spec["image"] is not None
    assert Timeline().events(data, text="t", stems=True)._spec["layers"][0]["image"] is None


def test_story_boxes_show_their_images_in_pictures() -> None:
    data = {
        "time": np.array(["2026-01-10", "2026-05-20", "2026-11-01"], dtype="datetime64[D]"),
        "title": ["Founded", "Series A", "1.0"],
        "picture": [PNG, None, "https://example.org/one.png?w=64&h=64"],
    }
    with_images = story(data, "{title}", image="picture", height=320).to_svg(width=900)
    hrefs = re.findall(
        r'<image x="[\d.]+" y="[\d.]+" width="([\d.]+)" height="([\d.]+)" href="([^"]+)"',
        with_images,
    )
    assert [h[2][:22] for h in hrefs] == ["data:image/png;base64,", "https://example.org/on"]
    assert all(w == h for w, h, _ in hrefs)  # squares, cropped (xMidYMid slice)
    root = ET.fromstring(with_images)  # well formed, the link's "&" escaped
    links = [el.get("href") for el in root.iter("{http://www.w3.org/2000/svg}image")]
    assert links[1] == "https://example.org/one.png?w=64&h=64"
    # every box as tall as an image (3 lines), and those with one wider by it
    plain = story(data, "{title}", height=320).to_svg(width=900)

    def boxes(svg: str) -> list[tuple[float, float]]:
        found = re.findall(
            r'<rect x="[\d.]+" y="[\d.]+" width="([\d.]+)" height="([\d.]+)" '
            r'fill="#[0-9a-f]+" rx="6" stroke',
            svg,
        )
        return [(float(w), float(h)) for w, h in found]

    a, b = boxes(with_images), boxes(plain)
    assert len(a) == len(b) == 3
    assert all(ha > hb for (_, ha), (_, hb) in zip(a, b, strict=True))
    assert a[0][0] > b[0][0]
    assert a[1][0] == b[1][0]  # no image: as wide as before
