"""The scene: the plot's layers laid out together, as the spec the browser draws and the
buffers it asks for.

Every layer is read into a record when it is added (``layers.<kind>.build``); ``make``
lays them all out each time the plot changes: one time base for all, the lanes (and groups,
and a tree), each layer's marks in the browser's order, and the order of every instant of
every layer (the Order scale).
"""

from __future__ import annotations

import dataclasses
import time
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from typing import Any

import numpy as np

from anytimeline import grouping
from anytimeline import levels as lv
from anytimeline import shade as shading
from anytimeline.codec import Encoded, encode
from anytimeline.lanes import LaneSort
from anytimeline.layers import events as ev
from anytimeline.layers import intervals as iv
from anytimeline.layers import values as vl
from anytimeline.layers.common import lexsort
from anytimeline.styling import Encoding, color_numbers
from anytimeline.timebase import TimeBase, Times, time_base

Record = ev.EventsRecord | iv.IntervalsRecord | vl.ValuesRecord
Layout = ev.Layout | iv.Layout | vl.Layout


@dataclass
class Detail:
    """A layer sent as levels: what Python needs to cut its windows."""

    record: ev.EventsRecord
    layout: ev.Layout
    x: dict[str, np.ndarray]  # each mark's position per scale ("time", "order")
    grids: dict[str, lv.Grid]
    look: lv.Look


@dataclass
class ValueDetail:
    """A values layer sent as levels: what Python needs to cut its windows."""

    record: vl.ValuesRecord
    layout: vl.Layout
    grid: lv.Grid


@dataclass
class BarDetail:
    """An intervals layer sent as levels: what Python needs to cut its windows."""

    record: iv.IntervalsRecord
    bars: iv.Bars
    rank: np.ndarray  # (n, 2): each bar's start and end in the order
    x: dict[str, tuple[np.ndarray, np.ndarray]]  # each bar's ends per scale
    grids: dict[str, lv.Grid]
    unit_ns: int


