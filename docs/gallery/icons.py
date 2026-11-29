"""Icons for events

Deploys, warnings, people paged and flags as icons (`symbol="deploy"`, `"warning"`,
`"person"`, `"flag"`), so what happened reads without the legend."""

import numpy as np

from anytimeline import Timeline

rng = np.random.default_rng(2)
n = 40
kinds = rng.choice(["deploy", "warning", "page", "release"], n, p=[0.3, 0.35, 0.2, 0.15])
log = {
    "time": np.datetime64("2026-10-12T08:00", "s")
    + np.sort(rng.integers(0, 8 * 3600, n)).astype("timedelta64[s]"),
    "service": rng.choice(["checkout", "search", "accounts"], n),
    "kind": kinds,
}
plot = Timeline(title="What happened, by service", height=240)
plot.events(
    log,
    lane="service",
    color="kind",
    symbol="kind",
    symbols={"deploy": "deploy", "warning": "warning", "page": "person", "release": "flag"},
    size=14,
)
