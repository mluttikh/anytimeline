import { expect, test, type Page } from "@playwright/test";

// Images in story boxes (image=): each box with one shows it, cropped to a square at its
// left, in every renderer and in the PNG snapshot (embedded images keep the canvas clean).

async function open(page: Page, renderer: string): Promise<{ renderer: string; description?: string }> {
  await page.goto(`/test/visual/harness.html?scene=story_images&renderer=${renderer}`);
  await page.waitForFunction(() => (window as any).__perf?.frame_ms !== undefined, null, { timeout: 15_000 });
  await page.waitForTimeout(500); // (the images load, and the plot draws again)
  return page.evaluate(() => (window as any).__perf);
}

/** For each box shown: the color in the middle of its image's square, in a PNG snapshot. */
async function thumbs(page: Page): Promise<{ index: number; rgb: number[] }[]> {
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
    const top = root.querySelector(".atl-stage").getBoundingClientRect().top - root.getBoundingClientRect().top;
    return v.stemHits.map((h: any) => {
      // the square: 9 px in from the box's left, 5 px down (near its corner: a letter is in
      // the middle of the test's images)
      const x = Math.round((h.x0 + 9 + 6) * k);
      const y = Math.round((h.y0 + 5 + 6 + top) * k);
      const d = ctx.getImageData(x, y, 1, 1).data;
      return { index: h.index, rgb: [d[0], d[1], d[2]] };
    });
  });
}

const COLORS: Record<number, number[]> = { 0: [0x2a, 0x78, 0xd6], 2: [0x00, 0x83, 0x00], 3: [0xeb, 0x68, 0x34], 4: [0x62, 0x50, 0xd6] };

for (const renderer of ["webgl2", "canvas2d", "webgpu"] as const) {
  test(`story boxes show their images with ${renderer}, also in the PNG snapshot`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    const perf = await open(page, renderer);
    if (renderer === "webgpu" && perf.renderer !== "webgpu") test.skip(true, "no WebGPU here");
    if (renderer === "webgpu" && /\(software\)/.test(perf.description ?? "")) test.skip(true, "software WebGPU");
    expect(perf.renderer).toBe(renderer);
    await page.locator("#plot").screenshot({ path: `test-results/shots/story_images-${renderer}.png` });
    const shown = await thumbs(page);
    expect(shown.length).toBe(5);
    for (const { index, rgb } of shown) {
      const want = COLORS[index];
      if (!want) continue; // the box without an image: its text where the square would be
      const off = rgb.reduce((s, v, j) => s + Math.abs(v - want[j]), 0);
      expect(off, `event ${index}: ${rgb}`).toBeLessThan(30);
    }
    expect(errors).toEqual([]);
    await page.locator("#plot").screenshot({ path: `test-results/shots/story_images-${renderer}.png` });
  });
}
