import { expect, test, type Page } from "@playwright/test";

// shade=: a tint behind the marks over the stretches Python sends; none on the Order scale.

async function open(page: Page): Promise<void> {
  await page.goto("/test/visual/harness.html?scene=service_time&renderer=canvas2d");
  await page.waitForFunction(() => (window as any).__perf?.frame_ms !== undefined, null, { timeout: 15_000 });
  // a range from 20% to 40% of the data
  await page.evaluate(() => {
    const m = (window as any).__model;
    const spec = m.state._spec;
    const [a, b] = spec.time.extent;
    const shade = { weekends: false, hours: [], ranges: [[a + (b - a) * 0.2, a + (b - a) * 0.4]] };
    m.state._spec = { ...spec, time: { ...spec.time, shade } };
    m.emit("change:_spec");
  });
  await page.waitForTimeout(300);
}

/** The lightest pixel of the back canvas a few px around 10% and 30% of the data, in the
 * first lane (grid lines are darker, so the lightest is the background or the tint). */
const lightest = (page: Page) =>
  page.evaluate(() => {
    const v = (document.querySelector(".atl-root") as any).__view;
    const plot = v.plot();
    const [a, b] = v.spec.time.extent;
    const ctx = v.back.getContext("2d");
    const y = Math.round((plot.y + v.rowTop(0) + v.rowH(0) / 2 - v.scrollY) * v.dpr);
    const at = (f: number) => {
      const x = Math.round((plot.x + v.camera.toPx(a + (b - a) * f)) * v.dpr);
      const px = ctx.getImageData(x - 4, y, 9, 1).data;
      let best = 0;
      for (let i = 0; i < px.length; i += 4) best = Math.max(best, px[i] + px[i + 1] + px[i + 2]);
      return best;
    };
    return { outside: at(0.1), inside: at(0.3) };
  });

test("a range is tinted behind the marks, and not on the Order scale", async ({ page }) => {
  await open(page);
  const time = await lightest(page);
  expect(time.inside).toBeLessThan(time.outside - 15);
  await page.locator(".atl-root").focus();
  await page.keyboard.press("t");
  await page.waitForTimeout(600);
  const order = await lightest(page);
  expect(order.inside).toBe(order.outside);
});
