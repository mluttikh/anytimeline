import { expect, test, type Page } from "@playwright/test";

// Bars' patterns (pattern=): each renderer draws a pattern's lines or dots in the
// background's color over a bar, and a solid bar stays plain.

async function open(page: Page, renderer: string): Promise<{ renderer: string; description?: string }> {
  await page.goto(`/test/visual/harness.html?scene=gantt_plan&renderer=${renderer}&height=640`);
  await page.waitForFunction(() => (window as any).__perf?.frame_ms !== undefined, null, { timeout: 15_000 });
  return page.evaluate(() => (window as any).__perf);
}

const view = (page: Page) => page.locator(".atl-root");

/** Give every bar of the first layer pattern `name`. */
async function setPattern(page: Page, name: string): Promise<void> {
  await page.evaluate((name) => {
    const m = (window as any).__model;
    const spec = m.state._spec;
    const layers = spec.layers.map((l: any, k: number) => (k === 0 ? { ...l, pattern: { values: null, value: name, names: ["solid", "hatch", "dots", "crosshatch"], legend: null } } : l));
    m.state._spec = { ...spec, layers };
    m.emit("change:_spec");
  }, name);
  await page.waitForTimeout(300);
}

/** Along the top of wide bars in view (inside their ends), the share of pixels whose color
 * changes from the one before: a pattern's edges. */
async function inkShare(page: Page): Promise<{ share: number; tried: number }> {
  return view(page).evaluate(async (root: any) => {
    const v = root.__view;
    const blob: Blob = await v.snapshot();
    const bmp = await createImageBitmap(blob);
    const c = document.createElement("canvas");
    c.width = bmp.width;
    c.height = bmp.height;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(bmp, 0, 0);
    const k = bmp.width / v.width;
    // (the stage under the title and subtitle, in the snapshot as on the page)
    const titleH = root.querySelector(".atl-stage").getBoundingClientRect().top - root.getBoundingClientRect().top;
    const plot = v.plot();
    const b = v.bars[0];
    let light = 0;
    let all = 0;
    let tried = 0;
    for (let i = 0; i < b.data.count && tried < 30; i++) {
      const box = b.box(i, { left: v.camera.left, scale: v.camera.scale, plot, laneTop: plot.y - v.scrollY, rowTop: (r: number) => v.rowTop(r), rowH: (r: number) => v.rowH(r), maxBar: v.theme.barHeight || Math.max(16, Math.round(v.fs * 2.2)), sequence: false, slot: v.slot });
      const x0 = Math.max(box.x0, plot.x) + 4;
      const x1 = Math.min(box.x1, plot.x + plot.w) - 4;
      if (box.milestone || x1 - x0 < 24 || box.cy < plot.y + 4 || box.cy > plot.y + plot.h - 4) continue;
      tried++;
      const y = Math.round((box.cy - 8 + titleH) * k); // (above the bar's text)
      const row = ctx.getImageData(Math.round(x0 * k), y, Math.round((x1 - x0) * k), 1).data;
      // (bars done in part are lighter past their progress: changes, not colors, count)
      for (let p = 4; p < row.length; p += 4) {
        all++;
        const step = Math.abs(row[p] - row[p - 4]) + Math.abs(row[p + 1] - row[p - 3]) + Math.abs(row[p + 2] - row[p - 2]);
        if (step > 40) light++;
      }
    }
    return { share: all ? light / all : 0, tried };
  });
}

for (const renderer of ["webgpu", "webgl2", "canvas2d"] as const) {
  test(`bars' patterns with ${renderer}: lines and dots over the bar, none when solid`, async ({ page }) => {
    const perf = await open(page, renderer);
    if (renderer === "webgpu" && perf.renderer !== "webgpu") test.skip(true, "no WebGPU here");
    if (renderer === "webgpu" && /\(software\)/.test(perf.description ?? "")) test.skip(true, "software WebGPU");
    expect(perf.renderer).toBe(renderer);
    const solid = await inkShare(page);
    expect(solid.tried).toBeGreaterThan(5);
    expect(solid.share).toBeLessThan(0.04);
    const shares: Record<string, number> = {};
    for (const name of ["hatch", "dots", "crosshatch"]) {
      await setPattern(page, name);
      shares[name] = (await inkShare(page)).share;
      await page.locator("#plot").screenshot({ path: `test-results/shots/pattern-${name}-${renderer}.png` });
    }
    // lines 6 px apart cross a line along the bar every 8.5 px, two edges each; lines both
    // ways about twice as often (less: where they cross, their edges merge; 1.36 times in
    // Linux's Canvas2D)
    expect(shares.hatch).toBeGreaterThan(0.05);
    expect(shares.crosshatch).toBeGreaterThan(shares.hatch * 1.2);
    await setPattern(page, "solid");
    expect((await inkShare(page)).share).toBeLessThan(0.02);
  });
}
