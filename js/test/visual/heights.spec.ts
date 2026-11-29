import { expect, test, type Page } from "@playwright/test";

// Lanes of their own heights (lanes.layout.heights): each renderer draws a lane's bars and
// marks in that lane's row, where the view (picking, hover) finds them.

async function open(page: Page, scene: string, renderer: string): Promise<{ renderer: string; description?: string }> {
  await page.goto(`/test/visual/harness.html?scene=${scene}&renderer=${renderer}`);
  await page.waitForFunction(() => (window as any).__perf?.frame_ms !== undefined, null, { timeout: 15_000 });
  return page.evaluate(() => (window as any).__perf);
}

const view = (page: Page) => page.locator(".atl-root");

/** Set the lanes' weights (null: none, every lane one unit). */
async function setHeights(page: Page, heights: (lanes: number) => number[] | null): Promise<void> {
  const n: number = await page.evaluate(() => (window as any).__model.state._spec.lanes.names.length);
  await page.evaluate((h) => {
    const m = (window as any).__model;
    const spec = m.state._spec;
    m.state._spec = { ...spec, lanes: { ...spec.lanes, layout: { ...(spec.lanes.layout ?? {}), heights: h } } };
    m.emit("change:_spec");
  }, heights(n));
  await page.waitForTimeout(300);
}

/** The second lane three units high, the fourth half a unit, the others one. */
const uneven = (n: number) => Array.from({ length: n }, (_, l) => (l === 1 ? 3 : l === 3 ? 0.5 : 1));

/** Of the bars or marks in view (up to 60), how many have ink at their middle in a snapshot (not
 * the background or a lane band). */
async function inked(page: Page, kind: "bars" | "marks"): Promise<{ hits: number; tried: number }> {
  return view(page).evaluate(async (root: any, kind) => {
    const v = root.__view;
    const blob: Blob = await v.snapshot();
    const bmp = await createImageBitmap(blob);
    const c = document.createElement("canvas");
    c.width = bmp.width;
    c.height = bmp.height;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(bmp, 0, 0);
    const k = bmp.width / v.width;
    const titleH = Math.round(v.fs * 2.4);
    const plot = v.plot();
    const hex = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
    const plain = [hex(v.theme.bg), hex(v.theme.band)];
    const points: { x: number; y: number }[] = [];
    if (kind === "bars") {
      const b = v.bars[0];
      for (let i = 0; i < b.data.count && points.length < 60; i++) {
        const box = b.box(i, { left: v.camera.left, scale: v.camera.scale, plot, laneTop: plot.y - v.scrollY, rowTop: (r: number) => v.rowTop(r), rowH: (r: number) => v.rowH(r), maxBar: v.theme.barHeight || Math.max(16, Math.round(v.fs * 2.2)), sequence: false, slot: v.slot });
        if (box.milestone || box.x1 - box.x0 < 8 || box.h < 4) continue;
        const x = (Math.max(box.x0, plot.x) + Math.min(box.x1, plot.x + plot.w)) / 2;
        if (x < plot.x + 4 || x > plot.x + plot.w - 4 || box.cy < plot.y + 4 || box.cy > plot.y + plot.h - 4) continue;
        points.push({ x, y: box.cy });
      }
    } else {
      const l = v.layers[0];
      for (let j = 0; j < l.draw.visibleCount && points.length < 60; j += 3) {
        const p = v.eventPosition(0, l.draw.visible[j]);
        if (p && p.x > plot.x + 6 && p.x < plot.x + plot.w - 6 && p.y > plot.y + 6 && p.y < plot.y + plot.h - 6) points.push(p);
      }
    }
    let hits = 0;
    for (const p of points) {
      const px = ctx.getImageData(Math.round(p.x * k), Math.round((p.y + titleH) * k), 1, 1).data;
      const far = plain.every((q) => Math.abs(px[0] - q[0]) + Math.abs(px[1] - q[1]) + Math.abs(px[2] - q[2]) > 40);
      if (far) hits++;
    }
    return { hits, tried: points.length };
  }, kind);
}

