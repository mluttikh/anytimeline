"""A history with pictures

A story timeline with an image in each box (`image=`): files, bytes or links. Here small
SVG badges, embedded in the page."""

import numpy as np

from anytimeline import story


def badge(color: str, letter: str) -> bytes:
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="64" height="48">'
        f'<rect width="64" height="48" fill="{color}"/><text x="32" y="33" font-size="26" '
        f'text-anchor="middle" fill="white" font-family="sans-serif">{letter}</text></svg>'
    ).encode()


history = {
    "time": np.array(["2026-01-10", "2026-03-02", "2026-05-20", "2026-08-14", "2026-11-01"],
                     "datetime64[D]"),
    "title": ["Founded in a garage", "First customer", "Series A", "Office in Lisbon",
              "1.0 released"],
    "picture": [badge("#2a78d6", "G"), None, badge("#008300", "A"), badge("#eb6834", "L"),
                badge("#6250d6", "1")],
}  # fmt: skip
plot = story(history, "{time:%b %Y}\n{title}", image="picture", title="Company history", height=320)
