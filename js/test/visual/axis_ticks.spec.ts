import { expect, test, type Page } from "@playwright/test";

// A double-click on the time axis zooms to the interval between its two ticks there.

async function open(page: Page): Promise<void> {
  await page.goto("/test/visual/harness.html?scene=service_time&renderer=canvas2d");
  await page.waitForFunction(() => (window as any).__perf?.frame_ms !== undefined, null, { timeout: 15_000 });
}

/** The axis' minor ticks in view (ticks, and px in the page), and the view. */
const state = (page: Page) =>
  page.evaluate(() => {
    const root = document.querySelector(".atl-root") as any;
    const v = root.__view;
    const plot = v.plot();
    const stage = root.querySelector(".atl-stage").getBoundingClientRect();
    const ticks = v.axis.ticks(v.camera.left, v.camera.right, (plot.w * 11) / (v.fs - 1)).minor.map((t: any) => t.x);
    return { ticks, left: v.camera.left, right: v.camera.right, x0: stage.left + plot.x, scale: v.camera.scale, y: stage.top + v.axisTopH / 2 };
  });

test("a double-click on the axis shows the interval between its ticks; Back steps out", async ({ page }) => {
  await open(page);
  const s = await state(page);
  // between the third and fourth tick
  const [a, b] = [s.ticks[2], s.ticks[3]];
  const x = s.x0 + ((a + b) / 2 - s.left) * s.scale;
  await page.mouse.dblclick(x, s.y);
  await page.waitForTimeout(500);
  const t = await state(page);
  expect(t.left).toBeCloseTo(a, 0);
  expect(t.right).toBeCloseTo(b, 0);
  // and again, in the new ticks: further in
  await page.mouse.dblclick(t.x0 + 30, t.y);
  await page.waitForTimeout(500);
  const u = await state(page);
  expect(u.right - u.left).toBeLessThan((b - a) / 2);
  expect(u.left).toBeGreaterThanOrEqual(a - (b - a) * 0.01);
  // Back: the interval before
  await page.keyboard.press("Backspace");
  await page.waitForTimeout(500);
  const w = await state(page);
  expect(w.left).toBeCloseTo(a, 0);
  expect(w.right).toBeCloseTo(b, 0);
  // a single click on the axis does nothing
  await page.mouse.click(w.x0 + 40, w.y);
  await page.waitForTimeout(450);
  const z = await state(page);
  expect([z.left, z.right]).toEqual([w.left, w.right]);
});
