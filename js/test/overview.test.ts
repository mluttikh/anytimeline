import { describe, expect, it } from "vitest";
import { edgeSpan, MIN_WINDOW_PX } from "../src/core/overview";

describe("an edge of the overview strip's window", () => {
  const per = 10; // units per px of the strip
  const m = MIN_WINDOW_PX * per; // the span of the narrowest window drawn

  it("follows the pointer where the window is as wide as drawn or wider", () => {
    expect(edgeSpan(400, 30, per)).toBeCloseTo(700);
    expect(edgeSpan(400, -20, per)).toBeCloseTo(200);
    expect(edgeSpan(m, 5, per)).toBeCloseTo(m + 50);
  });

  it("zooms by steps where the view is narrower: e per MIN_WINDOW_PX px", () => {
    expect(edgeSpan(m / 100, MIN_WINDOW_PX, per)).toBeCloseTo((m / 100) * Math.E);
    expect(edgeSpan(m / 100, -MIN_WINDOW_PX, per)).toBeCloseTo(m / 100 / Math.E);
    // a px changes a tiny view by a few percent, not by the strip's px (a thousand views)
    expect(edgeSpan(1, 1, per)).toBeLessThan(1.1);
  });

  it("is one motion: no jump where the two meet, and a drag back returns", () => {
    for (const span of [m / 1000, m / 3, m * 0.99, m, m * 1.01, m * 7]) {
      for (const grow of [-40, -3, 0.5, 3, 40]) expect(edgeSpan(edgeSpan(span, grow, per), -grow, per)).toBeCloseTo(span, 6);
    }
    expect(edgeSpan(m * 0.999, 0.01, per)).toBeCloseTo(edgeSpan(m * 1.001, -0.01, per), 0);
  });
});