@dataclass
class Scene:
    """The plot as the browser gets it, and what Python needs to answer it (a box's rows,
    a window)."""

    spec: dict[str, Any]
    buffers: dict[str, bytes]  # by content id
    base: TimeBase | None
    laid: dict[str, Layout]
    ranks: dict[str, np.ndarray]  # per layer: each mark's place(s) in the order
    detail: dict[str, Detail | ValueDetail | BarDetail] = dataclasses.field(default_factory=dict)
    sequence: np.ndarray | None = None  # every instant's time, in the order
    order: np.ndarray | None = None  # the same for every plot, levels or not (notes)

    def full_bytes(self) -> int:
        """About how many bytes the layers sent as levels take with every event (the order's
        times included)."""
        total = 8 * (len(self.sequence) if self.sequence is not None else 0)
        for d in self.detail.values():
            if isinstance(d, ValueDetail):
                total += 12 * len(d.layout.samples.time)
                continue
            if isinstance(d, BarDetail):
                b = d.bars
                total += len(b.lo) * (46 + (4 if b.rgba is not None else 0))
                total += sum(len(t) for t in b.text) if b.text else 0
                continue
            m = d.layout.marks
            per = 16 + sum(4 for a in (m.rgba, m.size, m.importance) if a is not None)
            per += 1 if m.symbol is not None else 0
            total += per * len(m.primary) + (sum(len(t) for t in m.text) if m.text else 0)
        return total

    def window(
        self, name: str, scale: str, a: float, b: float, k: int | None
    ) -> tuple[dict[str, Any], list[Encoded]]:
        """A window of a layer sent as levels: its marks from ``a`` to ``b`` (positions on
        ``scale``), or with ``k`` its bins of level ``k`` there; at most WINDOW_MARKS (a
        wider range is cut to its middle). The answer says the range it covers, and has the
        exact times of the order there (``sequence``: from rank ``offset``)."""
        d = self.detail[name]
        if isinstance(d, ValueDetail):
            return _value_window(d, a, b, k)
        if isinstance(d, BarDetail):
            answer, buffers = _bar_window(d, scale, a, b, k)
            self._sequence_slice(answer, buffers, scale, *answer["range"])
            return answer, buffers
        x = d.x[scale]
        lay = d.layout
        starts = np.searchsorted(lay.marks.lane, np.arange(lay.n_lanes + 1), side="left")
        count = lv.count_in(x, starts)
        a, b = lv.fit_range(count, a, b, lv.WINDOW_MARKS)
        rows = lv.window_rows(x, starts, a, b)
        if k is None:
            spec, buffers = ev.encode_marks(
                d.record, lay.marks, lay.n_lanes, rows, has_time=self.base is not None
            )
            instants = len(self.sequence) if self.sequence is not None else 0
            rank = encode(self.ranks[name][rows, 0], "float32" if instants < 2**24 else "float64")
            for enc, key in ((rank, "rank"), (encode(rows, "uint32"), "index")):
                buffers.append(enc)
                spec[key] = enc.descriptor
        else:
            bins = lv.bin_marks(
                x[rows],
                lay.marks.lane[rows],
                lay.n_lanes,
                d.grids[scale],
                k,
                importance=_take(lay.marks.importance, rows),
                codes=_take(d.look.codes, rows),
                n_codes=d.look.n_codes,
                numbers=_take(d.look.numbers, rows),
            )
            spec, buffers = lv.encode_bins(bins, d.grids[scale], d.look, rows=rows, window=(a, b))
        answer: dict[str, Any] = {"spec": spec, "range": [a, b], "scale": scale, "k": k}
        if len(rows):
            self._sequence_slice(answer, buffers, scale, a, b)
        return answer, buffers

    def _sequence_slice(
        self, answer: dict[str, Any], buffers: list[Encoded], scale: str, a: float, b: float
    ) -> None:
        """Put in a window's answer the exact times of the order from ``a`` to ``b``."""
        if self.sequence is not None:
            if scale == "order":
                r0, r1 = int(np.floor(a + 0.5)), int(np.ceil(b + 0.5))
            else:
                r0 = int(np.searchsorted(self.sequence, a, "left"))
                r1 = int(np.searchsorted(self.sequence, b, "right"))
            r0, r1 = max(0, r0 - 1), min(len(self.sequence), r1 + 1)
            if r1 - r0 <= 2 * lv.WINDOW_MARKS:
                enc = encode(self.sequence[r0:r1], "float64")
                buffers.append(enc)
                answer["sequence"] = {"times": enc.descriptor, "offset": r0}


def _value_window(
    d: ValueDetail, a: float, b: float, k: int | None
) -> tuple[dict[str, Any], list[Encoded]]:
    """A window of a values layer sent as levels (times ``a`` to ``b``): its samples there
    when at most RAW_MARKS, else (``k``) those that draw them at level ``k``, and the answer
    says which (``k`` None: every sample)."""
    s = d.layout.samples
    count = lv.count_in(s.time, s.run_starts)
    a, b = lv.fit_range(count, a, b, lv.WINDOW_MARKS)
    rows = vl.window_rows(s, a, b)
    if k is not None and len(rows) > lv.RAW_MARKS:
        rows = vl.m4(s, rows, d.grid, k)
    else:
        k = None
    spec, buffers = vl.encode_samples(d.record, s, rows)
    if k is not None:
        spec["k"] = k
    return {"spec": spec, "range": [a, b], "scale": "time", "k": k}, buffers


def _bar_window(
    d: BarDetail, scale: str, a: float, b: float, k: int | None
) -> tuple[dict[str, Any], list[Encoded]]:
    """A window of an intervals layer sent as levels (``a`` to ``b`` on ``scale``): the bars
    that reach into it when at most RAW_MARKS, else (``k``) those of level ``k`` there; the
    answer says which (``k`` None: every bar)."""
    x_lo, x_hi = d.x[scale]
    bars = d.bars
    count = lv.count_in(x_lo, bars.lane_starts)
    a, b = lv.fit_range(count, a, b, lv.WINDOW_MARKS)
    rows = iv.window_rows(x_lo, x_hi, bars.lane_starts, a, b)
    merged = None
    if k is not None and len(rows) > lv.RAW_MARKS:
        grid = d.grids[scale]
        rows, merged = iv.merge(bars, d.rank, x_lo, x_hi, rows, grid.width(k), grid.x0)
    else:
        k = None
    spec, buffers = iv.encode_bars(
        d.record, bars, rows, unit_ns=d.unit_ns, merged=merged, rank=d.rank
    )
    if k is not None:
        spec["k"] = k
    return {"spec": spec, "range": [a, b], "scale": scale, "k": k}, buffers


