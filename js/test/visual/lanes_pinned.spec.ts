import { expect, test, type Page } from "@playwright/test";

// Pinned lanes (Timeline.pinned): a lane's menu pins it, its rows come first and stay at the
// top while the others scroll under them; a click on its pin unpins it.

async function open(page: Page, scene: string): Promise<void> {
  await page.goto(`/test/visual/harness.html?scene=${scene}&renderer=canvas2d`);
  await page.waitForFunction(() => (window as any).__perf?.frame_ms !== undefined, null, { timeout: 15_000 });
}

const view = (page: Page, f: string, arg?: unknown) =>
  page.evaluate(([src, a]) => new Function("v", "a", src)((document.querySelector(".atl-root") as any).__view, a), [f, arg] as const);
const rowNames = (page: Page, n: number) => view(page, "return [...v.laneAt.slice(0, a)].map((l) => String(v.spec.lanes.names[l]))", n) as Promise<string[]>;
const sent = (page: Page) => page.evaluate(() => (window as any).__log.filter((m: any) => m.set === "pinned").map((m: any) => m.value));
/** Lane `name`'s middle on screen, in the stage (null: not seen). */
const seenAt = (page: Page, name: string) =>
  view(page, "const r = v.slot[v.spec.lanes.names.indexOf(a)]; return r < 0 || v.rowCovered(r) ? null : v.plot().y - v.scrollY + v.rowMid(r)", name) as Promise<number | null>;
const scrollTo = (page: Page, y: number) => view(page, "v.scrollY = a; v.layout(); v.requestRender()", y);

test("a lane's menu pins it: first, and at the top while the others scroll", async ({ page }) => {
  await open(page, "dense");
  const at = (await view(page, "const r = v.stage.getBoundingClientRect(); const row = v.slot[15]; return { x: r.left + 30, y: r.top + v.plot().y - v.scrollY + v.rowMid(row) }")) as { x: number; y: number };
  await page.mouse.click(at.x, at.y, { button: "right" });
  const menu = page.locator(".atl-lane-menu");
  await expect(menu.getByRole("menuitem")).toHaveText(["Pin to the top", "Hide lane 15"]);
  await menu.getByRole("menuitem", { name: "Pin to the top" }).click();
  expect(await rowNames(page, 3)).toEqual(["lane 15", "lane 0", "lane 1"]);
  expect(await sent(page)).toEqual([["lane 15"]]);
  const top = await seenAt(page, "lane 15");
  // scrolled: lane 15 stays where it was, the rows under it are not seen
  await scrollTo(page, 90);
  expect(await seenAt(page, "lane 15")).toBe(top);
  expect(await seenAt(page, "lane 0")).toBeNull();
  expect(await seenAt(page, "lane 5")).not.toBeNull();
  // a point on the pinned row is on lane 15
  expect(await view(page, "return v.laneAt[v.rowAt(v.scrollY + 2)]")).toBe(15);
  // again, the menu offers to unpin it
  const pinned = (await view(page, "const r = v.stage.getBoundingClientRect(); return { x: r.left + 30, y: r.top + v.plot().y + v.rowMid(0) - v.scrollY }")) as { x: number; y: number };
  await page.mouse.click(pinned.x, pinned.y, { button: "right" });
  await expect(menu.getByRole("menuitem").first()).toHaveText("Unpin");
  await page.keyboard.press("Escape");
  // a click on its pin unpins it
  const pin = (await view(page, "const r = v.stage.getBoundingClientRect(); return { x: r.left + 4, y: r.top + v.plot().y - v.scrollY + v.rowMid(0) - 1 }")) as { x: number; y: number };
  await page.mouse.click(pin.x, pin.y);
  expect(await rowNames(page, 1)).toEqual(["lane 0"]);
  expect(await sent(page)).toEqual([["lane 15"], []]);
});

test("Python's pins in their order; a lane found shows under them; a box lists the lanes seen", async ({ page }) => {
  await open(page, "dense");
  await page.evaluate(() => {
    const m = (window as any).__model;
    m.state.pinned = ["lane 20", "lane 3"];
    m.emit("change:pinned");
  });
  expect(await rowNames(page, 3)).toEqual(["lane 20", "lane 3", "lane 0"]);
  expect(await sent(page)).toEqual([]);
  // going to a lane scrolled out of sight puts it in sight under the pins
  await scrollTo(page, 0);
  await view(page, "v.focusLane(28)");
  await expect.poll(() => seenAt(page, "lane 28")).not.toBeNull();
  // a box across the pins and the rows under them selects in the lanes seen
  await scrollTo(page, 100);
  await view(page, "v.setTool('select', true)");
  const box = (await view(page, "const r = v.stage.getBoundingClientRect(); const p = v.plot(); return { x0: r.left + p.x + 40, x1: r.left + p.x + 200, y0: r.top + p.y + 4, y1: r.top + p.y + v.pinnedH() + 3 * v.laneH }")) as { x0: number; x1: number; y0: number; y1: number };
  await page.mouse.move(box.x0, box.y0);
  await page.mouse.down();
  await page.mouse.move(box.x1, box.y1, { steps: 4 });
  await page.mouse.up();
  const pick = await page.evaluate(() => (window as any).__log.filter((m: any) => m.set === "_pick").at(-1)?.value);
  const seen = (await view(page, "return v.rowsIn(0, v.rowAt(v.scrollY + v.pinnedH() + 3 * v.laneH)).map((r) => v.laneAt[r])")) as number[];
  expect(pick.shown).toEqual(seen);
  expect(pick.shown.slice(0, 2)).toEqual([20, 3]);
  expect(pick.shown).not.toContain(0);
});

test("a lane pinned in a folded group shows at the top", async ({ page }) => {
  await open(page, "trace_groups");
  // fold the first lane with lanes under it (a click on its name)
  const h = (await view(page, "return v.spec.lanes.tree.size.findIndex((s) => s > 1)")) as number;
  const at = (await view(page, "const r = v.stage.getBoundingClientRect(); return { x: r.left + 30, y: r.top + v.plot().y - v.scrollY + v.rowMid(v.slot[a]) }", h)) as { x: number; y: number };
  if (await view(page, "return v.open[a] === 1", h)) await page.mouse.click(at.x, at.y);
  const lane = h + 1;
  const name = (await view(page, "return String(v.spec.lanes.names[a])", lane)) as string;
  expect(await view(page, "return v.slot[a]", lane)).toBe(-1);
  await view(page, "v.pinLane(a, true)", lane);
  // among the pinned rows (with the other lanes of its name: names repeat over groups)
  expect(await view(page, "return v.slot[a] >= 0 && v.slot[a] < v.pinnedRows", lane)).toBe(true);
  expect(await sent(page)).toEqual([[name]]);
});
