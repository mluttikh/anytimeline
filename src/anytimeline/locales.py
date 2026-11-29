"""Axis(locale=...): month and day names and the order of a date's parts in another
language, from Babel (``pip install 'anytimeline[locale]'``).

The names and patterns are resolved here, once, and sent in the spec (``time.axis.locale``):
the browser's axis (``time.ts``) and the pictures' (``axis.py``) write labels from the same
data, so a saved page and a picture read as the notebook does. Patterns are CLDR's
(``"d MMM y"``), turned into the axis' own strftime codes (``"%-d %b %Y"``).
"""

from __future__ import annotations

import contextlib
import functools
import re
from collections.abc import Generator
from typing import Any

# CLDR skeletons for the labels the axis writes itself (``calendarLabel`` and the context row)
_SKELETONS = {"month_day": "MMMd", "day": "yMMMEd", "month": "yMMMM", "date": "yMMMd"}

# a CLDR field (a run of one letter) and the strftime code it becomes, by the run's length
_FIELDS: dict[str, dict[int, str]] = {
    "y": {1: "%Y", 2: "%y", 3: "%Y", 4: "%Y"},
    "M": {1: "%-m", 2: "%m", 3: "%b", 4: "%B", 5: "%b"},
    "L": {1: "%-m", 2: "%m", 3: "%Ob", 4: "%OB", 5: "%Ob"},
    "d": {1: "%-d", 2: "%d"},
    "E": {1: "%a", 2: "%a", 3: "%a", 4: "%A", 5: "%a", 6: "%a"},
    "c": {1: "%a", 2: "%a", 3: "%a", 4: "%A", 5: "%a", 6: "%a"},
    "e": {3: "%a", 4: "%A", 5: "%a", 6: "%a"},
    "H": {1: "%-H", 2: "%H"},
    "h": {1: "%-I", 2: "%I"},
    "a": {1: "%p", 2: "%p", 3: "%p"},
    "m": {1: "%M", 2: "%M"},
    "s": {1: "%S", 2: "%S"},
}
_TOKEN = re.compile(r"'((?:[^']|'')*)'|([A-Za-z])\2*|([^A-Za-z']+)")


def cldr_to_strftime(pattern: str) -> str:
    """A CLDR date pattern (``"E d MMM y"``) as the axis' strftime codes (``"%a %-d %b %Y"``).
    Quoted text stays as written; a field the axis has no code for (an era, a quarter) is
    left out, with the space or punctuation after it."""
    out: list[str] = []
    skip = False
    for m in _TOKEN.finditer(pattern):
        quoted, _, text = m.groups()
        if quoted is not None:
            out.append("'" if quoted == "" else quoted.replace("''", "'").replace("%", "%%"))
            skip = False
        elif text is not None:
            if not skip:
                out.append(text.replace("%", "%%"))
            skip = False
        else:
            run = m.group(0)
            code = _FIELDS.get(run[0], {}).get(min(len(run), 6))
            if code is None:
                skip = True
            else:
                out.append(code)
                skip = False
    return "".join(out).strip()


@functools.cache
def locale_spec(name: str) -> dict[str, Any]:
    """What the axis needs of a locale (``time.axis.locale``): its names (months from
    January, weekdays from Sunday) and the patterns of the labels it writes itself.

    Raises:
        ImportError: Babel is not installed.
        ValueError: Babel does not know the locale.
    """
    try:
        from babel import Locale, UnknownLocaleError
    except ImportError as err:  # pragma: no cover (babel is a dev dependency)
        raise ImportError(
            "Axis(locale=...) needs Babel for the names of months and days: "
            "pip install 'anytimeline[locale]'"
        ) from err
    with _fresh_babel_data():
        try:
            loc = Locale.parse(name.replace("-", "_"))
        except (UnknownLocaleError, ValueError) as err:
            raise ValueError(f"Axis' locale {name!r} is not one Babel knows") from err
        return _resolve(loc)


@contextlib.contextmanager
def _fresh_babel_data() -> Generator[None]:
    """Babel's locale data loaded afresh, and its cache put back after.

    Babel (2.18) shares a parent's nested tables between the locales that inherit them,
    and resolving an alias writes the result into that shared table: after Japanese, the
    stand-alone month names of fr-CA are Japanese. Loading our locales into an empty cache
    keeps their tables to themselves, and leaves Babel's own as it was."""
    from babel import localedata

    cache, lock = getattr(localedata, "_cache", None), getattr(localedata, "_cache_lock", None)
    if not isinstance(cache, dict) or lock is None:
        yield
        return
    with lock:
        saved = dict(cache)
        cache.clear()
        try:
            yield
        finally:
            cache.clear()
            cache.update(saved)


def _resolve(loc: Any) -> dict[str, Any]:
    """``locale_spec`` of a Babel ``Locale``."""

    def names(kind: str, context: str, width: str) -> list[str]:
        table = (loc.months if kind == "months" else loc.days)[context][width]
        if kind == "months":
            return [str(table[i]) for i in range(1, 13)]
        return [str(table[(i + 6) % 7]) for i in range(7)]  # Babel's 0 is Monday

    patterns = {
        k: cldr_to_strftime(loc.datetime_skeletons[s].pattern) for k, s in _SKELETONS.items()
    }
    # the context row at seconds: the date, then the time (always 24-hour, as the ticks)
    joined = str(loc.datetime_formats["medium"]).replace("{1}", "\0").replace("{0}", "\1")
    second = joined.replace("\0", patterns.pop("date")).replace("\1", "%H:%M:%S")
    periods = loc.day_periods["format"]["abbreviated"]
    return {
        "name": str(loc),
        "months": names("months", "format", "abbreviated"),
        "months_long": names("months", "format", "wide"),
        "months_standalone": names("months", "stand-alone", "abbreviated"),
        "months_standalone_long": names("months", "stand-alone", "wide"),
        "weekdays": names("days", "format", "abbreviated"),
        "weekdays_long": names("days", "format", "wide"),
        "am_pm": [str(periods.get("am", "AM")), str(periods.get("pm", "PM"))],
        **patterns,
        "second": second,
    }