def _take(values: np.ndarray | None, rows: np.ndarray) -> np.ndarray | None:
    return values[rows] if values is not None else None


def hideable(rec: Record) -> bool:
    """Whether the categories of a layer's colors can be hidden (in the browser, by each
    mark's category): colored by categories."""
    legend = rec.color.legend
    return legend is not None and legend.get("kind") == "categories" and "codes" in rec.color.extra


def ranged(rec: Record) -> bool:
    """Whether a range of a layer's colors can be shown (``Timeline.shown``; in the browser,
    by each mark's number): colored by numbers."""
    legend = rec.color.legend
    return (
        legend is not None and legend.get("kind") == "continuous" and "numbers" in rec.color.extra
    )


def kept(
    rec: Record,
    hidden: Mapping[str, Sequence[str]],
    shown: Mapping[str, Sequence[float]] | None = None,
) -> np.ndarray | None:
    """Per row of ``rec.rows``: whether it is drawn, not of a hidden category (``hidden``) nor
    outside a range shown (``shown``); None: all are."""
    legend = rec.color.legend
    if legend is None:
        return None
    if hideable(rec):
        labels = set(hidden.get(legend["title"], ()))
        gone = [i for i, name in enumerate(rec.color.extra["names"]) if name in labels]
        if not gone:
            return None
        keep = ~np.isin(rec.color.extra["codes"], gone)
    elif ranged(rec) and legend["title"] in (shown or {}):
        lo, hi = (shown or {})[legend["title"]]
        nums = rec.color.extra["numbers"]
        keep = (nums >= lo) & (nums <= hi)  # (NaN, missing: outside)
    else:
        return None
    return None if keep.all() else keep


def relaid(rec: Record) -> bool:
    """Whether hiding a category lays the layer out again in Python: a layer sent as levels
    whose windows Python serves (a bin mixes categories; its levels are made again from the
    rows shown). Others hide in the browser, and a tree of bars never is (its tree and critical
    path are of all its bars)."""
    return getattr(rec, "nesting", None) is None and getattr(rec, "tree", None) is None


def shown_rows(
    rec: Record,
    hidden: Mapping[str, Sequence[str]],
    shown: Mapping[str, Sequence[float]] | None = None,
) -> np.ndarray | None:
    """The positions (in ``rec.rows``) of the rows that are drawn, or None: all of them."""
    keep = kept(rec, hidden, shown)
    return None if keep is None else np.flatnonzero(keep)


def subset(rec: Record, keep: np.ndarray) -> Record:
    """A copy of a record with only the rows at positions ``keep`` (each keeps its table row;
    the legend still lists every category)."""
    n = len(rec.rows)
    where = np.full(n, -1, dtype=np.int64)
    where[keep] = np.arange(len(keep))

    def take(value: Any) -> Any:
        if isinstance(value, np.ndarray) and value.ndim >= 1 and len(value) == n:
            return value[keep]
        if isinstance(value, Times):
            return value.take(keep)
        if isinstance(value, list) and len(value) == n:
            return [value[i] for i in keep.tolist()]
        if isinstance(value, dict) and all(isinstance(v, np.ndarray) for v in value.values()):
            return {k: take(v) for k, v in value.items()}
        if isinstance(value, Encoding):
            extra = {k: take(v) if k in ("codes", "numbers") else v for k, v in value.extra.items()}
            return dataclasses.replace(value, values=take(value.values), extra=extra)
        return value

    changes = {
        f.name: take(getattr(rec, f.name))
        for f in dataclasses.fields(rec)
        if f.name not in ("perm", "links")
    }
    links = getattr(rec, "links", None)
    if links is not None and len(links):
        pairs = where[links]
        changes["links"] = pairs[(pairs >= 0).all(axis=1)]
    return dataclasses.replace(rec, **changes)


