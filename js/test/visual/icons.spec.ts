import { expect, test, type Page } from "@playwright/test";

// Icons (symbol="flag", "warning", "deploy", "person"): the shaders' shapes (WebGL2,
// WebGPU) are the Canvas2D paths' (and the pictures'), pixel for pixel give or take the
// edges.

const ICONS = ["flag", "warning", "deploy", "person"];

async function open(page: Page, renderer: string): Promise<{ renderer: string; description?: string }> {
  await page.goto(`/test/visual/harness.html?scene=service_time&renderer=${renderer}`);
  await page.waitForFunction(() => (window as any).__perf?.frame_ms !== undefined, null, { timeout: 15_000 });
  return page.evaluate(() => (window as any).__perf);
}

/** Every event as icon `name`, 24 px across; the plot's ink as a mask (1: not the
 * background or a lane band), 2 px a cell. */
async function inkMask(page: Page, name: string): Promise<{ mask: number[]; ink: number }> {
  return page.evaluate(async (name) => {
    const m = (window as any).__model;
    const spec = m.state._spec;
    const layers = spec.layers.map((l: any) => (l.type === "events" ? { ...l, symbol: { ...l.symbol, values: null, value: name, legend: null }, size: { ...l.size, values: null, value: 24, legend: null } } : l));
    m.state._spec = { ...spec, layers };
    m.emit("change:_spec");
    await new Promise((r) => setTimeout(r, 300));
    const root = document.querySelector(".atl-root") as any;
    const v = root.__view;
    const blob: Blob = await v.snapshot();
    const bmp = await createImageBitmap(blob);
    const c = document.createElement("canvas");
    c.width = bmp.width;
    c.height = bmp.height;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(bmp, 0, 0);
    const k = bmp.width / v.width;
    const top = root.querySelector(".atl-stage").getBoundingClientRect().top - root.getBoundingClientRect().top;
    const plot = v.plot();
    const hex = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
    const plain = [hex(v.theme.bg), hex(v.theme.band)];
    const x0 = Math.round(plot.x * k), y0 = Math.round((plot.y + top) * k);
    const w = Math.round(plot.w * k), h = Math.round(plot.h * k);
    const px = ctx.getImageData(x0, y0, w, h).data;
    const mask: number[] = [];
    let ink = 0;
    for (let y = 0; y < h; y += 2)
      for (let x = 0; x < w; x += 2) {
        const i = 4 * (y * w + x);
        const on = plain.every((q) => Math.abs(px[i] - q[0]) + Math.abs(px[i + 1] - q[1]) + Math.abs(px[i + 2] - q[2]) > 90) ? 1 : 0;
        mask.push(on);
        ink += on;
      }
    return { mask, ink };
  }, name);
}

for (const renderer of ["webgl2", "webgpu"] as const) {
  test(`icons with ${renderer} are Canvas2D's shapes`, async ({ page }) => {
    const perf = await open(page, renderer);
    if (renderer === "webgpu" && perf.renderer !== "webgpu") test.skip(true, "no WebGPU here");
    if (renderer === "webgpu" && /\(software\)/.test(perf.description ?? "")) test.skip(true, "software WebGPU");
    const gpu: Record<string, { mask: number[]; ink: number }> = {};
    for (const name of ICONS) {
      gpu[name] = await inkMask(page, name);
      await page.locator("#plot").screenshot({ path: `test-results/shots/icon-${name}-${renderer}.png` });
    }
    await open(page, "canvas2d");
    for (const name of ICONS) {
      const cpu = await inkMask(page, name);
      if (renderer === "webgl2") await page.locator("#plot").screenshot({ path: `test-results/shots/icon-${name}-canvas2d.png` });
      const a = gpu[name].mask;
      let both = 0;
      let either = 0;
      for (let i = 0; i < a.length; i++) {
        both += a[i] & cpu.mask[i];
        either += a[i] | cpu.mask[i];
      }
      expect(cpu.ink, name).toBeGreaterThan(200);
      expect(both / either, name).toBeGreaterThan(0.85);
    }
  });
}
