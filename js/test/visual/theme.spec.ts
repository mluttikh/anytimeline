import { expect, test } from "@playwright/test";

// The default palette has a step for light backgrounds and one for dark ones: when the page
// turns dark (here: data-theme="dark" on the body, as marimo and others set it) the bars and
// the legend take the dark steps, and back again when it turns light.
for (const renderer of ["webgl2", "canvas2d"] as const) {
  test(`bars and legend take the palette's dark steps on a dark page, with ${renderer}`, async ({ page }) => {
    await page.goto(`/test/visual/harness.html?scene=trace_waterfall&renderer=${renderer}`);
    await page.waitForFunction(() => (window as any).__perf?.frame_ms !== undefined, null, { timeout: 15_000 });
    // the root span's color in the picture as drawn (gateway: magenta), and its legend swatch
    const look = () =>
      page.locator(".atl-root").evaluate(async (root: any) => {
        const v = root.__view;
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const bmp = await createImageBitmap(await v.snapshot());
        const c = document.createElement("canvas");
        c.width = bmp.width;
        c.height = bmp.height;
        const ctx = c.getContext("2d")!;
        ctx.drawImage(bmp, 0, 0);
        const p = v.barPosition(0, 0);
        const k = bmp.width / v.width;
        const titleH = Math.round(v.fs * 2.4);
        const px = Array.from(ctx.getImageData(Math.round(p.x * k), Math.round((p.y + titleH) * k), 1, 1).data);
        const rows = [...root.querySelectorAll(".atl-legend-row")] as HTMLElement[];
        const gateway = rows.find((r) => r.textContent === "gateway");
        return { px, swatch: gateway?.querySelector("rect")?.getAttribute("fill") };
      });
    const near = (px: number[], hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      return Math.abs(px[0] - r) + Math.abs(px[1] - g) + Math.abs(px[2] - b);
    };
    const light = await look();
    expect(light.swatch).toBe("#e87ba4");
    expect(near(light.px, "#e87ba4")).toBeLessThan(30);

    await page.evaluate(() => document.body.setAttribute("data-theme", "dark"));
    await expect.poll(async () => (await look()).swatch).toBe("#d55181");
    expect(near((await look()).px, "#d55181")).toBeLessThan(30);
    await page.screenshot({ path: `test-results/shots/theme-dark-${renderer}.png` });

    await page.evaluate(() => document.body.setAttribute("data-theme", "light"));
    await expect.poll(async () => (await look()).swatch).toBe("#e87ba4");
    expect(near((await look()).px, "#e87ba4")).toBeLessThan(30);
  });
}