def _labeled(
    plan: grouping.LanePlan, records: Sequence[Any], label: Callable[[str, int], str]
) -> list[str]:
    """Each lane's name from ``label`` of the first row on it, in the layers' order; a lane
    with no row (a group's header) keeps its name."""
    tree_ids = set()
    for r in records:
        if isinstance(r, iv.IntervalsRecord) and r.tree is not None:
            tree_ids = set(r.lanes.tolist())
    left = set(plan.keys)
    first: dict[Any, tuple[str, int]] = {}
    for r in records:
        keys = grouping.row_keys(r.lanes, r.lane_groups, tree_ids)
        for key, row in zip(keys.tolist(), r.rows.tolist(), strict=True):
            if key in left:
                first[key] = (r.name, int(row))
                left.discard(key)
                if not left:
                    break
        if not left:
            break
    return [
        label(*first[k]) if k in first else n for k, n in zip(plan.keys, plan.names, strict=True)
    ]


def make(
    layers: Mapping[str, Record],
    *,
    align: str,
    timezone: str | None,
    lane_order: Sequence[Any] | None,
    sort: LaneSort | None,
    group_order: Sequence[Any] | None,
    lane_names: bool,
    hidden: Mapping[str, Sequence[str]] | None = None,
    shown: Mapping[str, Sequence[float]] | None = None,
    levels: bool = True,
    windows: bool = True,
    lane_label: Callable[[str, int], str] | None = None,
    skip: Any = None,
    fold: str | None = None,
) -> Scene:
    """Lay the layers out together. Raises ValueError for layers that do not fit together
    (times and no times; two trees); the layers are unchanged
    then, except their ``perm``, which is set only when it all fits.

    ``hidden``: a color column → categories not drawn, ``shown``: a color column → the range
    of its numbers drawn (the axis and the lanes are those of all the rows); ``levels``: send
    layers of more than LEVELS_FROM events as levels (False: every mark); ``windows``: and
    say that Python serves their windows (False: a page; levels only); ``lane_label``: a
    lane's name from the first row on it (a layer's name and its table row; Lanes.label);
    ``skip``: stretches taken out of the axis (``skip=``) between the first and last time;
    ``fold``: ``"day"``, each day over one 24-hour axis (``fold=``)."""
    originals = list(layers.values())
    if fold is not None and align == "start":
        raise ValueError("fold= and align='start' both move times: use one")
    if fold is not None and skip is not None:
        raise ValueError("fold= and skip= do not go together: a folded day has no stretches")
    # align="start": each group's times from its start; fold: from its day's midnight
    # (copies; the layers keep theirs)
    if fold is not None:
        records = grouping.fold(originals, timezone, fold) if originals else originals
    elif align == "start":
        records = grouping.shift_to_start(originals)
    else:
        records = originals
    timed = [r for r in records if r.time_columns]
    if timed and len(timed) != len(records):
        raise ValueError("all layers need times, or none (order only)")
    columns = [c for r in timed for c in r.time_columns]
    base = time_base(columns, timezone=timezone) if timed else None
    if base is not None and skip is not None:
        plain = [base.plain_ticks(c)[c.valid] for c in columns if c.valid.any()]
        if plain:
            lo = min(float(t.min()) for t in plain)
            hi = max(float(t.max()) for t in plain)
            base = base.skipping(shading.skipped(skip, base, lo, hi))
    last = (
        max(
            (float(base.ticks(c)[c.valid].max()) for c in columns if c.valid.any()),
            default=0.0,
        )
        if base is not None
        else 0.0
    )
    primary = []
    for r in records:
        if isinstance(r, iv.IntervalsRecord):
            primary.append(base.ticks(r.starts) if base is not None else np.zeros(len(r.rows)))
        elif base is not None and r.times is not None:
            primary.append(base.ticks(r.times))
        elif isinstance(r, ev.EventsRecord) and r.order is not None:
            primary.append(r.order)
        else:
            primary.append(np.zeros(len(r.rows)))
    trees = [r for r in records if isinstance(r, iv.IntervalsRecord) and r.tree is not None]
    if len(trees) > 1:
        raise ValueError(
            f"one layer with parent= per plot; {trees[0].name!r} and {trees[1].name!r} "
            "both have one"
        )
    tree = trees[0] if trees else None
    lane_plan = grouping.plan(
        records,
        primary,
        tree_record=tree,
        lane_order_=list(lane_order) if lane_order is not None else None,
        sort=sort,
        group_order=list(group_order) if group_order is not None else None,
    )
    labels = _labeled(lane_plan, records, lane_label) if lane_label is not None else None
    if labels is not None:  # (names on one line: tooltips, find, the lane menu)
        lane_plan = dataclasses.replace(lane_plan, names=[" ".join(n.split()) for n in labels])
    index = {k: i for i, k in enumerate(lane_plan.keys)}
    tree_ids = set(tree.lanes.tolist()) if tree is not None else set()
    # the layouts place rows by their lane key: (group, lane) for grouped layers
    records = [
        dataclasses.replace(r, lanes=grouping.row_keys(r.lanes, r.lane_groups, tree_ids))
        if r.lane_groups is not None
        else r
        for r in records
    ]
    leveled = {
        r.name
        for r in records
        if levels
        and len(r.rows) > lv.LEVELS_FROM
        and (
            (isinstance(r, ev.EventsRecord) and r.labels != "stems")
            or isinstance(r, vl.ValuesRecord)
            or (isinstance(r, iv.IntervalsRecord) and r.tree is None)
        )
    }
    # hidden categories of a layer sent as levels, with Python there: laid out from the rows
    # it draws, so its bins count only those (the lanes above, and the time axis below, are
    # those of all its rows). Other layers, and pages, hide in the browser.
    kept = [
        shown_rows(r, hidden or {}, shown) if windows and r.name in leveled and relaid(r) else None
        for r in records
    ]
    records = [r if k is None else subset(r, k) for r, k in zip(records, kept, strict=True)]
    laid: dict[str, Layout] = {
        r.name: iv.layout(r, base, index, last, leveled=r.name in leveled)
        if isinstance(r, iv.IntervalsRecord)
        else vl.layout(r, base, index, leveled=r.name in leveled)
        if isinstance(r, vl.ValuesRecord)
        else ev.layout(r, base, index, leveled=r.name in leveled)
        for r in records
    }
    buffers: list[Encoded] = [b for lay in laid.values() for b in lay.buffers]
    # (events and bars sent as levels make the order coarse; samples take no place in it)
    instants_leveled = {n for n in leveled if not isinstance(laid[n], vl.Layout)}
    ranks, sequence, extent, seq_times = _order(laid, buffers, instants_leveled, base)
    # samples (values layers) take no place in the order, but the time axis covers them
    spans = [lay.extent for lay in laid.values() if isinstance(lay, vl.Layout) and lay.extent]
    if spans:
        lows = [a for a, _ in spans] + ([extent[0]] if sequence else [])
        highs = [b for _, b in spans] + ([extent[1]] if sequence else [])
        extent = (min(lows), max(highs))
    # states take their changes' places only, but the axis runs to an end= given them
    ends = [
        float(lay.hi.max())
        for lay in laid.values()
        if getattr(lay, "following", None) is not None and len(lay.hi)
    ]
    if ends and base is not None:
        extent = (extent[0], max(extent[1], *ends))
    # bars' plans (baseline_start=, baseline_end=, deadline=): the axis runs to them too
    planned = [
        t[np.isfinite(t)]
        for lay in laid.values()
        if (bars := getattr(lay, "bars", None)) is not None
        for t in (bars.baseline, bars.deadline)
        if t is not None
    ]
    planned = [t for t in planned if len(t)]
    if planned:
        extent = (
            min(extent[0], *(float(t.min()) for t in planned)),
            max(extent[1], *(float(t.max()) for t in planned)),
        )

    if base is not None:
        if any(k is not None for k in kept):  # the axis of all the rows, hidden or not
            first = [float(base.ticks(c)[c.valid].min()) for c in columns if c.valid.any()]
            extent = (min([extent[0], *first]), max(extent[1], last))
        if fold is not None:  # the whole day, 00:00 to 24:00
            day = (base.to_ticks(np.timedelta64(0, "ns")), base.to_ticks(np.timedelta64(1, "D")))
            extent = (min(extent[0], day[0]), max(extent[1], day[1]))
        time_spec = base.spec(extent)
        if fold is not None:
            time_spec["fold"] = fold
    else:
        time_spec = {
            "kind": "order" if records else "number",
            "unit": "",
            "origin_ns": "0",
            "origin": 0.0,
            "timezone": "UTC",
            "extent": list(extent),
        }
    spec = {
        "version": 1,
        "time": time_spec,
        "lanes": {
            "names": lane_plan.names,
            "title": lane_plan.title,
            "tree": lane_plan.tree,
            "show_names": lane_names,
            # Lanes.label of more than one line: the lines the names' column draws (names:
            # the same on one line, for everything else that writes a lane's name)
            "labels": labels if labels and any("\n" in n for n in labels) else None,
        },
        "layers": [
            _legend_marked(lay.spec, r) for lay, r in zip(laid.values(), records, strict=True)
        ],
        "sequence": sequence,
        "t": time.time(),
    }
    detail: dict[str, Detail | ValueDetail | BarDetail] = {}
    for r in records:
        if r.name in leveled and isinstance(r, iv.IntervalsRecord):
            lay = laid[r.name]
            assert isinstance(lay, iv.Layout)
            detail[r.name] = _bar_levels(r, lay, ranks[r.name], extent, len(seq_times),
                                         buffers, windows, base)  # fmt: skip
        if r.name in leveled and isinstance(r, vl.ValuesRecord):
            lay = laid[r.name]
            assert isinstance(lay, vl.Layout)
            detail[r.name] = _value_levels(r, lay, extent, buffers, windows)
        if r.name in leveled and isinstance(r, ev.EventsRecord):
            lay = laid[r.name]
            assert isinstance(lay, ev.Layout)
            detail[r.name] = _levels(r, lay, ranks[r.name][:, 0], extent, len(seq_times),
                                     buffers, windows)  # fmt: skip
    # the layers keep their order of rows (perm): selection and tooltips use it
    # (of a layer with hidden categories: the positions of its drawn rows among all its rows)
    for orig, rec, k in zip(originals, records, kept, strict=True):
        orig.perm = rec.perm if k is None else k[rec.perm]
    return Scene(
        spec, {b.id: b.data for b in buffers}, base, laid, ranks, detail,
        seq_times if instants_leveled else None, seq_times if len(seq_times) else None,
    )  # fmt: skip


