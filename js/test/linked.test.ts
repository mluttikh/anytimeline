import { describe, expect, it } from "vitest";
import { dimmedAt, joinedAt, noHide, setDim, setMarks } from "../src/core/hiding";
import { Linked } from "../src/core/linked";

const on = (mask: Uint8Array | null) => (mask ? [...mask.keys()].filter((i) => mask[i]) : null);
const NONE = 0xffffffff;

describe("the marks joined to one", () => {
  it("a route: every event of it, from any of them", () => {
    // two routes: 0 → 2 → 4 and 1 → 3; event 5 on none
    const linked = new Linked({ count: 6, route: new Uint32Array([0, 2, 2, 4, 1, 3]), routeCount: 3 });
    expect(on(linked.of(2))).toEqual([0, 2, 4]);
    expect(on(linked.of(4))).toEqual([0, 2, 4]);
    expect(on(linked.of(3))).toEqual([1, 3]);
    expect(linked.of(5)).toBeNull(); // joins none: nothing dims
    expect(linked.of(-1)).toBeNull();
    expect(linked.of(6)).toBeNull();
  });

  it("a tree: ancestors and descendants, not siblings or cousins", () => {
    // 0 ─ 1 ─ 3
    //   │   └ 4
    //   └ 2 ─ 5
    const parents = new Uint32Array([NONE, 0, 0, 1, 1, 2]);
    const linked = new Linked({ count: 6, parents });
    expect(on(linked.of(1))).toEqual([0, 1, 3, 4]);
    expect(on(linked.of(3))).toEqual([0, 1, 3]);
    expect(on(linked.of(0))).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("links: what comes before and after, not the branches of those", () => {
    // 0 → 1 → 2, and 3 → 1, and 1 → 4; 5 → 3 (before 3, so before 1)
    // and 0 → 6 (after 0, but not on 2's chain)
    const links = new Uint32Array([0, 1, 1, 2, 3, 1, 1, 4, 5, 3, 0, 6]);
    const linked = new Linked({ count: 7, links, linkCount: 6 });
    expect(on(linked.of(2))).toEqual([0, 1, 2, 3, 5]);
    expect(on(linked.of(1))).toEqual([0, 1, 2, 3, 4, 5]);
    expect(on(linked.of(6))).toEqual([0, 6]);
  });

  it("a tree and links together", () => {
    // 1 is 0's child, and 3 → 2 → 1: from 1, its parent and the chain before it
    const linked = new Linked({ count: 4, parents: new Uint32Array([NONE, 0, NONE, NONE]), links: new Uint32Array([2, 1, 3, 2]), linkCount: 2 });
    expect(on(linked.of(1))).toEqual([0, 1, 2, 3]);
  });

  it("a walk goes on through a mark another walk found", () => {
    // 2 is 1's parent and also before it (2 → 1); 3 → 2: the walk back along the links
    // passes 2, which the tree found first, and still reaches 3
    const linked = new Linked({ count: 4, parents: new Uint32Array([NONE, 2, NONE, NONE]), links: new Uint32Array([2, 1, 3, 2]), linkCount: 2 });
    expect(on(linked.of(1))).toEqual([1, 2, 3]);
  });

  it("nothing joined: no focus at all", () => {
    expect(new Linked({ count: 3 }).joins).toBe(false);
    expect(new Linked({ count: 3, parents: new Uint32Array([NONE, NONE, NONE]) }).joins).toBe(false);
  });

  it("a parent loop does not hang", () => {
    const linked = new Linked({ count: 2, parents: new Uint32Array([1, 0]) });
    expect(on(linked.of(0))).toEqual([0, 1]);
  });
});

describe("dimming the marks not joined", () => {
  it("dims the others, with the legend's focus on top", () => {
    const hide = noHide();
    const codes = new Uint16Array([0, 1, 0, 1]);
    setMarks(hide, new Uint8Array([1, 1, 0, 0]));
    expect([0, 1, 2, 3].map((i) => dimmedAt(hide, codes, i))).toEqual([false, false, true, true]);
    expect([0, 1, 2, 3].map((i) => joinedAt(hide, i))).toEqual([true, true, false, false]);
    setDim(hide, { kind: "categories", title: "level", hideable: true, items: [{ label: "a", color: "#000000" }, { label: "b", color: "#000000" }] }, { title: "level", label: "a" });
    expect([0, 1, 2, 3].map((i) => dimmedAt(hide, codes, i))).toEqual([false, true, true, true]);
    const stamp = hide.stamp;
    setMarks(hide, null);
    expect(hide.stamp).toBe(stamp + 1);
    expect(joinedAt(hide, 0)).toBe(false);
    setMarks(hide, null); // (no change: no new stamp)
    expect(hide.stamp).toBe(stamp + 1);
  });
});
