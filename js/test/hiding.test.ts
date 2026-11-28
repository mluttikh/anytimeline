import { describe, expect, it } from "vitest";
import { binDimmed, binHidden, dimmedAt, flagMarks, type Hide, hiddenAt, hides, noHide, setDim, setHide } from "../src/core/hiding";
import { FLAG_DIM, FLAG_HIDDEN, FLAG_SELECTED } from "../src/core/renderers/renderer";
import type { CategoryLegend, ContinuousLegend } from "../src/core/types";

const legend = (n: number): CategoryLegend => ({
  kind: "categories",
  title: "level",
  hideable: true,
  items: Array.from({ length: n }, (_, i) => ({ label: `c${i}`, color: "#000000" })),
});

describe("hidden categories", () => {
  it("hide a mark by its category; no category is never hidden", () => {
    const hide: Hide = noHide();
    setHide(hide, legend(3), { level: ["c1"] });
    const codes = new Uint16Array([0, 1, 2, 0xffff]);
    expect([0, 1, 2, 3].map((i) => hiddenAt(hide, codes, i))).toEqual([false, true, false, false]);
    expect(hiddenAt(hide, null, 1)).toBe(false);
    expect(hide.version).toBe(1);
    setHide(hide, legend(3), {});
    expect(hide.codes).toBeNull();
    expect(hide.version).toBe(2);
  });

  it("only a legend that can hide, by its title", () => {
    const hide: Hide = noHide();
    setHide(hide, { ...legend(3), hideable: false }, { level: ["c1"] });
    expect(hide.codes).toBeNull();
    setHide(hide, legend(3), { other: ["c1"] });
    expect(hide.codes).toBeNull();
  });

  it("leave a bin out when every category in it is hidden; 31 and up share a bit", () => {
    const hide: Hide = noHide();
    setHide(hide, legend(3), { level: ["c0", "c2"] });
    const cats = new Uint32Array([0b001, 0b101, 0b011, 0]);
    expect([0, 1, 2, 3].map((i) => binHidden(hide, cats, i))).toEqual([true, true, false, false]);
    const many = legend(33);
    setHide(hide, many, { level: ["c31"] });
    expect(hide.bits >>> 31).toBe(0); // c32 is shown: bit 31 stays clear
    setHide(hide, many, { level: ["c31", "c32"] });
    expect(binHidden(hide, new Uint32Array([2 ** 31]), 0)).toBe(true);
  });

  it("flag hidden and dimmed instances for the GPU, keeping the other bits", () => {
    const flags = new Uint8Array([FLAG_SELECTED, 0, 0, 0, FLAG_SELECTED | FLAG_HIDDEN | FLAG_DIM, 0, 0, 0]);
    flagMarks(flags, 0, 2, (i) => i === 0, (i) => i === 0);
    expect(flags[0]).toBe(FLAG_SELECTED | FLAG_HIDDEN | FLAG_DIM);
    expect(flags[4]).toBe(FLAG_SELECTED);
  });

  it("dim every category but the entry in focus, and the bins without it", () => {
    const hide: Hide = noHide();
    const codes = new Uint16Array([0, 1, 2, 0xffff]);
    setDim(hide, legend(3), { title: "level", label: "c1" });
    expect([0, 1, 2, 3].map((i) => dimmedAt(hide, codes, i))).toEqual([true, false, true, false]);
    const cats = new Uint32Array([0b001, 0b011, 0b010, 0]);
    expect([0, 1, 2, 3].map((i) => binDimmed(hide, cats, i))).toEqual([true, false, false, false]);
    const version = hide.version;
    setDim(hide, legend(3), { title: "other", label: "c1" }); // another column's: none
    expect(hide.dim).toBeNull();
    expect(hide.version).toBe(version); // dimming lays nothing out again
    setDim(hide, legend(3), null);
    expect(dimmedAt(hide, codes, 0)).toBe(false);
  });

  it("hide the marks outside a range shown, and those without a number, and bins without any in it", () => {
    const hide: Hide = noHide();
    const ramp: ContinuousLegend = { kind: "continuous", title: "ms", colors: ["#000", "#fff"], clim: [0, 100], hideable: true };
    const numbers = new Float32Array([5, 50, 95, NaN]);
    setHide(hide, ramp, {}, { ms: [10, 90] });
    expect(hides(hide)).toBe(true);
    expect([0, 1, 2, 3].map((i) => hiddenAt(hide, null, i, numbers))).toEqual([true, false, true, true]);
    const vlo = new Float32Array([0, 40, 92, NaN]);
    const vhi = new Float32Array([8, 60, 99, NaN]);
    expect([0, 1, 2, 3].map((i) => binHidden(hide, null, i, vlo, vhi))).toEqual([true, false, true, true]);
    setHide(hide, ramp, {}, { other: [10, 90] }); // another column's: none
    expect(hides(hide)).toBe(false);
    expect(hiddenAt(hide, null, 0, numbers)).toBe(false);
    setHide(hide, { ...ramp, hideable: false }, {}, { ms: [10, 90] }); // not hideable: none
    expect(hiddenAt(hide, null, 0, numbers)).toBe(false);
  });
});