def _legend_marked(spec: dict[str, Any], rec: Record) -> dict[str, Any]:
    """A layer's spec (the same dict: levels are added to it later), its legend saying whether
    its categories can be hidden (``hideable``). The legend is the record's: a copy is marked.
    (Which are hidden is ``Timeline.hidden``, which the browser has.)"""
    legend = spec.get("color", {}).get("legend")
    if not legend:
        return spec
    can = hideable(rec) if legend.get("kind") == "categories" else ranged(rec)
    spec["color"]["legend"] = {**legend, "hideable": can}
    return spec


def with_table_rows(
    spec: dict[str, Any], buffers: dict[str, bytes], records: Mapping[str, Any]
) -> tuple[dict[str, Any], dict[str, bytes]]:
    """A page's spec and buffers: with each mark's table row (``table_rows``) in the layers of
    marks, by which a page copies a measure as Python (``atl.start(row)``). A layer sent as
    levels has no marks of its own."""
    spec = {**spec, "layers": list(spec.get("layers", []))}
    buffers = dict(buffers)
    for k, ls in enumerate(spec["layers"]):
        rec = records.get(ls["name"])
        if ls["type"] == "values" or ls.get("levels") or rec is None or not len(rec.rows):
            continue
        rows = np.asarray(rec.rows)[rec.perm]
        enc = encode(rows, "uint32" if rows.max() < 2**32 else "float64")
        buffers[enc.id] = enc.data
        spec["layers"][k] = {**ls, "table_rows": enc.descriptor}
    return spec, buffers


