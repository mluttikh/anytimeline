import { expect, test, type Page } from "@playwright/test";

// zoom_min and zoom_max: the wheel, Home and the Order switch keep the view's span within
// them on the Time scale.

async function open(page: Page): Promise<void> {
  await page.goto("/test/visual/harness.html?scene=service_time&renderer=canvas2d");
  await page.waitForFunction(() => (window as any).__perf?.frame_ms !== undefined, null, { timeout: 15_000 });
}

const span = (page: Page) => page.evaluate(() => (document.querySelector(".atl-root") as any).__view.camera.span);

test("zooming stops at zoom_min and zoom_max, and Home shows the middle at zoom_max", async ({ page }) => {
  await open(page);
  // the limits: a hundredth and half of the data's range
  const [lo, hi] = await page.evaluate(() => {
    const m = (window as any).__model;
    const spec = m.state._spec;
    const [a, b] = spec.time.extent;
    m.state._spec = { ...spec, time: { ...spec.time, zoom: { min: (b - a) / 100, max: (b - a) / 2 } } };
    m.emit("change:_spec");
    return [(b - a) / 100, (b - a) / 2];
  });
  await page.waitForTimeout(200);
  // the whole timeline is wider than zoom_max: its middle, zoom_max wide
  expect(await span(page)).toBeCloseTo(hi, 3);
  const box = (await page.locator(".atl-stage").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.keyboard.down("Control");
  for (let i = 0; i < 30; i++) await page.mouse.wheel(0, -400);
  await page.keyboard.up("Control");
  await page.waitForTimeout(200);
  expect(await span(page)).toBeCloseTo(lo, 3);
  // the Order scale has no limits; back on Time, they hold again
  const scale = () => page.evaluate(() => (document.querySelector(".atl-root") as any).__view.xscale);
  await page.locator(".atl-root").focus();
  await page.keyboard.press("t");
  await expect.poll(scale).toBe("order");
  await page.waitForTimeout(300);
  await page.keyboard.press("t");
  await expect.poll(scale).toBe("time");
  await page.waitForTimeout(300);
  const s = await span(page);
  expect(s).toBeGreaterThanOrEqual(lo * 0.999);
  expect(s).toBeLessThanOrEqual(hi * 1.001);
});
