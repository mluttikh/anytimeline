import { expect, test, type Page } from "@playwright/test";

// skip=: a break mark (a dashed line across the lanes) where time is taken out, and times
// read across it: the cursor just after the break says the time after the stretch skipped.

/** Open the plot and send its spec with half an hour taken out at the data's middle. */
async function open(page: Page): Promise<{ mid: number; removed: number }> {
  await page.goto("/test/visual/harness.html?scene=service_time&renderer=canvas2d");
  await page.waitForFunction(() => (window as any).__perf?.frame_ms !== undefined, null, { timeout: 15_000 });
  const got = await page.evaluate(() => {
    const m = (window as any).__model;
    const spec = m.state._spec;
    const [a, b] = spec.time.extent;
    const per = { s: 1e9, ms: 1e6, us: 1e3, ns: 1 }[spec.time.unit as string] ?? 1;
    const mid = (a + b) / 2;
    const removed = (30 * 60e9) / per; // half an hour, in ticks
    m.state._spec = { ...spec, time: { ...spec.time, skip: { breaks: [[mid, removed]] } } };
    m.emit("change:_spec");
    return { mid, removed };
  });
  await page.waitForTimeout(300);
  return got;
}

/** Where a tick is on the page, and the middle of the lanes. */
const at = (page: Page, x: number) =>
  page.evaluate((x) => {
    const v = (document.querySelector(".atl-root") as any).__view;
    const plot = v.plot();
    const r = v.back.getBoundingClientRect();
    return { x: r.left + plot.x + v.camera.toPx(x), y: r.top + plot.y + plot.h / 2, px: plot.x + v.camera.toPx(x) };
  }, x);

/** How often the back canvas changes between lighter and darker down a column: a dashed
 * line changes many times, a grid line (solid) or the background not at all. */
const dashes = (page: Page, px: number) =>
  page.evaluate((px) => {
    const v = (document.querySelector(".atl-root") as any).__view;
    const plot = v.plot();
    const x = Math.floor(px * v.dpr);
    let changes = 0;
    let last: boolean | null = null;
    // a lane without a band (the first), down its height
    const y0 = Math.round((plot.y + v.rowTop(0) + 2) * v.dpr);
    const y1 = Math.round((plot.y + v.rowTop(0) + v.rowH(0) - 2) * v.dpr);
    const d = v.back.getContext("2d").getImageData(x, y0, 1, y1 - y0).data;
    for (let i = 0; i < d.length; i += 4) {
      const dark = d[i] + d[i + 1] + d[i + 2] < 3 * 240;
      if (last !== null && dark !== last) changes++;
      last = dark;
    }
    return changes;
  }, px);

test("a break mark where time is taken out; the cursor reads the time after it", async ({ page }) => {
  const { mid } = await open(page);
  const b = await at(page, mid);
  expect(await dashes(page, Math.round(b.px) + 0.5)).toBeGreaterThan(4);
  expect(await dashes(page, Math.round(b.px) + 40.5)).toBe(0);
  // the cursor a little before and after the break: half an hour apart, not a moment
  const label = page.locator(".atl-cursor-label");
  const minutes = async (x: number) => {
    await page.mouse.move(x, b.y);
    const text = (await label.textContent()) ?? "";
    const [h, m] = text.split(":").map(Number);
    return h * 60 + m;
  };
  const before = await minutes(b.x - 6);
  const after = await minutes(b.x + 6);
  expect(after - before).toBeGreaterThanOrEqual(30);
  expect(after - before).toBeLessThan(33);
});