def _levels(
    rec: ev.EventsRecord,
    lay: ev.Layout,
    rank: np.ndarray,
    extent: tuple[float, float],
    instants: int,
    buffers: list[Encoded],
    windows: bool,
) -> Detail:
    """Build an events layer's levels (Time and Order scales) into its spec."""
    marks = lay.marks
    color = rec.color
    look = lv.Look(
        rgba=marks.rgba,
        palette=color.extra.get("palette"),
        codes=color.extra["codes"][rec.perm] if "codes" in color.extra else None,
        numbers=n[rec.perm] if (n := color_numbers(color)) is not None else None,
        symbol=marks.symbol,
        size=marks.size,
    )
    x = {"time": marks.primary, "order": rank}
    grids = {"time": lv.Grid.over(extent), "order": lv.Grid.over((-0.5, instants - 0.5))}
    scales: dict[str, Any] = {}
    for scale, xs in x.items():
        made = lv.pyramid(
            xs, marks.lane, lay.n_lanes, grids[scale],
            importance=marks.importance, codes=look.codes, n_codes=look.n_codes,
            numbers=look.numbers,
        )  # fmt: skip
        out = []
        for bins in made:
            spec, encoded = lv.encode_bins(bins, grids[scale], look)
            buffers.extend(encoded)
            out.append(spec)
        scales[scale] = {**grids[scale].spec(), "levels": out}
    lay.spec["levels"] = {
        "total": len(marks.primary),
        "raw": lv.RAW_MARKS,
        "windows": windows,
        "categories": color.extra.get("names"),
        **scales,
    }
    return Detail(rec, lay, x, grids, look)


