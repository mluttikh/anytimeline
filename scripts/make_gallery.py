"""Make the gallery of the user documentation: docs/gallery/*.py -> docs/user/gallery/.

    uv run python scripts/make_gallery.py   # also run by scripts/build_docs.py

Each example is a short script that makes ``plot``; its docstring's first line is its title
and the rest its description (Markdown). For each, this writes a page with the live plot and
its code, and a thumbnail in each theme (a picture drawn in Python, ``to_svg``); and the
gallery's page, a grid of the thumbnails, each linking to its page. The pages and thumbnails
are made each build, not kept in git. The order is the Gallery section's in zensical.toml,
which must list every example once.
"""

from __future__ import annotations

import ast
import html
import runpy
import shutil
import sys
import tomllib
from dataclasses import dataclass
from pathlib import Path

from anytimeline import Timeline

ROOT = Path(__file__).resolve().parent.parent
EXAMPLES = ROOT / "docs" / "gallery"
OUT = ROOT / "docs" / "user" / "gallery"
THUMB_WIDTH, THUMB_HEIGHT = 640, 400
"""The size the thumbnails are drawn at: the grid's 16:10 (shown smaller)."""

INTRO = """# Gallery

Plots that anytimeline makes, each with the code that makes it. Click one for the plot itself,
to pan, zoom and hover, and its code to copy. The data comes from
[`anytimeline.synthetic`](../reference/synthetic.md), so every example runs as it is.
The thumbnails follow the site's light or dark theme, as the plots do.
"""


@dataclass
class Example:
    name: str
    title: str
    description: str
    code: str  # without its docstring
    path: Path


def read(path: Path) -> Example:
    """An example: its title and description (the docstring) and its code."""
    source = path.read_text(encoding="utf-8")
    tree = ast.parse(source)
    doc = ast.get_docstring(tree)
    if not doc:
        raise SystemExit(f"{path}: an example starts with a docstring: its title, then a text")
    title, _, description = doc.partition("\n")
    first = tree.body[0]
    assert first.end_lineno is not None
    code = "\n".join(source.splitlines()[first.end_lineno :]).strip() + "\n"
    return Example(path.stem, title.strip(), description.strip(), code, path)


def nav_order() -> list[str]:
    """The examples' names in the order of the Gallery section of zensical.toml."""
    config = tomllib.loads((ROOT / "zensical.toml").read_text(encoding="utf-8"))
    for section in config["project"]["nav"]:
        if "Gallery" in section:
            names = []
            for item in section["Gallery"]:
                page = item if isinstance(item, str) else next(iter(item.values()))
                if page != "gallery/index.md":
                    names.append(Path(page).stem)
            return names
    raise SystemExit("zensical.toml: the nav has no Gallery section")


def examples() -> list[Example]:
    """Every example, in the nav's order; an example the nav leaves out (or a page it lists
    that has no example) stops the build."""
    found = {p.stem: p for p in sorted(EXAMPLES.glob("*.py"))}
    order = nav_order()
    if sorted(order) != sorted(found) or len(order) != len(set(order)):
        missing = sorted(set(found) - set(order))
        extra = sorted(set(order) - set(found))
        raise SystemExit(
            f"zensical.toml's Gallery and docs/gallery/ differ: not in the nav {missing}, "
            f"no example for {extra}"
        )
    return [read(found[name]) for name in order]


def make(example: Example) -> Timeline:
    """Run an example: its plot."""
    scope = runpy.run_path(str(example.path), run_name="__gallery__")
    plot = scope.get("plot")
    if not isinstance(plot, Timeline):
        raise SystemExit(f"{example.path}: an example makes a Timeline named `plot`")
    return plot


def thumbnails(example: Example, plot: Timeline) -> None:
    """The plot as a picture in the light and the dark theme (a plot with a theme of its own
    keeps it in both)."""
    for scheme in ("light", "dark"):
        theme = plot.theme.replace(base=scheme) if plot.theme.base == "auto" else None
        svg = plot.to_svg(width=THUMB_WIDTH, height=THUMB_HEIGHT, theme=theme)
        (OUT / "thumbs" / f"{example.name}-{scheme}.svg").write_text(svg, encoding="utf-8")


def page(example: Example) -> str:
    """An example's page: its title and description, the plot, and the code below it."""
    return (
        f"# {example.title}\n\n{example.description}\n\n"
        '```python exec="on" source="below" html="true"\n'
        f"{example.code}"
        "print(plot._embed_html())  # markdown-exec: hide\n"
        "```\n"
    )


def index(items: list[Example]) -> str:
    """The gallery's page: a grid of thumbnails, each a link to its page."""
    cards = []
    for e in items:
        alt = html.escape(e.title, quote=True)
        cards.append(
            f"[![{alt}](thumbs/{e.name}-light.svg#only-light){{ loading=lazy }}"
            f"![{alt}](thumbs/{e.name}-dark.svg#only-dark){{ loading=lazy }}"
            f"<span>{html.escape(e.title)}</span>]({e.name}.md)\n"
        )
    return INTRO + '\n<div class="atl-gallery" markdown>\n\n' + "\n".join(cards) + "\n</div>\n"


def main() -> None:
    items = examples()
    if OUT.exists():
        shutil.rmtree(OUT)
    (OUT / "thumbs").mkdir(parents=True)
    for e in items:
        plot = make(e)
        thumbnails(e, plot)
        (OUT / f"{e.name}.md").write_text(page(e), encoding="utf-8")
    (OUT / "index.md").write_text(index(items), encoding="utf-8")
    print(f"gallery: {len(items)} examples in {OUT.relative_to(ROOT)}", file=sys.stderr)


if __name__ == "__main__":
    main()
