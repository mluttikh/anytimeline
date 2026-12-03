import { expect, test, type Page } from "@playwright/test";

// Bars against their plan (R25 part 1): a baseline under each bar, a deadline tick, red when
// the bar ends after it, and the plan in the tooltip.

async function open(page: Page, renderer: string): Promise<void> {
  await page.goto(`/test/visual/harness.html?scene=gantt_baseline&renderer=${renderer}`);
  await page.waitForFunction(() => (window as any).__perf?.frame_ms !== undefined, null, { timeout: 15_000 });
}

const view = (page: Page) => page.locator(".atl-root");

/** Where bar i's middle is (stage px), and its deadline's and baseline's middle x. */
const bar = (page: Page, i: number) =>
  view(page).evaluate((root: any, i: number) => {
    const v = root.__view;
    const d = v.bars[0].data;
    const at = v.barPosition(0, i);
    const px = (t: number) => v.plot().x + (t - v.camera.left) * v.camera.scale;
    return { x: at.x, y: at.y, due: px(d.deadline[i]), baseline: px((d.baseline[2 * i] + d.baseline[2 * i + 1]) / 2) };
  }, i);

/** The front canvas (where the plan is drawn) down a column from y0 to y1 (stage px): each
 * opaque pixel's color. */
const column = (page: Page, x: number, y0: number, y1: number) =>
  view(page).evaluate(
    (root: any, [x, y0, y1]: number[]) => {
      const v = root.__view;
      const r = v.dpr;
      const d = v.front.getContext("2d").getImageData(Math.round(x) * r, Math.floor(y0 * r), 1, Math.ceil((y1 - y0) * r)).data;
      const out: number[][] = [];
      for (let k = 0; k < d.length; k += 4) if (d[k + 3] > 200) out.push([d[k], d[k + 1], d[k + 2]]);
      return out;
    },
    [x, y0, y1],
  );

const red = (c: number[]) => c[0] > c[1] + 60 && c[0] > c[2] + 60;

for (const renderer of ["canvas2d", "webgl2"]) {
  test(`${renderer}: baselines under the bars, a late deadline in red, the plan in the tooltip`, async ({ page }) => {
    await open(page, renderer);
    // Build (bar 1) ends Oct 16, due Oct 14: its tick is red; Design's (bar 0) is gray
    const build = await bar(page, 1);
    const tick = await column(page, build.due, build.y - 12, build.y + 12);
    expect(tick.length).toBeGreaterThan(8);
    expect(tick.some(red)).toBe(true);
    const design = await bar(page, 0);
    const gray = await column(page, design.due, design.y - 12, design.y + 12);
    expect(gray.length).toBeGreaterThan(8);
    expect(gray.some(red)).toBe(false);
    // Build's baseline: under the bar (below its text)
    expect((await column(page, build.baseline, build.y + 7, build.y + 16)).length).toBeGreaterThan(1);
    // the tooltip
    const box = (await page.locator(".atl-stage").boundingBox())!;
    await page.mouse.move(box.x + build.x, box.y + build.y);
    const tip = page.locator(".atl-tooltip.atl-show");
    await expect(tip).toContainText("planned start");
    await expect(tip).toContainText("2026-10-05");
    await expect(tip).toContainText("ends later");
    await expect(tip).toContainText("late by");
    await expect(tip).toContainText("2 d");
  });
}