def _bar_levels(
    rec: iv.IntervalsRecord,
    lay: iv.Layout,
    rank: np.ndarray,
    extent: tuple[float, float],
    instants: int,
    buffers: list[Encoded],
    windows: bool,
    base: TimeBase | None,
) -> BarDetail:
    """Build an intervals layer's levels (Time and Order scales) into its spec: per level,
    its bars at least a bin long, and the others merged per lane and bin; from the
    coarsest down to the finest of at most LEVEL_BINS bars (and fewer than half the layer's)."""
    bars = lay.bars
    assert bars is not None
    unit_ns = iv.UNITS.get(base.unit, 1) if base is not None else 1
    x = {"time": (bars.lo, bars.hi), "order": (rank[:, 0], rank[:, 1])}
    grids = {"time": lv.Grid.over(extent), "order": lv.Grid.over((-0.5, instants - 0.5))}
    n = len(bars.lo)
    scales: dict[str, Any] = {}
    for scale, (x_lo, x_hi) in x.items():
        grid = grids[scale]
        every = np.arange(n)
        out = []
        k = 0
        while True:
            rows, merged = iv.merge(bars, rank, x_lo, x_hi, every, grid.width(k), grid.x0)
            count = len(rows) + len(merged)
            if out and (count > lv.LEVEL_BINS or count * 2 > n):
                break
            spec, encoded = iv.encode_bars(
                rec, bars, rows, unit_ns=unit_ns, merged=merged, rank=rank
            )
            buffers.extend(encoded)
            out.append({**spec, "k": k, "bin_width": grid.width(k)})
            k += 1
        scales[scale] = {**grid.spec(), "levels": out}
    lay.spec["levels"] = {
        "total": n,
        "raw": lv.RAW_MARKS,
        "windows": windows,
        **scales,
    }
    return BarDetail(rec, bars, rank, x, grids, unit_ns)


