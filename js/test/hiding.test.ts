import { describe, expect, it } from "vitest";
import { binHidden, flagHidden, type Hide, hiddenAt, setHide } from "../src/core/hiding";
import { FLAG_HIDDEN, FLAG_SELECTED } from "../src/core/renderers/renderer";
import type { CategoryLegend } from "../src/core/types";

const legend = (n: number): CategoryLegend => ({
  kind: "categories",
  title: "level",
  hideable: true,
  items: Array.from({ length: n }, (_, i) => ({ label: `c${i}`, color: "#000000" })),
});

describe("hidden categories", () => {
  it("hide a mark by its category; no category is never hidden", () => {
    const hide: Hide = { codes: null, bits: 0, version: 0 };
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
    const hide: Hide = { codes: null, bits: 0, version: 0 };
    setHide(hide, { ...legend(3), hideable: false }, { level: ["c1"] });
    expect(hide.codes).toBeNull();
    setHide(hide, legend(3), { other: ["c1"] });
    expect(hide.codes).toBeNull();
  });

  it("leave a bin out when every category in it is hidden; 31 and up share a bit", () => {
    const hide: Hide = { codes: null, bits: 0, version: 0 };
    setHide(hide, legend(3), { level: ["c0", "c2"] });
    const cats = new Uint32Array([0b001, 0b101, 0b011, 0]);
    expect([0, 1, 2, 3].map((i) => binHidden(hide, cats, i))).toEqual([true, true, false, false]);
    const many = legend(33);
    setHide(hide, many, { level: ["c31"] });
    expect(hide.bits >>> 31).toBe(0); // c32 is shown: bit 31 stays clear
    setHide(hide, many, { level: ["c31", "c32"] });
    expect(binHidden(hide, new Uint32Array([2 ** 31]), 0)).toBe(true);
  });

  it("flag hidden instances for the GPU, keeping the other bits", () => {
    const flags = new Uint8Array([FLAG_SELECTED, 0, 0, 0, FLAG_SELECTED | FLAG_HIDDEN, 0, 0, 0]);
    flagHidden(flags, 0, 2, (i) => i === 0);
    expect(flags[0]).toBe(FLAG_SELECTED | FLAG_HIDDEN);
    expect(flags[4]).toBe(FLAG_SELECTED);
  });
});