for (const renderer of ["webgpu", "webgl2", "canvas2d"] as const) {
  test(`lanes of their own heights with ${renderer}: bars and marks drawn in their rows`, async ({ page }) => {
    let perf = await open(page, "schedule", renderer);
    if (renderer === "webgpu" && perf.renderer !== "webgpu") test.skip(true, "no WebGPU here");
    if (renderer === "webgpu" && /\(software\)/.test(perf.description ?? "")) test.skip(true, "software WebGPU");
    expect(perf.renderer).toBe(renderer);
    await setHeights(page, uneven);
    const rows = await view(page).evaluate((root: any) => {
      const v = root.__view;
      return { unit: v.laneH, h: [0, 1, 2, 3].map((r) => v.rowH(r)), top: [0, 1, 2, 3, 4].map((r) => v.rowTop(r)), all: v.rowsH(), plotH: v.plot().h, n: v.laneAt.length };
    });
    // a row as many units high as its weight; the tops follow
    expect(rows.h[0]).toBeCloseTo(rows.unit, 5);
    expect(rows.h[1]).toBeCloseTo(3 * rows.unit, 5);
    expect(rows.h[3]).toBeCloseTo(0.5 * rows.unit, 5);
    expect(rows.top[2]).toBeCloseTo(4 * rows.unit, 5);
    expect(rows.top[4]).toBeCloseTo(5.5 * rows.unit, 5);
    // the lanes fill the plot (or are taller, and scroll)
    expect(rows.all).toBeGreaterThanOrEqual(rows.plotH - 0.5);
    const bars = await inked(page, "bars");
    expect(bars.tried).toBeGreaterThan(5);
    expect(bars.hits).toBeGreaterThanOrEqual(Math.ceil(bars.tried * 0.9));
    await page.locator("#plot").screenshot({ path: `test-results/shots/heights-bars-${renderer}.png` });

    perf = await open(page, "service_time", renderer);
    await setHeights(page, uneven);
    const marks = await inked(page, "marks");
    expect(marks.tried).toBeGreaterThan(5);
    expect(marks.hits).toBeGreaterThanOrEqual(Math.ceil(marks.tried * 0.9));
    await page.locator("#plot").screenshot({ path: `test-results/shots/heights-marks-${renderer}.png` });
  });
}

test("lanes of their own heights: hover finds the mark in a tall lane and below it", async ({ page }) => {
  await open(page, "service_time", "webgl2");
  await setHeights(page, uneven);
  const stage = (await page.locator(".atl-stage").boundingBox())!;
  // a mark in the tall lane, and one in a lane under it
  const found = await view(page).evaluate((root: any) => {
    const v = root.__view;
    const l = v.layers[0];
    const plot = v.plot();
    const pick = (row: number) => {
      for (let j = 0; j < l.draw.visibleCount; j++) {
        const i = l.draw.visible[j];
        if (v.slot[l.data.lane[i]] !== row) continue;
        const p = v.eventPosition(0, i);
        if (p.x > plot.x + 20 && p.x < plot.x + plot.w - 20 && p.y > plot.y + 4 && p.y < plot.y + plot.h - 4) return { i, ...p };
      }
      return null;
    };
    return [pick(1), pick(2)];
  });
  for (const f of found) {
    expect(f).not.toBeNull();
    await page.mouse.move(stage.x + f!.x, stage.y + f!.y);
    await expect.poll(() => view(page).evaluate((root: any) => root.__view.hovered?.index ?? null)).toBe(f!.i);
    // the row at the pointer is the mark's
    const row = await view(page).evaluate((root: any, y: number) => {
      const v = root.__view;
      return v.rowAt(y - v.plot().y + v.scrollY);
    }, f!.y);
    expect(row).toBe(found.indexOf(f) + 1);
  }
  // weights back to none: every row one unit again
  await setHeights(page, () => null);
  const back = await view(page).evaluate((root: any) => {
    const v = root.__view;
    return { h1: v.rowH(1), unit: v.laneH, top3: v.rowTop(3) };
  });
  expect(back.h1).toBe(back.unit);
  expect(back.top3).toBe(3 * back.unit);
});