def _value_levels(
    rec: vl.ValuesRecord,
    lay: vl.Layout,
    extent: tuple[float, float],
    buffers: list[Encoded],
    windows: bool,
) -> ValueDetail:
    """Build a values layer's levels into its spec: per level, the samples that draw it at
    that level's bin width (M4), from the coarsest down to the finest of at most LEVEL_SAMPLES
    samples (and fewer than half the layer's)."""
    s = lay.samples
    grid = lv.Grid.over(extent)
    every = np.arange(len(s.time))
    out = []
    k = 0
    while True:
        rows = vl.m4(s, every, grid, k)
        if out and (len(rows) > lv.LEVEL_SAMPLES or len(rows) * 2 > len(every)):
            break
        spec, encoded = vl.encode_samples(rec, s, rows)
        buffers.extend(encoded)
        out.append({**spec, "k": k, "bin_width": grid.width(k)})
        if len(rows) * 4 > lv.LEVEL_SAMPLES:
            break
        k += 1
    lay.spec["levels"] = {
        "total": len(s.time),
        "raw": lv.RAW_MARKS,
        "windows": windows,
        **grid.spec(),
        "levels": out,
    }
    return ValueDetail(rec, lay, grid)


def _order(
    laid: Mapping[str, Layout], buffers: list[Encoded], leveled: set[str], base: TimeBase | None
) -> tuple[dict[str, np.ndarray], dict[str, Any] | None, tuple[float, float], np.ndarray]:
    """The order of every instant of every layer (events; the starts and ends of bars): each
    layer's ranks (also put in its spec; not for a layer sent as levels), the sequence of
    times (with levels: every ``step``-th, and its long gaps), their extent, and every
    instant's time. Gaps are elapsed time (with ``skip=``: positions mapped back to time)."""
    ranks: dict[str, np.ndarray] = {}
    parts = [
        (li, k, ticks, order)
        for li, lay in enumerate(laid.values())
        for k, (ticks, order) in enumerate(lay.instants)
    ]
    if not (parts and sum(len(p[2]) for p in parts)):
        for lay in laid.values():
            if isinstance(lay, vl.Layout):
                continue
            enc = encode(np.zeros(0), "float32")
            buffers.append(enc)
            lay.spec["rank"] = enc.descriptor
        return ranks, None, (0.0, 1.0), np.zeros(0)
    prim = np.concatenate([p[2] for p in parts])
    order = np.concatenate([p[3] for p in parts])
    which = np.concatenate([np.full(len(p[2]), i) for i, p in enumerate(parts)])
    idx = np.concatenate([np.arange(len(p[2])) for p in parts])
    perm = lexsort((idx, which, order, prim))
    rank = np.empty(len(perm), dtype=np.float64)
    rank[perm] = np.arange(len(perm))
    dtype = "float32" if len(perm) < 2**24 else "float64"
    start = 0
    comps: dict[int, list[np.ndarray]] = {}
    for li, _k, ticks, _order in parts:
        comps.setdefault(li, []).append(rank[start : start + len(ticks)])
        start += len(ticks)
    seq_times = prim[perm]
    for li, (name, lay) in enumerate(laid.items()):
        if isinstance(lay, vl.Layout):  # samples take no place in the order
            continue
        cols = comps.get(li, [np.zeros(0)])
        following = getattr(lay, "following", None)
        if following is not None and len(cols) == 1:
            # chained bars (states): each ends at its lane's next change; a lane's last
            # at its end time, or at the end of the order when it is still open
            start_rank = cols[0]
            last = np.searchsorted(seq_times, lay.hi, side="right") - 0.5
            cols = [start_rank, np.where(following >= 0, start_rank[following], last)]
        ranks[name] = np.stack(cols, axis=1)
        sent = ranks[name] if len(cols) > 1 else cols[0]
        if name in leveled:
            sent = sent[:0]
        enc = encode(sent, dtype, components=len(cols))
        buffers.append(enc)
        lay.spec["rank"] = enc.descriptor
    times = prim[perm]
    if leveled:
        coarse, step = lv.coarse_sequence(times)
        seq = encode(coarse, "float64")
        plain = base.unplace(times) if base is not None else times
        found = encode(lv.gaps(plain), "float64", components=2)
        buffers += [seq, found]
        sequence = {"times": seq.descriptor, "count": len(perm), "step": step,
                    "gaps": found.descriptor}  # fmt: skip
    else:
        seq = encode(times, "float64")
        buffers.append(seq)
        sequence = {"times": seq.descriptor, "count": len(perm)}
    return ranks, sequence, (float(prim.min()), float(prim.max())), times
