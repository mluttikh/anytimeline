import { expect, test, type Page } from "@playwright/test";

// ranges=: buttons that show a span ending where the view ends (within the data), the one
// shown pressed; grayed on the Order scale; there with toolbar=False too.

async function open(page: Page): Promise<number> {
  await page.goto("/test/visual/harness.html?scene=service_time&renderer=canvas2d");
  await page.waitForFunction(() => (window as any).__perf?.frame_ms !== undefined, null, { timeout: 15_000 });
  // two spans, a tenth and a quarter of the data, and the whole timeline
  return page.evaluate(() => {
    const m = (window as any).__model;
    const spec = m.state._spec;
    const [a, b] = spec.time.extent;
    const ranges = [
      { label: "tenth", span: (b - a) / 10 },
      { label: "quarter", span: (b - a) / 4 },
      { label: "All", span: null },
    ];
    m.state._spec = { ...spec, time: { ...spec.time, ranges } };
    m.emit("change:_spec");
    return b - a;
  });
}

const camera = (page: Page) =>
  page.evaluate(() => {
    const v = (document.querySelector(".atl-root") as any).__view;
    return { span: v.camera.span, right: v.camera.right, end: v.spec.time.extent[1] };
  });
const pressed = (page: Page) => page.locator(".atl-range[aria-pressed=true]").allTextContents();

test("a range button shows that span, ending where the view ends", async ({ page }) => {
  const whole = await open(page);
  await expect(page.locator(".atl-range")).toHaveText(["tenth", "quarter", "All"]);
  expect(await pressed(page)).toEqual(["All"]);
  // from the whole timeline: the data's last quarter
  await page.locator('button[aria-label="Show quarter"]').click();
  await page.waitForTimeout(500);
  let c = await camera(page);
  expect(c.span).toBeCloseTo(whole / 4, 0);
  expect(c.right).toBeCloseTo(c.end, 0);
  expect(await pressed(page)).toEqual(["quarter"]);
  // pan left, then a tenth: it ends where the view ends
  await page.evaluate(() => {
    const v = (document.querySelector(".atl-root") as any).__view;
    v.camera.pan(v.camera.width / 2);
    v.requestRender();
  });
  const right = (await camera(page)).right;
  await page.locator('button[aria-label="Show tenth"]').click();
  await page.waitForTimeout(500);
  c = await camera(page);
  expect(c.span).toBeCloseTo(whole / 10, 0);
  expect(c.right).toBeCloseTo(right, 0);
  expect(await pressed(page)).toEqual(["tenth"]);
  // Back goes to the view before it; All to the whole timeline
  await page.locator(".atl-root").focus();
  await page.keyboard.press("Backspace");
  await page.waitForTimeout(500);
  expect((await camera(page)).span).toBeCloseTo(whole / 4, 0);
  await page.locator('button[aria-label="Whole timeline"].atl-range').click();
  await page.waitForTimeout(500);
  await expect.poll(() => pressed(page)).toEqual(["All"]);
});

test("on the Order scale the spans are grayed; toolbar=False keeps the ranges", async ({ page }) => {
  await open(page);
  await page.locator(".atl-root").focus();
  await page.keyboard.press("t");
  await expect(page.locator('button[aria-label="Show tenth"]')).toBeDisabled();
  await expect(page.locator('button[aria-label="Whole timeline"].atl-range')).toBeEnabled();
  await page.keyboard.press("t");
  await expect(page.locator('button[aria-label="Show tenth"]')).toBeEnabled();
  await page.evaluate(() => {
    const m = (window as any).__model;
    m.state.toolbar = false;
    m.emit("change:toolbar");
  });
  await expect(page.locator('.atl-toolbar button[aria-label="Pan"]')).toBeHidden();
  await expect(page.locator(".atl-range")).toHaveCount(3);
  await expect(page.locator('button[aria-label="Show tenth"]')).toBeVisible();
});
