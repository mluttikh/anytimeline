import { expect, test, type Page } from "@playwright/test";

// now= and follow=: a red line at the reader's now, and a view that moves with it while it
// is in view. The page's clock is Playwright's, paused, so the test moves time itself.

/** Open the plot, stop its clock, set now `at` of the way through the data (1.1: past its
 * end), and send the spec with now= (and follow=). */
async function open(page: Page, at: number, follow: boolean): Promise<void> {
  await page.goto("/test/visual/harness.html?scene=service_time&renderer=canvas2d");
  await page.waitForFunction(() => (window as any).__perf?.frame_ms !== undefined, null, { timeout: 15_000 });
  const ms = await page.evaluate((at) => {
    const t = (window as any).__model.state._spec.time;
    const [a, b] = t.extent;
    const per = { s: 1e9, ms: 1e6, us: 1e3, ns: 1 }[t.unit as string] ?? 1;
    return Number(BigInt(t.origin_ns) / 1_000_000n) + ((a + (b - a) * at) * per) / 1e6;
  }, at);
  // the page's time stands still unless the test moves it (install alone lets it flow)
  await page.clock.install({ time: Math.round(ms) });
  await page.clock.pauseAt(Math.round(ms) + 10);
  await page.evaluate((follow) => {
    const m = (window as any).__model;
    const spec = m.state._spec;
    m.state._spec = { ...spec, time: { ...spec.time, now: { follow } } };
    m.emit("change:_spec");
  }, follow);
  await page.clock.runFor(500);
}

const camera = (page: Page) =>
  page.evaluate(() => {
    const v = (document.querySelector(".atl-root") as any).__view;
    return { left: v.camera.left, right: v.camera.right, limit: v.camera.limits[1], perNs: v.axis.perNs };
  });

/** Whether the front canvas has the line's red within 3 px of `at` of the way through the
 * data, half way down the lanes. */
const redAt = (page: Page, at: number) =>
  page.evaluate((at) => {
    const v = (document.querySelector(".atl-root") as any).__view;
    const plot = v.plot();
    const [a, b] = v.spec.time.extent;
    const x = Math.round((plot.x + v.camera.toPx(a + (b - a) * at)) * v.dpr);
    const y = Math.round((plot.y + plot.h / 2) * v.dpr);
    const px = v.front.getContext("2d").getImageData(x - 3, y, 7, 1).data;
    for (let i = 0; i < px.length; i += 4) if (px[i] > 180 && px[i + 1] < 120 && px[i + 3] > 200) return true;
    return false;
  }, at);

test("now=: a red line at the reader's now that moves with the clock", async ({ page }) => {
  await open(page, 0.5, false);
  expect(await redAt(page, 0.5)).toBe(true);
  expect(await redAt(page, 0.25)).toBe(false);
  const before = await camera(page);
  // a quarter of the data later, the line is there; the view stays
  const quarterMs = await page.evaluate(() => {
    const t = (document.querySelector(".atl-root") as any).__view.spec.time;
    return ((t.extent[1] - t.extent[0]) / 4) * ({ s: 1e9, ms: 1e6, us: 1e3, ns: 1 }[t.unit as string] ?? 1) / 1e6;
  });
  await page.clock.runFor(Math.round(quarterMs));
  expect(await redAt(page, 0.75)).toBe(true);
  expect(await redAt(page, 0.5)).toBe(false);
  expect((await camera(page)).left).toBe(before.left);
});

test("follow=: the whole timeline reaches now, and the view moves while now is in it", async ({ page }) => {
  await open(page, 1.2, true);
  let c = await camera(page);
  const s = 1e9 / c.perNs; // ticks per second
  // the whole timeline reaches now (past the data's end)
  expect(c.right).toBeGreaterThan(c.limit); // (limits: the data and now)
  expect(await redAt(page, 1.2)).toBe(true);
  // a minute later the view has moved a minute (less what the next step will move)
  const left = c.left;
  await page.clock.runFor(60_000);
  c = await camera(page);
  expect(c.left - left).toBeGreaterThan(50 * s);
  expect(c.left - left).toBeLessThanOrEqual(60 * s);
  // panned so now is out of view: the view stays
  await page.evaluate(() => {
    const v = (document.querySelector(".atl-root") as any).__view;
    v.camera.pan(v.camera.width);
    v.requestRender();
  });
  const away = (await camera(page)).left;
  await page.clock.runFor(60_000);
  expect((await camera(page)).left).toBe(away);
  // Home brings now back into view, and following again
  await page.locator(".atl-root").focus();
  await page.keyboard.press("Home");
  await page.clock.runFor(1_000);
  const home = (await camera(page)).left;
  await page.clock.runFor(60_000);
  expect((await camera(page)).left - home).toBeGreaterThan(50 * s);

  // new data (an extent that changed) keeps the span and now's place
  const where = () =>
    page.evaluate(() => {
      const v = (document.querySelector(".atl-root") as any).__view;
      const now = v.axis.tickOf(BigInt(Math.round(Date.now())) * 1_000_000n);
      return { span: v.camera.span, at: (now - v.camera.left) / v.camera.span };
    });
  await page.evaluate(() => {
    const v = (document.querySelector(".atl-root") as any).__view;
    const now = v.axis.tickOf(BigInt(Math.round(Date.now())) * 1_000_000n);
    v.camera.zoomAt(v.camera.toPx(now), 3); // around now: it stays in view
    v.requestRender();
  });
  const zoomed = await where();
  await page.evaluate(() => {
    const m = (window as any).__model;
    const spec = m.state._spec;
    const [a, b] = spec.time.extent;
    m.state._spec = { ...spec, time: { ...spec.time, extent: [a, b + (b - a) * 0.05] } };
    m.emit("change:_spec");
  });
  await page.clock.runFor(100);
  const after = await where();
  expect(after.span).toBeCloseTo(zoomed.span, 0);
  expect(after.at).toBeCloseTo(zoomed.at, 2);
});
