import { describe, expect, it } from "vitest";
import { glidePath } from "../src/core/motion";

describe("glidePath", () => {
  it("starts and ends at the two views", () => {
    const from = { left: 0, span: 100, scrollY: 0 };
    const to = { left: 40, span: 10, scrollY: 60 };
    const path = glidePath(from, to);
    for (const [e, want] of [
      [0, from],
      [1, to],
    ] as const) {
      const at = path(e);
      expect(at.left).toBeCloseTo(want.left, 9);
      expect(at.span).toBeCloseTo(want.span, 9);
      expect(at.scrollY).toBeCloseTo(want.scrollY, 9);
    }
  });

  it("zooms by the same factor in each step, keeping the point that stays in place", () => {
    // zoom into 40..50 of 0..100: the point at 44.44 is at the same place on screen in both
    const path = glidePath({ left: 0, span: 100, scrollY: 0 }, { left: 40, span: 10, scrollY: 0 });
    const half = path(0.5);
    expect(half.span).toBeCloseTo(Math.sqrt(1000), 9); // halfway on a log scale
    const x = 400 / 9;
    for (const e of [0.1, 0.3, 0.7, 0.9]) {
      const at = path(e);
      expect((x - at.left) / at.span).toBeCloseTo(x / 100, 9);
    }
  });

  it("slides the middle when no point stays in place", () => {
    const path = glidePath({ left: 0, span: 10, scrollY: 0 }, { left: 100, span: 10, scrollY: 0 });
    const half = path(0.5);
    expect(half.span).toBeCloseTo(10, 9);
    expect(half.left + half.span / 2).toBeCloseTo(55, 9);
  });
});
