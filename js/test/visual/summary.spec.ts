import { expect, test, type Page } from "@playwright/test";

// Summary bars (R25 part 3): a task with sub-tasks is a bracket over them, a strip along the
// top of its box with a point down at each end, in every renderer.

async function open(page: Page, renderer: string): Promise<{ renderer: string; description?: string }> {
  await page.goto(`/test/visual/harness.html?scene=gantt_summary&renderer=${renderer}`);
  await page.waitForFunction(() => (window as any).__perf?.frame_ms !== undefined, null, { timeout: 15_000 });
  return page.evaluate(() => (window as any).__perf);
}

/** Of the widest summary bar, how far (in color) from its row's background the snapshot is
 * at its strip, under the strip (between the points) and in its left point. */
async function bracket(page: Page): Promise<{ strip: number; hollow: number; tip: number }> {
  return page.locator(".atl-root").evaluate(async (root: any) => {
    const v = root.__view;
    const blob: Blob = await v.snapshot();
    const bmp = await createImageBitmap(blob);
    const c = document.createElement("canvas");
    c.width = bmp.width;
    c.height = bmp.height;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(bmp, 0, 0);
    const k = bmp.width / v.width;
    // (the snapshot's title and subtitle above the stage, if any: not the toolbar)
    const titleH = bmp.height / k - v.height;
    const plot = v.plot();
    const b = v.bars[0];
    const at = { left: v.camera.left, scale: v.camera.scale, plot, laneTop: plot.y - v.scrollY, rowTop: (r: number) => v.rowTop(r), rowH: (r: number) => v.rowH(r), maxBar: v.theme.barHeight || Math.max(16, Math.round(v.fs * 2.2)), sequence: false, slot: v.slot };
    let best = -1;
    let width = 0;
    for (let i = 0; i < b.data.count; i++) {
      const box = b.box(i, at);
      if (b.data.kind[i] === 4 && box.x1 - box.x0 > width) [best, width] = [i, box.x1 - box.x0];
    }
    const box = b.box(best, at);
    const pixel = (x: number, y: number) => Array.from(ctx.getImageData(Math.floor(x * k), Math.floor((y + titleH) * k), 1, 1).data);
    const bg = pixel(plot.x + plot.w - 2, box.cy + box.h / 2 - 1.5);
    const far = (p: number[]) => Math.abs(p[0] - bg[0]) + Math.abs(p[1] - bg[1]) + Math.abs(p[2] - bg[2]);
    const mid = (box.x0 + box.x1) / 2;
    return {
      strip: far(pixel(mid, box.cy - box.h / 2 + 0.2 * box.h)),
      // (the least of a few: one may fall on a grid line)
      hollow: Math.min(...[0.3, 0.4, 0.5, 0.6].map((f) => far(pixel(box.x0 + f * (box.x1 - box.x0) + 0.5, box.cy + box.h / 2 - 1.5)))),
      tip: far(pixel(box.x0 + 1, box.cy + box.h * 0.25)),
    };
  });
}

for (const renderer of ["webgpu", "webgl2", "canvas2d"] as const) {
  test(`summary bars with ${renderer}: a bracket over the sub-tasks`, async ({ page, browserName }) => {
    const perf = await open(page, renderer);
    if (renderer === "webgpu" && perf.renderer !== "webgpu") test.skip(true, "no WebGPU here");
    if (renderer === "webgpu" && /\(software\)/.test(perf.description ?? "")) test.skip(true, "software WebGPU");
    if (renderer === "webgl2" && browserName !== "chromium" && perf.renderer !== "webgl2") test.skip(true, "no WebGL2 here");
    expect(perf.renderer).toBe(renderer);
    const got = await bracket(page);
    await page.locator("#plot").screenshot({ path: `test-results/shots/summary-${renderer}.png` });
    expect(got.strip).toBeGreaterThan(120);
    expect(got.tip).toBeGreaterThan(120);
    expect(got.hollow).toBeLessThan(20);
  });
}
