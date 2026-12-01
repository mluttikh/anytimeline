import { expect, test, type Page } from "@playwright/test";

// The marks of a lane that shows in no row (hidden: Timeline.hidden_lanes; under a folded
// lane) are not drawn. Their row is -1, which the GPU renderers' row tables used to read as
// row 0: the marks showed over the first lane.

async function open(page: Page, scene: string, renderer: string): Promise<void> {
  await page.goto(`/test/visual/harness.html?scene=${scene}&renderer=${renderer}`);
  await page.waitForFunction(() => (window as any).__perf?.frame_ms !== undefined, null, { timeout: 15_000 });
  const perf = await page.evaluate(() => (window as any).__perf);
  if (renderer === "webgpu" && perf.renderer !== "webgpu") test.skip(true, "no WebGPU here");
  if (renderer === "webgpu" && /\(software\)/.test(perf.description ?? "")) test.skip(true, "software WebGPU");
  expect(perf.renderer).toBe(renderer);
}

/** The snapshot's pixels along row 0's middle, from time a to b (RGBA). */
async function rowZero(page: Page, a: number, b: number): Promise<number[]> {
  return page.locator(".atl-root").evaluate(
    async (root: any, [a, b]) => {
      const v = root.__view;
      const bmp = await createImageBitmap(await v.snapshot());
      const c = document.createElement("canvas");
      c.width = bmp.width;
      c.height = bmp.height;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(bmp, 0, 0);
      const k = bmp.width / v.width;
      // (the stage under the title and subtitle, in the snapshot as on the page)
      const titleH = root.querySelector(".atl-stage").getBoundingClientRect().top - root.getBoundingClientRect().top;
      const plot = v.plot();
      const x = (t: number) => plot.x + (t - v.camera.left) * v.camera.scale;
      const x0 = Math.max(x(a), plot.x) + 2;
      const x1 = Math.min(x(b), plot.x + plot.w) - 2;
      const y = titleH + plot.y - v.scrollY + v.rowMid(0);
      return [...ctx.getImageData(Math.round(x0 * k), Math.round(y * k), Math.round((x1 - x0) * k), 1).data];
    },
    [a, b],
  );
}

/** How many pixels are colored (not the background, the grid or text's grays). */
function colored(px: number[]): number {
  let n = 0;
  for (let p = 0; p < px.length; p += 4) if (Math.max(px[p], px[p + 1], px[p + 2]) - Math.min(px[p], px[p + 1], px[p + 2]) > 40) n++;
  return n;
}

for (const renderer of ["webgpu", "webgl2", "canvas2d"] as const) {
  test(`a hidden lane's bars are not drawn with ${renderer}`, async ({ page }) => {
    await open(page, "gantt_plan", renderer);
    // Prototype's bar: from Sep 16 to Sep 30, where the first lane (Requirements) has none
    const [a, b] = await page.evaluate(() => {
      const v = (document.querySelector(".atl-root") as any).__view;
      const bars = v.bars[0];
      const i = [...bars.data.lane].indexOf(v.spec.lanes.names.indexOf("Prototype"));
      const src = bars.ends(false);
      return [src[0][i], src[1][i]];
    });
    expect(colored(await rowZero(page, a, b))).toBe(0);
    await page.evaluate(() => {
      const v = (document.querySelector(".atl-root") as any).__view;
      v.hideLane(v.spec.lanes.names.indexOf("Prototype"));
    });
    await page.waitForTimeout(100);
    expect(colored(await rowZero(page, a, b))).toBe(0);
  });

  test(`a folded lane's lanes are not drawn with ${renderer}`, async ({ page }) => {
    await open(page, "trace_waterfall", renderer);
    const before = await rowZero(page, -Infinity, Infinity);
    const n = await page.evaluate(() => {
      const v = (document.querySelector(".atl-root") as any).__view;
      const name = v.spec.lanes.names.indexOf("list orders");
      const r = v.stage.getBoundingClientRect();
      return { x: r.left + 40, y: r.top + v.plot().y - v.scrollY + v.rowMid(v.slot[name]), rows: v.laneAt.length };
    });
    await page.mouse.click(n.x, n.y);
    await page.mouse.move(1, 1);
    await expect.poll(() => page.evaluate(() => (document.querySelector(".atl-root") as any).__view.laneAt.length)).toBeLessThan(n.rows);
    await page.waitForTimeout(100);
    // the first lane as it was: the lanes folded away not over it
    const after = await rowZero(page, -Infinity, Infinity);
    expect(after.length).toBe(before.length);
    let changed = 0;
    for (let p = 0; p < after.length; p += 4) if (Math.abs(after[p] - before[p]) + Math.abs(after[p + 1] - before[p + 1]) + Math.abs(after[p + 2] - before[p + 2]) > 30) changed++;
    expect(changed).toBe(0);
  });
}
