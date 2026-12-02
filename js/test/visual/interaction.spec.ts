import { expect, test, type Page } from "@playwright/test";
import { choose } from "./menu";

// Tools, gestures, keys and full screen: what reaches the model (the harness logs what the
// plot sets and sends) and what the view shows.

async function open(page: Page, scene: string): Promise<void> {
  await page.goto(`/test/visual/harness.html?scene=${scene}&renderer=webgl2`);
  await page.waitForFunction(() => (window as any).__perf?.frame_ms !== undefined, null, { timeout: 15_000 });
}

const view = (page: Page) => page.locator(".atl-root");

async function stageBox(page: Page) {
  return (await page.locator(".atl-stage").boundingBox())!;
}

async function eventAt(page: Page, layer: number, index: number): Promise<{ x: number; y: number }> {
  const p = await view(page).evaluate((root: any, [l, i]) => root.__view.eventPosition(l, i), [layer, index]);
  const box = await stageBox(page);
  return { x: box.x + p.x, y: box.y + p.y };
}

const picks = (page: Page) => page.evaluate(() => (window as any).__log.filter((m: any) => m.set === "_pick").map((m: any) => m.value));
const views = (page: Page) => page.evaluate(() => (window as any).__log.filter((m: any) => m.type === "view").map((m: any) => m.range));
const state = (page: Page, key: string) => page.evaluate((k) => (window as any).__model.state[k], key);

test("Pan: a plain click selects nothing; a Shift-click adds the event", async ({ page }) => {
  await open(page, "order_only");
  const p = await eventAt(page, 0, 2);
  await page.mouse.move(p.x, p.y);
  await expect(page.locator(".atl-tooltip.atl-show")).toContainText("order");
  await page.mouse.click(p.x, p.y);
  expect(await picks(page)).toEqual([]);
  await page.keyboard.down("Shift");
  await page.mouse.click(p.x, p.y);
  await page.keyboard.up("Shift");
  expect(await picks(page)).toEqual([expect.objectContaining({ kind: "click", index: 2, mode: "toggle" })]);
});

test("Select: a click selects an event, a drag selects a box", async ({ page }) => {
  await open(page, "order_only");
  await page.locator('.atl-toolbar button[aria-label="Select"]').click();
  expect(await state(page, "tool")).toBe("select");
  await expect(page.locator(".atl-hint")).toContainText("select a box");
  await expect(page.locator(".atl-hint")).toHaveClass(/atl-shown/); // for a few seconds
  const p = await eventAt(page, 0, 3);
  await page.mouse.click(p.x, p.y);
  const a = await eventAt(page, 0, 0);
  const b = await eventAt(page, 0, 5);
  await page.mouse.move(a.x - 10, a.y - 10);
  await page.mouse.down();
  await page.mouse.move(b.x + 10, b.y + 10, { steps: 4 });
  await page.mouse.up();
  const sent = await picks(page);
  expect(sent[0]).toMatchObject({ kind: "click", index: 3, mode: "replace" });
  expect(sent[1]).toMatchObject({ kind: "box", lanes: [0, 2], mode: "replace", xscale: "order" });
});

test("Zoom: a drag zooms to that time range, Back returns, the key z switches", async ({ page }) => {
  await open(page, "service_time");
  await view(page).click({ position: { x: 4, y: 4 } });
  await page.keyboard.press("z");
  expect(await state(page, "tool")).toBe("zoom");
  const box = await stageBox(page);
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + 300, y);
  await page.mouse.down();
  await page.mouse.move(box.x + 400, y, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(350);
  const [a, b] = (await views(page)).at(-1);
  const whole = 3_598_661_460; // the scene's extent in µs ticks
  expect(b - a).toBeLessThan(whole / 4);
  expect(b - a).toBeGreaterThan(whole / 20);
  await expect(page.locator('.atl-toolbar button[aria-label="Previous view"]')).toBeEnabled();
  await page.keyboard.press("Backspace");
  await page.waitForTimeout(350);
  const [c, d] = (await views(page)).at(-1);
  expect(d - c).toBeGreaterThan(whole);
  await expect(page.locator('.atl-toolbar button[aria-label="Whole timeline"]')).toBeDisabled();
});

test("Pan: a drag on the time axis or a Shift-drag zooms to a range", async ({ page }) => {
  await open(page, "service_time");
  const box = await stageBox(page);
  await page.mouse.move(box.x + 300, box.y + 20); // the axis
  await page.mouse.down();
  await page.mouse.move(box.x + 500, box.y + 20, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(350);
  const [a, b] = (await views(page)).at(-1);
  expect(b - a).toBeLessThan(3_598_661_460 / 2);
  await page.keyboard.down("Shift");
  await page.mouse.move(box.x + 300, box.y + 200);
  await page.mouse.down();
  await page.mouse.move(box.x + 340, box.y + 200, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up("Shift");
  await page.waitForTimeout(350);
  const [c, d] = (await views(page)).at(-1);
  expect(d - c).toBeLessThan((b - a) / 4);
  expect(await picks(page)).toEqual([]);
});

test("Clear, Esc, the legend switch and help", async ({ page }) => {
  await open(page, "service_routes"); // has a selection
  const clear = page.locator('.atl-toolbar button[aria-label="Clear the selection"]');
  await expect(clear).toBeVisible();
  await clear.click();
  expect((await picks(page)).at(-1)).toEqual(expect.objectContaining({ kind: "clear" }));
  await view(page).click({ position: { x: 4, y: 4 } });
  await page.keyboard.press("Escape");
  expect((await picks(page)).filter((p: any) => p.kind === "clear").length).toBe(2);
  await choose(page, "Legend");
  expect(await state(page, "legend")).toBe(false);
  await expect(page.locator(".atl-legend")).toBeHidden();
  await page.keyboard.press("?");
  await expect(page.locator(".atl-help")).toContainText("Mouse and keys");
  await page.keyboard.press("Escape");
  await expect(page.locator(".atl-help")).toHaveCount(0);
});

test("a tool set from Python shows in the toolbar", async ({ page }) => {
  await open(page, "service_time");
  await page.evaluate(() => {
    (window as any).__model.state.tool = "zoom";
    (window as any).__model.emit("change:tool");
  });
  await expect(page.locator('.atl-toolbar button[aria-label="Zoom"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".atl-stage")).toHaveAttribute("data-tool", "zoom");
});

test("full screen: the plot fills the screen, lanes fill its height, the time range stays", async ({ page }) => {
  await open(page, "service_time");
  await page.waitForTimeout(300);
  const before = await view(page).evaluate((root: any) => ({ span: root.__view.camera.span, laneH: root.__view.laneH }));
  await page.locator('.atl-toolbar button[aria-label="Full screen"]').click();
  await expect.poll(() => view(page).evaluate((root) => root.matches(":fullscreen"))).toBe(true);
  await page.waitForTimeout(300);
  const viewport = page.viewportSize()!;
  const stage = await stageBox(page);
  expect(stage.height).toBeGreaterThan(viewport.height - 80);
  const inside = await view(page).evaluate((root: any) => {
    const v = root.__view;
    return { laneH: v.laneH, lanes: v.spec.lanes.names.length, plotH: v.plot().h, span: v.camera.span, left: v.camera.left, strip: v.overviewH };
  });
  expect(inside.laneH * inside.lanes).toBeCloseTo(inside.plotH, 0); // lanes fill the height
  expect(inside.laneH).toBeGreaterThan(before.laneH * 1.8);
  expect(inside.strip).toBeGreaterThan(0); // the overview strip ("auto": in full screen)
  expect(inside.span).toBeCloseTo(before.span, -2); // the same time range
  await page.locator(".atl-root").screenshot({ path: "test-results/shots/service_time-fullscreen.png" });
  await page.locator('.atl-toolbar button[aria-label="Leave full screen"]').click();
  await expect.poll(() => view(page).evaluate((root) => root.matches(":fullscreen"))).toBe(false);
  await page.waitForTimeout(300);
  const after = await view(page).evaluate((root: any) => root.__view.laneH);
  expect(after).toBeCloseTo(before.laneH, 3); // back as it was
});

test("Time and Order; the text size changes all text and reaches Python", async ({ page }) => {
  await open(page, "service_time");
  await page.locator('.atl-toolbar button[aria-label="Order"]').click();
  expect(await state(page, "xscale")).toBe("order");
  await expect(page.locator('.atl-toolbar button[aria-label="Order"]')).toHaveAttribute("aria-pressed", "true");
  const axis = () => view(page).evaluate((root: any) => root.__view.axisH);
  expect(await axis()).toBe(44);
  await choose(page, "Display");
  const larger = page.locator('.atl-popover button[aria-label="Larger text"]');
  for (let i = 0; i < 4; i++) await larger.click();
  await expect(page.locator(".atl-popover .atl-size").first()).toHaveText("16 px");
  expect(await state(page, "font_size")).toBe(16);
  expect(await axis()).toBe(59);
  const titleSize = await page.locator(".atl-title").evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(titleSize).toBeCloseTo(16 * 1.08, 1);
  await page.locator('.atl-popover button[aria-label="Default text size"]').click();
  expect(await state(page, "font_size")).toBe(12);
  await page.mouse.click(5, 300); // outside: the popover closes
  await expect(page.locator('.atl-popover[aria-label="Display"]')).toBeHidden();
});

test("larger text: screenshot", async ({ page }) => {
  await page.goto("/test/visual/harness.html?scene=service_time&renderer=webgl2&font_size=16");
  await page.waitForFunction(() => (window as any).__perf?.frame_ms !== undefined, null, { timeout: 15_000 });
  await page.waitForTimeout(400);
  await expect(page.locator("#plot")).toHaveScreenshot("service_time-font16-webgl2.png", { maxDiffPixelRatio: 0.01 });
});

async function barAt(page: Page, layer: number, index: number): Promise<{ x: number; y: number }> {
  const p = await view(page).evaluate((root: any, [l, i]) => root.__view.barPosition(l, i), [layer, index]);
  const box = await stageBox(page);
  return { x: box.x + p.x, y: box.y + p.y };
}

test("Gantt: hovering a task shows its dates, a Select click selects it, Order keeps the bars", async ({ page }) => {
  await open(page, "gantt_plan");
  const p = await barAt(page, 0, 4); // Build backend
  await page.mouse.move(p.x, p.y);
  const tip = page.locator(".atl-tooltip.atl-show");
  await expect(tip).toContainText("Build backend");
  await expect(tip).toContainText("duration");
  await expect(tip).toContainText("18 d");
  await expect(tip).toContainText("60%");
  const m = await barAt(page, 0, 3); // Review: a milestone
  await page.mouse.move(m.x, m.y);
  await expect(tip).toContainText("milestone");
  await page.keyboard.press("s").catch(() => {});
  await page.locator('.atl-toolbar button[aria-label="Select"]').click();
  await page.mouse.click(p.x, p.y);
  expect((await picks(page)).at(-1)).toMatchObject({ kind: "click", layer: "tasks", index: 4, mode: "replace" });
  await page.locator('.atl-toolbar button[aria-label="Order"]').click();
  const q = await barAt(page, 0, 4);
  expect(q.x).toBeGreaterThan(0);
  await page.mouse.move(q.x, q.y);
  await expect(tip).toContainText("Build backend");
  await page.locator("#plot").screenshot({ path: "test-results/shots/gantt_plan-order.png" });
});

test("packed bars: each job is found where it is drawn", async ({ page }) => {
  await open(page, "schedule");
  for (const i of [0, 40, 80, 120]) {
    const p = await barAt(page, 0, i);
    const hit = await view(page).evaluate((root: any, [x, y]) => {
      const v = root.__view;
      const r = root.querySelector(".atl-stage").getBoundingClientRect();
      return v.pick(x - r.left, y - r.top);
    }, [p.x, p.y]);
    expect(hit).toEqual({ layer: 0, index: i, bar: true });
  }
});

/** The middle of the name of the lane on row `row` (page px). */
async function laneName(page: Page, row: number): Promise<{ x: number; y: number }> {
  const p = await view(page).evaluate((root: any, r) => {
    const v = root.__view;
    const plot = v.plot();
    return { x: plot.x / 2, y: plot.y - v.scrollY + (r + 0.5) * v.laneH };
  }, row);
  const box = await stageBox(page);
  return { x: box.x + p.x, y: box.y + p.y };
}

const rows = (page: Page) => view(page).evaluate((root: any) => Array.from(root.__view.laneAt as Int32Array));

test("Spans: a click on a name folds and unfolds; keys fold all; a double-click zooms to it", async ({ page }) => {
  await open(page, "trace_list");
  const tree = await view(page).evaluate((root: any) => root.__view.spec.lanes.tree);
  const roots = tree.depth.map((d: number, i: number) => (d === 0 ? i : -1)).filter((i: number) => i >= 0);
  expect(await rows(page)).toEqual(roots); // expand=1: the roots only
  const first = await laneName(page, 0);
  await page.mouse.click(first.x, first.y);
  const open1 = await rows(page);
  // the first trace's own spans show under it (they stay folded themselves)
  const under = open1.slice(1, open1.indexOf(roots[1]));
  expect(under.length).toBeGreaterThan(0);
  expect(under.every((l: number) => tree.depth[l] === 1)).toBe(true);
  expect(open1.length).toBe(roots.length + under.length);
  await page.waitForTimeout(400);
  await page.mouse.click(first.x, first.y); // fold it again
  expect(await rows(page)).toEqual(roots);
  await page.keyboard.press("]");
  expect((await rows(page)).length).toBe(tree.depth.length);
  await page.keyboard.press("[");
  expect(await rows(page)).toEqual(roots);

  // a double-click on the third trace: its time range, its spans unchanged (folded)
  const third = await laneName(page, 2);
  await page.mouse.dblclick(third.x, third.y);
  expect(await rows(page)).toEqual(roots);
  const [a, b] = await view(page).evaluate((root: any) => [root.__view.camera.left, root.__view.camera.right]);
  const span = await view(page).evaluate((root: any, lane) => {
    const bars = root.__view.bars[0].data;
    const size = root.__view.spec.lanes.tree.size[lane];
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < bars.count; i++) {
      if (bars.lane[i] >= lane && bars.lane[i] < lane + size) {
        lo = Math.min(lo, bars.start[i]);
        hi = Math.max(hi, bars.end[i]);
      }
    }
    return [lo, hi];
  }, roots[2]);
  expect(a).toBeLessThanOrEqual(span[0]);
  expect(b).toBeGreaterThanOrEqual(span[1]);
  expect(b - a).toBeLessThan((span[1] - span[0]) * 1.2);
});

test("plot.view: the lane set in Python comes to the top, unfolded, and its view comes back", async ({ page }) => {
  // short, so the lanes do not all fit
  await page.goto("/test/visual/harness.html?scene=trace_list&renderer=webgl2&height=220");
  await page.waitForFunction(() => (window as any).__perf?.frame_ms !== undefined, null, { timeout: 15_000 });
  const tree = await view(page).evaluate((root: any) => root.__view.spec.lanes.tree);
  const names: string[] = await view(page).evaluate((root: any) => root.__view.spec.lanes.names.map(String));
  // a span of the third trace, folded away (expand=1) under its parents, with a name of its own
  const roots = tree.depth.map((d: number, i: number) => (d === 0 ? i : -1)).filter((i: number) => i >= 0);
  const lane = names.findIndex((n, i) => i > roots[2] && i < roots[2] + tree.size[roots[2]] && tree.depth[i] >= 1 && names.indexOf(n) === i);
  expect(lane).toBeGreaterThan(0);
  expect(await rows(page)).not.toContain(lane);
  const set = (zoom: unknown) =>
    page.evaluate((z) => {
      const m = (window as any).__model;
      m.state._zoom = z;
      m.emit("change:_zoom");
    }, zoom);
  await set({ n: 1, range: null, lanes: names[lane] });
  const shown = await rows(page);
  expect(shown).toContain(lane);
  expect(shown.indexOf(roots[2])).toBeLessThan(shown.indexOf(lane)); // its parents unfolded
  await expect.poll(async () => (await page.evaluate(() => (window as any).__log.filter((m: any) => m.type === "view").at(-1)?.lanes))?.[0]).toBe(names[lane]);
  // null: from the top again, the lanes as they are
  await set({ n: 2, range: null, lanes: null });
  await expect.poll(async () => (await page.evaluate(() => (window as any).__log.filter((m: any) => m.type === "view").at(-1)?.lanes))?.[0]).toBe(names[roots[0]]);
  expect(await rows(page)).toEqual(shown);
});

test("Spans: a box over folded lanes selects only the lanes that show", async ({ page }) => {
  await open(page, "trace_list");
  await page.locator('.atl-toolbar button[aria-label="Select"]').click();
  const box = await stageBox(page);
  const top = await laneName(page, 0);
  const bottom = await laneName(page, 2);
  await page.mouse.move(box.x + box.width * 0.3, top.y - 5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, bottom.y + 5, { steps: 5 });
  await page.mouse.up();
  const roots = await rows(page);
  expect((await picks(page)).at(-1)).toMatchObject({ kind: "box", shown: roots.slice(0, 3) });
});

test("Spans: the bar under the pointer of a deeper lane, after unfolding", async ({ page }) => {
  await open(page, "trace_waterfall");
  const n = await view(page).evaluate((root: any) => root.__view.bars[0].data.count);
  for (const i of [0, Math.floor(n / 2), n - 1]) {
    const p = await barAt(page, 0, i);
    const hit = await view(page).evaluate((root: any, [x, y]) => {
      const v = root.__view;
      const r = root.querySelector(".atl-stage").getBoundingClientRect();
      return v.pick(x - r.left, y - r.top);
    }, [p.x, p.y]);
    expect(hit).toEqual({ layer: 0, index: i, bar: true });
  }
  const p = await barAt(page, 0, 0);
  await page.mouse.move(p.x, p.y);
  await expect(page.locator(".atl-tooltip.atl-show")).toContainText("GET /orders");
});

test("States and values: a sample's value and a state's reason on hover; Order keeps the lines", async ({ page }) => {
  await open(page, "service_health");
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  // the CPU sample in the middle of the gateway lane's view
  const p = await view(page).evaluate((root: any) => {
    const v = root.__view;
    const layer = v.values[0];
    const vv = v.valueView();
    const xs = layer.xs(vv);
    const mid = (v.camera.left + v.camera.right) / 2;
    let i = 0;
    while (i + 1 < layer.data.runStarts[1] && xs[i] < mid) i++;
    return layer.position(i, vv);
  });
  const box = await stageBox(page);
  await page.mouse.move(box.x + p.x, box.y + p.y);
  const tip = page.locator(".atl-tooltip.atl-show");
  await expect(tip).toContainText("value");
  await expect(tip).toContainText("cpu %");
  // the cache's "down" state
  const down = await view(page).evaluate((root: any) => {
    const v = root.__view;
    const bars = v.bars[0];
    const i = bars.data.text.indexOf("down");
    return v.barPosition(0, i);
  });
  await page.mouse.move(box.x + down.x, box.y + down.y - 12);
  await expect(tip).toContainText("down"); // (its tooltip columns come from Python: tested there)
  await page.locator('.atl-toolbar button[aria-label="Order"]').click();
  await page.waitForTimeout(200);
  expect(errors).toEqual([]);
  await page.locator("#plot").screenshot({ path: "test-results/shots/service_health-order.png" });
});

test("Values only: Order is off", async ({ page }) => {
  await open(page, "latency_series");
  await expect(page.locator('.atl-toolbar button[aria-label="Order"]')).toBeDisabled();
  await page.keyboard.press("t");
  expect(await view(page).evaluate((root: any) => root.__view.xscale)).toBe("time");
});

test("Groups: a header folds its lanes, a box selects across groups, the plot is one", async ({ page }) => {
  await open(page, "host_groups");
  await expect(page.locator(".atl-root")).toHaveCount(1);
  const tree = await view(page).evaluate((root: any) => root.__view.spec.lanes.tree);
  expect(tree.header).toEqual([0, 6]);
  const all = await rows(page);
  expect(all.length).toBe(12);
  // fold web-1: its five lanes go, web-2 moves up
  const header = await laneName(page, 0);
  await page.mouse.click(header.x, header.y);
  expect(await rows(page)).toEqual([0, 6, 7, 8, 9, 10, 11]);
  await page.waitForTimeout(400);
  await page.mouse.click(header.x, header.y);
  expect((await rows(page)).length).toBe(12);
  // a box from web-1's db to web-2's gateway: lanes of both groups
  await page.locator('.atl-toolbar button[aria-label="Select"]').click();
  const box = await stageBox(page);
  const a = await laneName(page, 5);
  const b = await laneName(page, 7);
  await page.mouse.move(box.x + box.width * 0.3, a.y - 4);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, b.y + 4, { steps: 5 });
  await page.mouse.up();
  expect((await picks(page)).at(-1)).toMatchObject({ kind: "box", lanes: [5, 7] });
});

test("Groups compared from their start: the axis counts from 0", async ({ page }) => {
  await open(page, "trace_compare");
  const time = await view(page).evaluate((root: any) => root.__view.spec.time);
  expect(time.kind).toBe("duration");
  expect(time.extent[0]).toBe(0);
});

test("Display: mark size and spreading reach the plot and Python; the key d switches spreading", async ({ page }) => {
  await open(page, "service_time");
  const marks = () =>
    view(page).evaluate((root: any) => {
      const l = root.__view.layers[0];
      let spread = 0;
      for (const d of l.draw.dy.data) spread = Math.max(spread, Math.abs(d));
      return { size: l.data.size[0], spread };
    });
  const before = await marks();
  expect(before.spread).toBeGreaterThan(0);
  await choose(page, "Display");
  await page.locator('.atl-popover button[aria-label="Smaller marks"]').click();
  await expect(page.locator(".atl-popover .atl-size").nth(1)).toHaveText("×0.75");
  expect(await state(page, "mark_scale")).toBe(0.75);
  await expect.poll(async () => (await marks()).size).toBeCloseTo(before.size * 0.75, 5);
  // spreading off: every event on its lane's line
  await page.getByRole("checkbox", { name: "Spread overlapping events" }).uncheck();
  expect(await state(page, "dodge")).toBe(false);
  await expect.poll(async () => (await marks()).spread).toBe(0);
  await page.locator('.atl-popover button[aria-label="Default mark size"]').click();
  expect(await state(page, "mark_scale")).toBe(1);
  await page.mouse.click(5, 300); // close the panel
  await view(page).click({ position: { x: 400, y: 200 } });
  await page.keyboard.press("d");
  expect(await state(page, "dodge")).toBe(true);
  // the next frame dodges again (a slow runner draws it later)
  await expect.poll(async () => (await marks()).spread).toBeGreaterThan(0);
});

test("Dodging in a tall lane: the rows spread out until marks no longer overlap", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await open(page, "service_time");
  const stats = await view(page).evaluate((root: any) => {
    const v = root.__view;
    v.setHeight(1000);
    const t = v.spec.time;
    // the burst of requests
    v.camera.fit(t.extent[0] + (t.extent[1] - t.extent[0]) * 0.55, t.extent[0] + (t.extent[1] - t.extent[0]) * 0.6, 0);
    v.renderFrame();
    const l = v.layers[0];
    const dy = l.draw.dy.data;
    const vis = Array.from(l.draw.visible.subarray(0, l.draw.visibleCount)) as number[];
    let overlapping = 0;
    for (const i of vis) {
      for (const j of vis) {
        if (i !== j && l.data.lane[i] === l.data.lane[j] && Math.abs(l.xs[i] - l.xs[j]) < l.data.size[i] * 0.85 && Math.abs(dy[i] - dy[j]) < l.data.size[i] * 0.85) {
          overlapping++;
          break;
        }
      }
    }
    let spread = 0;
    for (const i of vis) spread = Math.max(spread, Math.abs(dy[i]));
    return { laneH: v.laneH, inView: vis.length, overlapping, spread };
  });
  expect(stats.inView).toBeGreaterThan(200);
  expect(stats.overlapping).toBe(0); // was 283 of 312 with rows 0.6 of a mark apart
  expect(stats.spread).toBeLessThan(stats.laneH / 2); // and the marks stay in their lane
});

/** What a story draws: boxes, badges, whether boxes overlap or leave their lane, and whether a
 * stem passes behind a box. */
const stemCheck = (page: Page) =>
  view(page).evaluate((root: any) => {
    const v = root.__view;
    v.renderFrame();
    const boxes = v.stemHits;
    let overlap = false;
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        if (a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1) overlap = true;
      }
    }
    const plot = v.plot();
    const inLane = boxes.every((b: any) => {
      const lane = Math.floor(((b.y0 + b.y1) / 2 - (plot.y - v.scrollY)) / v.laneH);
      const top = plot.y - v.scrollY + lane * v.laneH;
      return b.y0 >= top - 0.5 && b.y1 <= top + v.laneH + 0.5;
    });
    const above = boxes.filter((b: any) => (b.y0 + b.y1) / 2 < plot.y - v.scrollY + v.laneH / 2).length;
    // stems behind boxes: a stem's x within a box nearer the line, on the same side
    const placed = [...v.stemCache.get(v.layers[0]).placed.values()].flat();
    let behind = 0;
    for (const a of placed) {
      for (const b of placed) {
        if (a === b || Math.sign(a.level) !== Math.sign(b.level) || Math.abs(b.level) >= Math.abs(a.level)) continue;
        if (a.cx > b.x0 && a.cx < b.x0 + b.w) behind++;
      }
    }
    const badged = v.badgeHits.reduce((n: number, h: any) => n + h.n, 0);
    return { count: boxes.length, badged, overlap, inLane, above, below: boxes.length - above, behind };
  });

test("Story: no box overlaps another or hides a stem; badges count the rest and zoom in", async ({ page }) => {
  await open(page, "story_incident");
  let s = await stemCheck(page);
  expect(s.count + s.badged).toBe(20); // every event: a box, or counted in a badge
  expect(s.overlap).toBe(false);
  expect(s.behind).toBe(0);
  expect(s.inLane).toBe(true);
  expect(s.badged).toBeGreaterThan(0); // the burst at the start does not fit at this zoom
  // a click on the biggest badge zooms in: more boxes there
  const badge = await view(page).evaluate((root: any) => [...root.__view.badgeHits].sort((a: any, b: any) => b.n - a.n)[0]);
  const stage = await stageBox(page);
  await page.mouse.click(stage.x + (badge.x0 + badge.x1) / 2, stage.y + (badge.y0 + badge.y1) / 2);
  await page.waitForTimeout(150);
  const zoomed = await stemCheck(page);
  expect(zoomed.overlap).toBe(false);
  expect(zoomed.behind).toBe(0);
  expect(zoomed.above).toBeGreaterThan(0);
  expect(zoomed.below).toBeGreaterThan(0); // both sides of the line, not one row
  // zoomed far out: still nothing overlaps or hides
  await view(page).evaluate((root: any) => {
    const v = root.__view;
    const t = v.spec.time.extent;
    v.camera.fit(t[0] - (t[1] - t[0]) * 10, t[1] + (t[1] - t[0]) * 10, 0);
  });
  s = await stemCheck(page);
  expect(s.overlap).toBe(false);
  expect(s.behind).toBe(0);
  expect(s.inLane).toBe(true);
  // the Order scale
  await page.locator('.atl-toolbar button[aria-label="Order"]').click();
  await page.keyboard.press("0");
  s = await stemCheck(page);
  expect(s.overlap).toBe(false);
  expect(s.behind).toBe(0);
  expect(s.count + s.badged).toBe(20);
  // hovering a box shows its event
  const box = await view(page).evaluate((root: any) => root.__view.stemHits[0]);
  await page.mouse.move(stage.x + (box.x0 + box.x1) / 2, stage.y + (box.y0 + box.y1) / 2);
  await expect(page.locator(".atl-tooltip.atl-show")).toBeVisible();
  await page.locator("#plot").screenshot({ path: "test-results/shots/story_incident-order.png" });
});

test("Story: long titles wrap within the box width", async ({ page }) => {
  await open(page, "story_wrapped");
  const widths = await view(page).evaluate((root: any) => {
    const v = root.__view;
    v.renderFrame();
    return v.stemHits.map((b: any) => b.x1 - b.x0);
  });
  expect(widths.length).toBeGreaterThan(5);
  for (const w of widths) expect(w).toBeLessThanOrEqual(16 * 12 + 1); // 16 × the text size
});

test("Story: the Display panel has no spreading switch, the plot no column of lane names", async ({ page }) => {
  await open(page, "story_incident");
  await choose(page, "Display");
  await expect(page.getByRole("checkbox", { name: "Spread overlapping events" })).toBeHidden();
  expect(await view(page).evaluate((root: any) => root.__view.gutter)).toBe(12);
});

test("a states tooltip shows every lane's state at the pointer's time, and follows the pointer", async ({ page }) => {
  await open(page, "service_health");
  const box = await stageBox(page);
  // a point in the cache's "down" state, a fraction of the way along it
  const target = (fraction: number) =>
    view(page).evaluate((root: any, f) => {
      const v = root.__view;
      const d = v.bars[0].data;
      const i = d.states.indexOf("down");
      const plot = v.plot();
      const x0 = Math.max(plot.x + (d.start[i] - v.camera.left) * v.camera.scale, plot.x) + 2;
      const x1 = Math.min(plot.x + (d.end[i] - v.camera.left) * v.camera.scale, plot.x + plot.w) - 2;
      return { x: x0 + (x1 - x0) * f, y: v.barPosition(0, i).y - 12 };
    }, fraction);
  // every lane's state at the pointer's time, from the bars one by one
  const expected = () =>
    view(page).evaluate((root: any) => {
      const v = root.__view;
      const d = v.bars[0].data;
      const t = v.camera.fromPx(v.pointer.x - v.plot().x);
      const states: Record<string, string> = {};
      for (let k = 0; k < d.count; k++) {
        if (d.start[k] <= t && t <= d.end[k]) states[v.spec.lanes.names[d.lane[k]]] = d.states[k];
      }
      return { states, time: v.axis.formatNear(t, v.camera.span / v.plot().w) }; // as precise as the view tells apart
    });
  const tip = page.locator(".atl-tooltip.atl-show");
  const rows = () =>
    tip.locator(".atl-tip-row").evaluateAll((els) =>
      els.map((e) => [...e.children].map((c) => c.textContent).concat(e.classList.contains("atl-tip-here") ? ["here"] : [])),
    );
  const times: string[] = [];
  for (const f of [0.1, 0.9]) {
    const p = await target(f);
    await page.mouse.move(box.x + p.x, box.y + p.y);
    const want = await expected();
    times.push(want.time);
    await expect.poll(async () => (await rows()).find((r) => r[0] === "time")?.[1]).toBe(want.time);
    const got = await rows();
    expect(Object.keys(want.states)).toHaveLength(5);
    for (const [lane, state] of Object.entries(want.states)) {
      expect(got.find((r) => r[0] === lane)?.slice(1, 2)).toEqual([state]);
    }
    expect(got.filter((r) => r.includes("here"))).toEqual([["cache", "down", "here"]]);
  }
  expect(times[0]).not.toBe(times[1]);
  await page.screenshot({ path: "test-results/shots/states_tooltip.png" });
  // the hovered state's own rows follow the lanes; its tooltip columns come from Python
  await expect(tip).toContainText("duration");
});

test("Find: / opens the search box, Enter steps through lanes and marks, Esc closes it", async ({ page }) => {
  await open(page, "gantt_plan");
  await view(page).click({ position: { x: 4, y: 4 } });
  await page.keyboard.press("/");
  const box = page.locator(".atl-finder input");
  await expect(box).toBeFocused();
  await box.fill("build");
  // two lanes by name, two bars by their text
  await expect(page.locator(".atl-finder-status")).toHaveText("4 found");
  // the plot's keys stay out of the box
  await box.press("z");
  expect(await state(page, "tool")).toBe("pan");
  await box.fill("build");
  await expect(page.locator(".atl-finder-status")).toHaveText("4 found");
  for (let i = 0; i < 3; i++) await box.press("Enter");
  await expect(page.locator(".atl-finder-status")).toHaveText("3 of 4");
  const focus = () => view(page).evaluate((root: any) => root.__view.focus);
  expect(await focus()).toMatchObject({ text: "Build backend" });
  await box.press("Shift+Enter");
  await expect(page.locator(".atl-finder-status")).toHaveText("2 of 4");
  await box.press("Escape");
  await expect(page.locator(".atl-finder")).toBeHidden();
  expect(await focus()).toBeNull();
  // Ctrl/Cmd+F opens it too
  await page.keyboard.press("ControlOrMeta+f");
  await expect(box).toBeFocused();
  await box.press("Escape");
});

test("Step: . and , go to the next and previous mark of a lane; F fits the view to it", async ({ page }) => {
  await open(page, "service_time");
  await view(page).click({ position: { x: 4, y: 4 } });
  const focus = () => view(page).evaluate((root: any) => root.__view.focus);
  const span = () => view(page).evaluate((root: any) => root.__view.camera.span);
  // a key, then the mark it went to (each step waits for Python, or here for the fallback)
  const press = async (key: string) => {
    const was = JSON.stringify(await focus());
    await page.keyboard.press(key);
    await expect.poll(async () => JSON.stringify(await focus())).not.toBe(was);
    return focus();
  };
  const first = await press(".");
  const second = await press(".");
  const third = await press(".");
  expect(second.x).toBeGreaterThanOrEqual(first.x);
  expect(third.x).toBeGreaterThanOrEqual(second.x);
  expect(third.lane).toBe(first.lane);
  const back = await press(",");
  expect(back.index).toBe(second.index);
  const before = await span();
  await page.keyboard.press("F");
  expect(await span()).toBeLessThan(before);
  await page.keyboard.press("Escape");
  expect(await focus()).toBeNull();
});

test("Summary: Python's numbers show in a panel while something is selected; × hides it", async ({ page }) => {
  await open(page, "gantt_plan");
  await expect(page.locator(".atl-summary")).toHaveCount(0);
  const summary = [{ layer: "tasks", columns: ["count", "total", "mean"], total: { count: "3", total: "30 d", mean: "10 d", open: "1 open" }, blocks: [{ title: "phase", rows: [{ count: "2", total: "16 d", mean: "8 d", label: "plan", color: "#4c78a8" }, { count: "1", total: "14 d", mean: "14 d", label: "build", color: "#f58518" }], more: 0 }] }];
  await page.evaluate((s) => {
    (window as any).__model.state._summary = s;
    (window as any).__model.emit("change:_summary");
  }, summary);
  const panel = page.locator(".atl-summary");
  await expect(panel).toContainText("3 selected");
  await expect(panel).toContainText("1 open: no duration");
  await expect(panel.locator(".atl-summary-all")).toContainText("30 d");
  await expect(panel).toContainText("by phase");
  await expect(panel.locator(".atl-summary-swatch")).toHaveCount(2);
  await panel.locator(".atl-summary-close").click();
  await expect(page.locator(".atl-summary")).toHaveCount(0);
  await page.evaluate((s) => {
    (window as any).__model.state._summary = s;
    (window as any).__model.emit("change:_summary");
  }, summary);
  await expect(page.locator(".atl-summary")).toHaveCount(1);
});

test("Annotate: a, then a drag, then text and Enter sends the note to Python; c joins two marks", async ({ page }) => {
  await open(page, "service_time");
  await view(page).click({ position: { x: 4, y: 4 } });
  const sent = (type: string) => page.evaluate((t) => (window as any).__log.filter((m: any) => m.type === t), type);
  await page.keyboard.press("a");
  await expect(page.locator(".atl-mode")).toContainText("Annotate");
  const a = await eventAt(page, 0, 10);
  const b = await eventAt(page, 0, 40);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, a.y + 2, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator(".atl-mode")).toHaveCount(0);
  const input = page.locator(".atl-note-input");
  await expect(input).toBeFocused();
  await input.fill("incident");
  await input.press("Enter");
  await expect(input).toHaveCount(0);
  const [note] = await sent("annotate");
  expect(note).toMatchObject({ text: "incident" });
  expect(note.x1).toBeGreaterThan(note.x0);
  expect(note.lane).not.toBeNull(); // the drag stayed in one lane
  // Esc drops a note
  await page.keyboard.press("a");
  await page.mouse.click(b.x, b.y);
  await page.locator(".atl-note-input").press("Escape");
  expect(await sent("annotate")).toHaveLength(1);
  // c on a mark, then on another
  await page.mouse.move(a.x, a.y);
  await expect(page.locator(".atl-tooltip.atl-show")).toBeVisible();
  await page.keyboard.press("c");
  await expect(page.locator(".atl-mode")).toContainText("Connect");
  await page.mouse.move(b.x, b.y);
  await expect(page.locator(".atl-tooltip.atl-show")).toBeVisible();
  await page.keyboard.press("c");
  const [link] = await sent("connect");
  expect(link.a.index).not.toBe(link.b.index);
  // what Python sends back is drawn (no error), and pages draw it too
  await page.evaluate((n) => {
    (window as any).__model.state._notes = n;
    (window as any).__model.emit("change:_notes");
  }, { bands: [{ x0: note.x0, x1: note.x1, point: false, lane: note.lane, text: "incident", color: null }], arrows: [] });
  expect(await view(page).evaluate((root: any) => root.__view.notes.bands.length)).toBe(1);
});

/** Where bar `index` of the first intervals layer starts or ends (page px). */
async function barEdge(page: Page, index: number, side: "start" | "end"): Promise<{ x: number; y: number }> {
  const mid = await barAt(page, 0, index);
  const box = await stageBox(page);
  const x = await view(page).evaluate((root: any, [i, s]) => {
    const v = root.__view;
    const d = v.bars[0].data;
    return v.plot().x + v.camera.toPx(s === "start" ? d.start[i] : d.end[i]);
  }, [index, side] as const);
  return { x: box.x + x, y: mid.y };
}

test("Measure: a drag between edges, a double-click on a bar, m; a measure's label selects it", async ({ page }) => {
  await open(page, "gantt_plan");
  const sent = (type: string) => page.evaluate((t) => (window as any).__log.filter((m: any) => m.type === t), type);
  await page.getByRole("button", { name: "Measure" }).click();
  expect(await state(page, "tool")).toBe("measure");
  // a drag from one bar's end to another's start, each taken from a few pixels off
  const a = await barEdge(page, 0, "end");
  const b = await barEdge(page, 4, "start");
  await page.mouse.move(a.x + 3, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x - 3, b.y, { steps: 6 });
  await page.mouse.up();
  const [drag] = await sent("measure");
  expect(drag.a).toMatchObject({ side: "end", index: expect.any(Number) });
  expect(drag.b).toMatchObject({ side: "start" });
  expect(drag.a.index).not.toBe(drag.b.index);
  // a double-click on a bar: its own length
  const mid = await barAt(page, 0, 4);
  await page.mouse.dblclick(mid.x, mid.y);
  const own = (await sent("measure"))[1];
  expect(own.a).toMatchObject({ side: "start", index: own.b.index });
  expect(own.b.side).toBe("end");
  // m, then Esc: nothing measured
  await page.mouse.move(a.x, a.y);
  await page.keyboard.press("m");
  await expect(page.locator(".atl-mode")).toContainText("Measure");
  await page.keyboard.press("Escape");
  await expect(page.locator(".atl-mode")).toHaveCount(0);
  expect(await sent("measure")).toHaveLength(2);
  // what Python sends back is drawn; its label shows the times and selects it
  const end = (x: number) => ({ x, r: null, lane: 0, side: "start", layer: "intervals", index: 0 });
  const span = await view(page).evaluate((root: any) => root.__view.bars[0].data.end[0] - root.__view.bars[0].data.start[0]);
  await page.evaluate((n) => {
    (window as any).__model.state._notes = n;
    (window as any).__model.emit("change:_notes");
  }, { measures: [{ a: end(0), b: { ...end(span), side: "end" }, span, events: null, lane: null, text: null, color: null, id: 0 }] });
  await expect.poll(() => view(page).evaluate((root: any) => root.__view.measureHits.length)).toBe(1);
  const hit = await view(page).evaluate((root: any) => root.__view.measureHits[0]);
  const box = await stageBox(page);
  const label = { x: box.x + hit.lx + hit.tw / 2, y: box.y + hit.y };
  await page.mouse.move(label.x, label.y);
  await expect(page.locator(".atl-tooltip.atl-show")).toContainText("plot.notes[0]");
  await page.mouse.click(label.x, label.y);
  const menu = page.locator(".atl-menu");
  await expect(menu).toBeVisible();
  await menu.getByRole("menuitem", { name: "Remove" }).click();
  expect(await sent("note_remove")).toEqual([expect.objectContaining({ id: 0 })]);
});

test("Measure: between two samples of a values layer, with the change in value", async ({ page }) => {
  await open(page, "latency_series");
  await page.getByRole("button", { name: "Measure" }).click();
  // two samples of the first lane's first line (at the same time as the second line's)
  const [a, b] = await view(page).evaluate((root: any) => {
    const v = root.__view;
    const vv = v.valueView();
    const box = root.querySelector(".atl-stage").getBoundingClientRect();
    return [10, 30].map((i) => {
      const p = v.values[0].position(i, vv);
      return { x: box.x + p.x, y: box.y + p.y, value: v.values[0].data.value[i] };
    });
  });
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.up();
  const [sent] = await page.evaluate(() => (window as any).__log.filter((m: any) => m.type === "measure"));
  expect(sent.a).toEqual({ layer: "values", index: 10, side: "start" });
  expect(sent.b).toEqual({ layer: "values", index: 30, side: "start" });
  // drawn as Python sends it back: the change in its label
  const end = (index: number, x: number, value: number) => ({ x, r: null, lane: 0, side: "start", layer: "values", index, value });
  await page.evaluate((n) => {
    (window as any).__model.state._notes = n;
    (window as any).__model.emit("change:_notes");
  }, { measures: [{ a: end(10, 0, a.value), b: end(30, 600, b.value), span: 600, events: null, change: b.value - a.value, lane: null, text: null, color: null, id: 0 }] });
  await expect.poll(() => view(page).evaluate((root: any) => root.__view.measureHits[0]?.text ?? "")).toContain("Δ");
});

test("Measure: places, bands that take room only when used, levels that hold while zooming", async ({ page }) => {
  await open(page, "gantt_plan");
  const setNotes = (n: unknown) =>
    page.evaluate((notes) => {
      (window as any).__model.state._notes = notes;
      (window as any).__model.emit("change:_notes");
    }, n);
  const before = await view(page).evaluate((root: any) => ({ y: root.__view.plot().y, axis: root.__view.axisH }));
  expect(before.y).toBe(before.axis);
  const [s0, e0, e1] = await view(page).evaluate((root: any) => {
    const d = root.__view.bars[0].data;
    return [d.start[0], d.end[0], d.end[1]];
  });
  const end = (x: number, side = "start") => ({ x, r: null, lane: 0, side, layer: "intervals", index: 0 });
  const m = (id: number, a: number, b: number, more: object = {}) => ({ a: end(a), b: end(b, "end"), span: b - a, events: null, lane: null, text: null, color: null, id, ...more });
  await setNotes({
    measures: [m(0, s0, e0), m(1, s0, e1), m(2, s0, e0, { at: "header" }), m(3, s0, e0, { at: "footer", text: "foot" }), m(4, s0, e0, { at: "middle" }), m(5, s0, e1, { level: 0 })],
  });
  const laid = () => view(page).evaluate((root: any) => root.__view.measureHits.map((d: any) => [d.m.id, d.place.split(" ")[0], d.k]));
  // this plot's lanes hold one level: the "auto" ones that do not fit go to the header,
  // after the header's own; the one given level 0 stays in the lane
  await expect.poll(laid).toEqual([
    [0, "header", 1],
    [1, "header", 2],
    [2, "header", 0],
    [3, "footer", 0],
    [4, "middle", 0],
    [5, "top", 0],
  ]);
  // the bands take room: the lanes start lower, and end higher
  const bands = await view(page).evaluate((root: any) => {
    const v = root.__view;
    const p = v.plot();
    return { y: p.y, bottom: p.y + p.h, axis: v.axisH, height: v.height, fs: v.fs };
  });
  const band = (levels: number) => 6 + bands.fs + 4 + (levels - 1) * (bands.fs + 8);
  expect(bands.y).toBe(bands.axis + band(3));
  expect(bands.bottom).toBe(bands.height - 8 - band(1));
  // zooming in and out changes no level
  const levels = await laid();
  for (const range of [[s0, s0 + (e0 - s0) / 50], [s0 - (e1 - s0) * 20, e1 + (e1 - s0) * 20]]) {
    await view(page).evaluate((root: any, r) => root.__view.setView(r), range);
    await expect.poll(laid).toEqual(levels);
  }
  // without measures the bands are gone
  await setNotes({});
  await expect.poll(() => view(page).evaluate((root: any) => root.__view.plot().y)).toBe(before.y);
});

test("Measure: moved by its line, its menu and keys; hidden from the Display panel", async ({ page }) => {
  await open(page, "gantt_plan");
  const [s0, e1] = await view(page).evaluate((root: any) => {
    const d = root.__view.bars[0].data;
    return [d.start[0], d.end[1]];
  });
  const end = (x: number, side = "start") => ({ x, r: null, lane: 0, side, layer: "intervals", index: 0 });
  await page.evaluate((n) => {
    (window as any).__model.state._notes = n;
    (window as any).__model.emit("change:_notes");
  }, { measures: [{ a: end(s0), b: end(e1, "end"), span: e1 - s0, events: null, lane: null, text: "wait", color: null, id: 0 }] });
  const changes = () => page.evaluate(() => (window as any).__log.filter((m: any) => m.type === "note_change").map(({ type, ...rest }: any) => rest));
  // where the measure is drawn (it may not be yet: wait for it with the poll below)
  const line = async () => {
    const d = await view(page).evaluate((root: any) => {
      const h = root.__view.measureHits[0];
      return h ? { x: (h.xa + h.xb) / 2, y: h.y, lx: h.lx, tw: h.tw, plotY: root.__view.plot().y } : null;
    });
    if (!d) throw new Error("the measure is not drawn");
    const box = await stageBox(page);
    return { ...d, x: box.x + d.x, y: box.y + d.y, label: box.x + d.lx + d.tw / 2, top: box.y + d.plotY };
  };
  await expect.poll(() => view(page).evaluate((root: any) => root.__view.measureHits[0]?.lx ?? null)).not.toBeNull();
  // its label selects it; the menu's Place moves it
  let at = await line();
  await page.mouse.click(at.label, at.y);
  const menu = page.locator(".atl-menu");
  await menu.getByRole("menuitemradio", { name: "Middle" }).click();
  expect(await changes()).toEqual([{ id: 0, at: "middle", level: null }]);
  await expect(menu).toBeHidden();
  // its label's place, from the menu
  at = await line();
  await page.mouse.click(at.label, at.y);
  await menu.getByRole("menuitemradio", { name: "Above" }).click();
  expect((await changes()).slice(1)).toEqual([{ id: 0, label: "above" }]);
  // still selected: keys move it a level, and 0 puts it back
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("0");
  expect((await changes()).slice(2)).toEqual([{ id: 0, at: "top", level: 1 }, { id: 0, at: "auto", level: null }]);
  // its line dragged above the lanes goes to the header
  at = await line();
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x, at.top - 4, { steps: 5 });
  await expect.poll(() => view(page).evaluate((root: any) => root.__view.measureHits[0].place)).toBe("header");
  await page.mouse.up();
  expect((await changes()).slice(4)).toEqual([{ id: 0, at: "header", level: 0 }]);
  // Enter edits its text
  await page.keyboard.press("Enter");
  const input = page.locator(".atl-note-input");
  await expect(input).toHaveValue("wait");
  await input.fill("queue {time}");
  await input.press("Enter");
  expect((await changes()).slice(5)).toEqual([{ id: 0, text: "queue {time}" }]);
  // the Display panel hides them all, and the bands with them
  await choose(page, "Display");
  const show = page.getByRole("checkbox", { name: "Show measures" });
  await expect(show).toBeChecked();
  await show.uncheck();
  await expect.poll(() => view(page).evaluate((root: any) => root.__view.measureHits.length)).toBe(0);
  await show.check();
  await expect.poll(() => view(page).evaluate((root: any) => root.__view.measureHits.length)).toBe(1);
});

test("Measure: its menu and its text box stay in the plot, also at the bottom", async ({ page }) => {
  await open(page, "gantt_plan");
  const [s0, e1] = await view(page).evaluate((root: any) => {
    const d = root.__view.bars[0].data;
    return [d.start[0], d.end[1]];
  });
  const end = (x: number, side = "start") => ({ x, r: null, lane: 0, side, layer: "intervals", index: 0 });
  await page.evaluate((n) => {
    (window as any).__model.state._notes = n;
    (window as any).__model.emit("change:_notes");
  }, { measures: [{ a: end(s0), b: end(e1, "end"), span: e1 - s0, events: null, lane: null, text: "at the bottom", color: null, id: 0, at: "footer" }] });
  await expect.poll(() => view(page).evaluate((root: any) => root.__view.measureHits[0]?.place)).toBe("footer");
  const d = await view(page).evaluate((root: any) => {
    const h = root.__view.measureHits[0];
    return { x: h.lx + h.tw / 2, y: h.y };
  });
  const stage = await stageBox(page);
  await page.mouse.click(stage.x + d.x, stage.y + d.y);
  const inside = async (selector: string) => {
    const box = (await page.locator(selector).boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(stage.y);
    expect(box.y + box.height).toBeLessThanOrEqual(stage.y + stage.height);
    expect(box.x + box.width).toBeLessThanOrEqual(stage.x + stage.width);
  };
  await expect(page.locator(".atl-menu")).toBeVisible();
  await inside(".atl-menu");
  await page.locator(".atl-menu").getByRole("menuitem", { name: "Edit text" }).click();
  await expect(page.locator(".atl-note-input")).toBeFocused();
  await inside(".atl-note-input");
});

test("Measure: a label above or below stays in sight, in the top lane and in the bands", async ({ page }) => {
  await open(page, "gantt_plan");
  const [s0, e0] = await view(page).evaluate((root: any) => {
    const d = root.__view.bars[0].data;
    return [d.start[0], d.end[0]];
  });
  const end = (x: number, side = "start") => ({ x, r: null, lane: 0, side, layer: "intervals", index: 0 });
  const m = (id: number, more: object) => ({ a: end(s0), b: end(e0, "end"), span: e0 - s0, events: null, lane: null, text: "label", color: null, id, ...more });
  for (const measures of [[m(0, { label: "above" })], [m(0, { label: "above", at: "header" })], [m(0, { label: "below", at: "footer" })]]) {
    await page.evaluate((n) => {
      (window as any).__model.state._notes = n;
      (window as any).__model.emit("change:_notes");
    }, { measures });
    await expect
      .poll(() =>
        view(page).evaluate((root: any) => {
          const v = root.__view;
          const d = v.measureHits[0];
          const p = v.plot();
          const top = p.y - v.measureBands.head;
          const bottom = p.y + p.h + v.measureBands.foot;
          return !!d && d.ly >= top && d.ly + v.fs + 4 <= bottom;
        }),
      )
      .toBe(true);
  }
});

test("Measure: its extension lines start at the bars it measures, in their own sub-rows", async ({ page }) => {
  await open(page, "schedule");
  // two bars of one lane that overlap, so in sub-rows of their own
  const pair = await view(page).evaluate((root: any) => {
    const d = root.__view.bars[0].data;
    for (let i = 0; i < d.count; i++)
      for (let j = i + 1; j < d.count && j < i + 40; j++)
        if (d.lane[i] === d.lane[j] && d.row[i] !== d.row[j] && root.__view.slot[d.lane[i]] >= 0) return { i, j, xi: d.start[i], xj: d.start[j], lane: d.lane[i] };
    return null;
  });
  expect(pair).not.toBeNull();
  const { i, j, xi, xj, lane } = pair!;
  const end = (x: number, index: number) => ({ x, r: null, lane, side: "start", layer: "intervals", index });
  await view(page).evaluate((root: any, [a, b]) => root.__view.camera.fit(Math.min(a, b) - Math.abs(b - a), Math.max(a, b) + Math.abs(b - a)), [xi, xj]);
  await page.evaluate((n) => {
    (window as any).__model.state._notes = n;
    (window as any).__model.emit("change:_notes");
  }, { measures: [{ a: end(xi, i), b: end(xj, j), span: xj - xi, events: null, lane: null, text: null, color: null, id: 0, at: "header" }] });
  await expect.poll(() => view(page).evaluate((root: any) => root.__view.measureHits[0]?.place)).toBe("header");
  // the dashed lines drawn, and the tops of the two bars
  const got = await view(page).evaluate((root: any, [a, b]) => {
    const v = root.__view;
    const starts: number[] = [];
    const proto = CanvasRenderingContext2D.prototype;
    const moveTo = proto.moveTo;
    proto.moveTo = function (this: CanvasRenderingContext2D, x: number, y: number) {
      if (this.getLineDash().join() === "3,2") starts.push(y);
      return moveTo.call(this, x, y);
    };
    try {
      v.renderFrame();
    } finally {
      proto.moveTo = moveTo;
    }
    const plot = v.plot();
    const bv = { left: v.camera.left, scale: v.camera.scale, plot, laneTop: plot.y - v.scrollY, rowTop: (r: number) => v.rowTop(r), rowH: (r: number) => v.rowH(r), maxBar: Math.max(16, Math.round(v.fs * 2.2)), sequence: false, slot: v.slot };
    const tops = [a, b].map((k) => {
      const box = v.bars[0].box(k, bv);
      return box.cy - box.h / 2;
    });
    return { starts, tops };
  }, [i, j]);
  expect(got.tops[0]).not.toBeCloseTo(got.tops[1], 0);
  expect(got.starts.sort((p, q) => p - q)).toEqual(got.tops.sort((p, q) => p - q).map((t) => expect.closeTo(t, 1)));
});

test("Measure: a rule's measure is selected alone; its changes, its level and Remove go to the rule", async ({ page }) => {
  await open(page, "measure_rules");
  const changes = () => page.evaluate(() => (window as any).__log.filter((m: any) => m.type === "note_change" || m.type === "note_remove").map(({ type, ...rest }: any) => ({ type, ...rest })));
  await expect.poll(() => view(page).evaluate((root: any) => root.__view.measureHits.length)).toBeGreaterThan(10);
  // the baseline's longest measure (offset 2), by its label
  const at = async (rule: string, group: number) => {
    const d = await view(page).evaluate(
      (root: any, [r, g]) => {
        const h = root.__view.measureHits.find((x: any) => x.m.rule === r && (x.m.group ?? 0) === g);
        return h ? { x: h.lx + h.tw / 2, y: h.ly + (root.__view.fs + 4) / 2, k: h.k, part: h.m.part, id: h.m.id } : null;
      },
      [rule, group] as const,
    );
    const box = await stageBox(page);
    return { ...d!, x: box.x + d!.x, y: box.y + d!.y };
  };
  const longest = await at("from", 2);
  expect(longest.k).toBe(2);
  await page.mouse.click(longest.x, longest.y);
  const menu = page.locator(".atl-menu");
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: /Remove the rule \(3 measures\)/ })).toBeVisible();
  // only this one is selected, and its ends do not move (they are the rule's)
  const selected = await view(page).evaluate((root: any) => root.__view.measureHits.filter((h: any) => h.m.id === root.__view.selectedMeasure && (h.m.part ?? null) === root.__view.selectedPart).length);
  expect(selected).toBe(1);
  expect(await view(page).evaluate((root: any) => root.__view.selectedPart)).toBe(longest.part);
  // a place from the menu goes to the whole rule; the measure stays selected
  await menu.getByRole("menuitemradio", { name: "Footer" }).click();
  expect((await changes()).at(-1)).toEqual({ type: "note_change", id: longest.id, at: "footer", level: null });
  // a level down the footer: the rule's level is its shortest measure's, this one's less 2
  await page.keyboard.press("ArrowDown");
  expect((await changes()).at(-1)).toEqual({ type: "note_change", id: longest.id, at: "footer", level: 1 });
  // Delete removes the rule
  await page.keyboard.press("Delete");
  expect((await changes()).at(-1)).toEqual({ type: "note_remove", id: longest.id });
});

test("Measure: a change between samples is selected by its label; it has no place, level or ends to move", async ({ page }) => {
  await open(page, "measure_values");
  const changes = () => page.evaluate(() => (window as any).__log.filter((m: any) => m.type === "note_change" || m.type === "note_remove" || m.type === "note_end").map(({ type, ...rest }: any) => ({ type, ...rest })));
  await expect.poll(() => view(page).evaluate((root: any) => root.__view.measureHits.length)).toBe(3);
  const label = () =>
    view(page).evaluate((root: any) => {
      const h = root.__view.measureHits.find((x: any) => x.m.kind === "value");
      return { x: h.lx + h.tw / 2, y: h.ly + (root.__view.fs + 4) / 2, id: h.m.id, xv: h.shape.xv, ya: h.shape.ya, yb: h.shape.yb };
    });
  const d = await label();
  const box = await stageBox(page);
  await page.mouse.click(box.x + d.x, box.y + d.y);
  const menu = page.locator(".atl-menu");
  await expect(menu).toBeVisible();
  expect(await view(page).evaluate((root: any) => root.__view.selectedMeasure)).toBe(d.id);
  // its look, but no place: it is drawn at its values
  await expect(menu.getByRole("menuitemradio", { name: "Above" })).toBeVisible();
  await expect(menu.getByRole("menuitemradio", { name: "Footer" })).toHaveCount(0);
  await menu.getByRole("menuitemradio", { name: "Above" }).click();
  expect((await changes()).at(-1)).toEqual({ type: "note_change", id: d.id, label: "above" });
  // no level to step to, and its line is not dragged
  const before = (await changes()).length;
  await page.keyboard.press("ArrowUp");
  const mid = { x: box.x + d.xv, y: box.y + (d.ya + d.yb) / 2 };
  await page.mouse.move(mid.x, mid.y);
  await page.mouse.down();
  await page.mouse.move(mid.x + 40, mid.y + 20, { steps: 4 });
  await page.mouse.up();
  expect((await changes()).length).toBe(before);
  // Delete removes it (the drag panned the plot 40 px: its label is there once drawn)
  await expect.poll(async () => (await label()).x).toBeCloseTo(d.x + 40, 0);
  const now = await label();
  await page.mouse.click(box.x + now.x, box.y + now.y);
  expect(await view(page).evaluate((root: any) => root.__view.selectedMeasure)).toBe(d.id);
  await page.keyboard.press("Delete");
  expect((await changes()).at(-1)).toEqual({ type: "note_remove", id: d.id });
});

test("Undo: Ctrl/Cmd+Z asks Python to take back a change of the selection, Shift for redo", async ({ page }) => {
  await open(page, "service_time");
  await view(page).click({ position: { x: 4, y: 4 } });
  await page.keyboard.press("ControlOrMeta+z");
  await page.keyboard.press("ControlOrMeta+Shift+z");
  const sent = await page.evaluate(() => (window as any).__log.filter((m: any) => m.type === "undo" || m.type === "redo").map((m: any) => m.type));
  expect(sent).toEqual(["undo", "redo"]);
});

test.describe("touch", () => {
  test.use({ hasTouch: true });

  test("a tap gives the plot the fingers; before it, a touch does not take them", async ({ page }) => {
    await open(page, "service_time");
    const focused = () => view(page).evaluate((root: HTMLElement) => root.contains(document.activeElement));
    expect(await focused()).toBe(false);
    const box = await stageBox(page);
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await expect.poll(focused).toBe(true);
    await expect(page.locator(".atl-notice")).toContainText("pinch to zoom");
    // a tap once it has them: a click as with a mouse (Pan: nothing selected)
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    expect(await picks(page)).toEqual([]);
  });
});

test("the header: counts without the renderer, one row also when narrow", async ({ page }) => {
  await open(page, "service_time");
  const info = page.locator(".atl-info");
  await expect(info).not.toContainText("webgl2");
  await expect(page.locator('.atl-toolbar button[aria-label="Pan"] .atl-icon')).toBeVisible();
  // the header stays one row
  const header = page.locator(".atl-header");
  expect((await header.boundingBox())!.height).toBeLessThan(36);
  const width = (w: number) => page.evaluate((px) => (document.getElementById("plot")!.style.width = `${px}px`), w);
  await width(560); // the counts shorten before the toolbar wraps
  await expect.poll(async () => (await header.boundingBox())!.height).toBeLessThan(36);
  expect(await info.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
});

test("the hint shows when the tool changes, then fades", async ({ page }) => {
  await open(page, "service_time");
  const hint = page.locator(".atl-hint");
  await expect(hint).not.toHaveClass(/atl-shown/);
  await page.keyboard.press("z"); // the plot has no focus yet: click into it first
  await view(page).click({ position: { x: 4, y: 4 } });
  await page.keyboard.press("z");
  await expect(hint).toHaveClass(/atl-shown/);
  await expect(hint).toContainText("zoom to a time range");
  await expect(hint).not.toHaveClass(/atl-shown/, { timeout: 4000 });
});

test("the ⋯ menu: arrow keys move, Esc closes, entries act, Mouse and keys names the renderer", async ({ page }) => {
  await open(page, "service_time");
  const more = page.locator('.atl-toolbar button[aria-label="More"]');
  const menu = page.locator('.atl-toolbar-menu[aria-label="More"]');
  await more.click();
  await expect(menu).toBeVisible();
  await expect(more).toHaveAttribute("aria-expanded", "true");
  // Previous view is grayed (no zoom yet): focus starts on the next entry
  await expect(menu.locator('button[aria-label="Previous view"]')).toBeDisabled();
  await expect(menu.locator('button[aria-label="Legend"]')).toBeFocused();
  await expect(menu.locator('button[aria-label="Legend"]')).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("ArrowDown");
  await expect(menu.locator('button[aria-label="Display"]')).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(more).toHaveAttribute("aria-expanded", "false");
  await choose(page, "Mouse and keys");
  await expect(page.locator(".atl-help-foot")).toContainText("Drawn with");
});

test("toolbar=: some buttons, none (the keys still work), or shown on hover", async ({ page }) => {
  await open(page, "service_routes"); // has a selection: Clear shows
  const set = (value: unknown) =>
    page.evaluate((v) => {
      (window as any).__model.state.toolbar = v;
      (window as any).__model.emit("change:toolbar");
    }, value);
  const visible = () =>
    page.locator(".atl-toolbar button").evaluateAll((bs) => bs.filter((b) => (b as HTMLElement).offsetParent && !b.closest(".atl-popover")).map((b) => b.getAttribute("aria-label")));
  expect(await visible()).toEqual(["Pan", "Zoom", "Select", "Measure", "Time", "Order", "Whole timeline", "Clear the selection", "Full screen", "More"]);
  await set(["pan", "zoom", "home"]);
  expect(await visible()).toEqual(["Pan", "Zoom", "Whole timeline"]);
  // the last tool shown keeps the group's rounded end
  await expect(page.locator('.atl-toolbar button[aria-label="Zoom"]')).toHaveClass(/atl-last/);
  await set(false);
  expect(await visible()).toEqual([]);
  await view(page).click({ position: { x: 4, y: 4 } });
  await page.keyboard.press("z");
  expect(await state(page, "tool")).toBe("zoom");
  await page.keyboard.press("e"); // the Export menu still opens
  await expect(page.locator(".atl-export-menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await set("hover");
  await page.mouse.move(5, 700); // away, and the focus elsewhere
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const opacity = () => page.locator(".atl-toolbar").evaluate((el) => getComputedStyle(el).opacity);
  await expect.poll(opacity).toBe("0");
  const box = (await page.locator(".atl-stage").boundingBox())!;
  await page.mouse.move(box.x + 100, box.y + 50);
  await expect.poll(opacity).toBe("1");
  await set(true);
  expect(await visible()).toContain("More");
});

test("a subtitle under the title and a caption under the plot; a set height stays the whole plot's", async ({ page }) => {
  await open(page, "service_time");
  const set = (name: string, value: unknown) =>
    page.evaluate(([n, v]) => {
      (window as any).__model.state[n as string] = v;
      (window as any).__model.emit(`change:${n}`);
    }, [name, value] as const);
  await set("height", 420);
  const root = view(page);
  const height = async () => (await root.boundingBox())!.height;
  expect(await height()).toBeCloseTo(420, 0);
  await expect(page.locator(".atl-subtitle")).toBeHidden();
  await set("subtitle", "Requests on 12 October");
  await set("caption", "Source: gateway logs");
  const sub = (await page.locator(".atl-subtitle").boundingBox())!;
  const title = (await page.locator(".atl-title").boundingBox())!;
  expect(sub.y).toBeGreaterThanOrEqual(title.y + title.height - 4); // its own row
  const stage = (await page.locator(".atl-stage").boundingBox())!;
  const caption = (await page.locator(".atl-caption").boundingBox())!;
  expect(caption.y).toBeGreaterThanOrEqual(stage.y + stage.height - 1);
  await expect(page.locator(".atl-caption")).toHaveText("Source: gateway logs");
  expect(await height()).toBeCloseTo(420, 0);
  // read with the plot: the subtitle, the plot's description and the caption
  const ids = await root.getAttribute("aria-describedby");
  expect(ids?.split(" ")).toHaveLength(3);
  // Python's SVG is asked for the picture's whole height: the stage and the three bands
  const asked = await root.evaluate((r: any) => ({ req: r.__view.figureRequest(), h: r.__view.height, fs: r.__view.fs }));
  expect(asked.req.height).toBe(asked.h + Math.round(asked.fs * 2.4) + Math.round(asked.fs * 1.7) + Math.round(asked.fs * 2.2));
  await set("caption", "");
  await expect(page.locator(".atl-caption")).toBeHidden();
  expect(await height()).toBeCloseTo(420, 0);
});

test("data with an order only: a measure goes from mark to mark; annotations say why not", async ({ page }) => {
  await open(page, "order_only");
  await page.locator('.atl-toolbar button[aria-label="Measure"]').click();
  // from the first event to a place with no mark near (another lane, far right): each end
  // is a mark, the nearest in sight
  const a = await eventAt(page, 0, 0);
  const stage = await stageBox(page);
  await page.mouse.move(a.x + 2, a.y);
  await page.mouse.down();
  await page.mouse.move(stage.x + stage.width - 30, a.y + 40, { steps: 6 });
  await page.mouse.up();
  const sent = await page.evaluate(() => (window as any).__log.filter((m: any) => m.type === "measure"));
  expect(sent).toHaveLength(1);
  expect(sent[0].a).toEqual(expect.objectContaining({ layer: "events", index: 0 }));
  expect(sent[0].b).toEqual(expect.objectContaining({ layer: "events" }));
  expect(sent[0].b.index).toBeGreaterThan(0);
  expect(sent[0].b.x).toBeUndefined();
  // Shift asks for a free end elsewhere: here there is none to give, so still a mark
  await page.keyboard.down("Shift");
  await page.mouse.move(a.x + 2, a.y);
  await page.mouse.down();
  await page.mouse.move(stage.x + stage.width - 30, a.y + 40, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up("Shift");
  const again = await page.evaluate(() => (window as any).__log.filter((m: any) => m.type === "measure").at(-1));
  expect(again.b.layer).toBe("events");
  // a: Python places annotations at times, which this data has not
  await page.keyboard.press("a");
  await expect(page.locator(".atl-notice")).toContainText("order only");
  expect(await page.evaluate(() => (window as any).__log.some((m: any) => m.type === "annotate"))).toBe(false);
  // a note Python could not keep: the plot says why
  await page.evaluate(() => (window as any).__model.message({ type: "notice", text: "Not kept: a reason" }));
  await expect(page.locator(".atl-notice")).toContainText("Not kept: a reason");
});

test("Measure: a drag from its label moves it at once; a click or right-click opens its menu, beside the label", async ({ page }) => {
  await open(page, "gantt_plan");
  const [s0, e1] = await view(page).evaluate((root: any) => {
    const d = root.__view.bars[0].data;
    return [d.start[0], d.end[1]];
  });
  const end = (x: number, side = "start") => ({ x, r: null, lane: 0, side, layer: "intervals", index: 0 });
  await page.evaluate((n) => {
    (window as any).__model.state._notes = n;
    (window as any).__model.emit("change:_notes");
  }, { measures: [{ a: end(s0), b: end(e1, "end"), span: e1 - s0, events: null, lane: null, text: "wait", color: null, id: 0 }] });
  await expect.poll(() => view(page).evaluate((root: any) => root.__view.measureHits[0]?.lx ?? null)).not.toBeNull();
  const changes = () => page.evaluate(() => (window as any).__log.filter((m: any) => m.type === "note_change").map(({ type, ...rest }: any) => rest));
  const label = async () => {
    // after a frame or two: a drag's preview is drawn back where the measure is
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    const d = await view(page).evaluate((root: any) => {
      const h = root.__view.measureHits[0];
      return { x: h.lx + h.tw / 2, y: h.ly + root.__view.fs / 2 + 2, left: h.lx, right: h.lx + h.tw, plotY: root.__view.plot().y };
    });
    const box = await stageBox(page);
    return { x: box.x + d.x, y: box.y + d.y, left: box.x + d.left, right: box.x + d.right, top: box.y + d.plotY };
  };
  const menu = page.locator(".atl-menu");
  // not selected: a drag from its label moves it at once, with no menu in the way
  let at = await label();
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await expect(menu).toBeHidden(); // a press selects; it opens nothing yet
  await page.mouse.move(at.x, at.top - 4, { steps: 5 });
  await expect(menu).toBeHidden();
  await page.mouse.up();
  expect(await changes()).toEqual([{ id: 0, at: "header", level: 0 }]);
  await expect(menu).toBeHidden();
  // a click (no drag) opens its menu, beside its label: not over the lanes under it
  at = await label();
  await page.mouse.click(at.x, at.y);
  await expect(menu).toBeVisible();
  const m = (await menu.boundingBox())!;
  expect(m.x >= at.right || m.x + m.width <= at.left).toBe(true);
  // a drag from the label with the menu open closes the menu and moves the measure
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x, at.top + 60, { steps: 5 });
  await expect(menu).toBeHidden();
  await page.mouse.up();
  expect((await changes()).length).toBe(2);
  // a right-click on its label opens the menu too
  at = await label();
  await page.mouse.click(at.x, at.y, { button: "right" });
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
});

test("the plot is a figure named by its title and described by what it shows", async ({ page }) => {
  await open(page, "gantt_plan");
  const root = page.locator(".atl-root");
  await expect(root).toHaveAttribute("role", "figure");
  await expect(root).toHaveAttribute("aria-label", "Project plan");
  // read with it: the subtitle, the plot's description (Timeline.describe), the caption
  const read = await root.evaluate((el) =>
    (el.getAttribute("aria-describedby") ?? "").split(" ").map((id) => document.getElementById(id)?.textContent ?? ""),
  );
  expect(read).toHaveLength(3);
  expect(read[0]).toBe("Release 2.0, as of 12 October");
  expect(read[1]).toMatch(/^Gantt chart\. 9 tasks on 9 lanes \(Requirements, /);
  expect(read[2]).toMatch(/^Source: the project's tracker/);
  // not drawn: it takes no room
  const box = await page.locator(".atl-description").boundingBox();
  expect(box!.width).toBeLessThanOrEqual(1);
  // alt= (a new _description) replaces it
  await page.evaluate(() => {
    (window as any).__model.state._description = "Nine tasks from September to November.";
    (window as any).__model.emit("change:_description");
  });
  await expect(page.locator(".atl-description")).toHaveText("Nine tasks from September to November.");
});

test("finish: a keyboard focus ring in the accent color; tabular digits in tooltips and counts", async ({ page, browserName }) => {
  await open(page, "service_time");
  const root = page.locator(".atl-root");
  // a click focuses the plot quietly (its 1 px border); the keyboard shows the accent ring
  await page.locator(".atl-stage").click({ position: { x: 300, y: 120 } });
  const shadow = () => root.evaluate((el) => getComputedStyle(el).boxShadow);
  const accent = await root.evaluate((el) => {
    const probe = document.createElement("span");
    probe.style.color = getComputedStyle(el).getPropertyValue("--atl-accent");
    el.append(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  });
  expect(await shadow()).not.toContain(accent);
  // Tab from a button before the plot in Chromium (Tab from the point clicked would reach a
  // legend entry next); elsewhere focus and a key (WebKit's Tab skips all but links and
  // fields on macOS; Firefox's goes on from where the focus was, inside the plot)
  await page.evaluate(() => {
    const before = document.createElement("button");
    before.textContent = "before";
    document.body.prepend(before);
    before.focus();
  });
  if (browserName !== "chromium") {
    await root.focus();
    await page.keyboard.press("Shift");
  } else await page.keyboard.press("Tab");
  await expect(root).toBeFocused();
  expect(await shadow()).toContain(accent);
  expect(await shadow()).toContain("2px");
  for (const sel of [".atl-tooltip", ".atl-info"]) {
    expect(await page.locator(sel).evaluate((el) => getComputedStyle(el).fontVariantNumeric)).toBe("tabular-nums");
  }
});

test("an empty view says so, with the time it shows and Show all", async ({ page }) => {
  await open(page, "story_wrapped");
  const empty = page.locator(".atl-empty");
  await expect(empty).toBeHidden();
  // an hour in the gap between the first two events
  await view(page).evaluate((root: any) => {
    const v = root.__view;
    const t = v.layers[0].data.time;
    const mid = (t[0] + t[1]) / 2;
    const hour = 3600 / ({ s: 1, ms: 1e-3, us: 1e-6, ns: 1e-9, "": 1e-9 } as any)[v.spec.time.unit];
    v.zoomTo([mid, mid + hour]);
  });
  await expect(empty).toBeVisible();
  await expect(empty).toContainText(/^No events between \d\d:\d\d and \d\d:\d\d on [A-Z][a-z]{2} \d+, 2026/);
  // in the plot, not over the lane names or the axis
  const box = (await empty.boundingBox())!;
  const stage = await stageBox(page);
  const plot = await view(page).evaluate((root: any) => root.__view.plot());
  expect(box.x).toBeCloseTo(stage.x + plot.x, 0);
  expect(box.y).toBeCloseTo(stage.y + plot.y, 0);
  await empty.getByRole("button", { name: "Show all" }).click();
  await expect(empty).toBeHidden();
  await expect(page.locator('.atl-toolbar button[aria-label="Whole timeline"]')).toBeDisabled();
});

test("Loading… shows while levels or windows are on their way, not for a moment", async ({ page }) => {
  await open(page, "service_time");
  const loading = page.locator(".atl-loading");
  // a layer sent as levels whose window has not come: it draws its events meanwhile
  const waiting = (on: boolean) =>
    view(page).evaluate((root: any, on: boolean) => {
      const v = root.__view;
      v.layers[0].detail = { waiting: on, changed: false, frame: () => "raw" };
      v.requestRender();
    }, on);
  // when it shows, measured in the page (a slow machine's round trips do not count)
  await page.evaluate(() => {
    const w = window as any;
    w.__waitFrom = performance.now();
    w.__shownAt = null;
    new MutationObserver((_, obs) => {
      const el = document.querySelector(".atl-loading") as HTMLElement | null;
      if (el && !el.hidden) {
        w.__shownAt = performance.now();
        obs.disconnect();
      }
    }).observe(document.querySelector(".atl-stage")!, { subtree: true, childList: true, attributes: true });
  });
  await waiting(true);
  await expect(loading).toBeVisible();
  // not at once: a quick answer shows nothing
  const after = await page.evaluate(() => (window as any).__shownAt - (window as any).__waitFrom);
  expect(after).toBeGreaterThanOrEqual(300);
  await expect(loading).toHaveText("Loading…");
  await expect(page.locator(".atl-empty")).toHaveCount(0); // waiting is not empty
  await waiting(false);
  await expect(loading).toBeHidden();
});

test("forced colors (Windows high contrast): the plot takes the system's colors, the data keep theirs", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "only Chromium emulates forced colors");
  await page.emulateMedia({ forcedColors: "active", colorScheme: "dark" });
  await open(page, "service_time");
  const theme = await view(page).evaluate((root: any) => root.__view.theme);
  // every color resolved to #rrggbb (the drawing code parses them), from system colors
  for (const key of ["bg", "text", "muted", "grid", "select", "accent", "over"]) expect(theme[key]).toMatch(/^#[0-9a-f]{6}$/);
  const system = await page.evaluate(() => {
    const s = document.createElement("span");
    s.style.setProperty("forced-color-adjust", "none");
    document.body.append(s);
    const as = (c: string) => ((s.style.color = c), getComputedStyle(s).color);
    const out = { canvas: as("Canvas"), text: as("CanvasText") };
    s.remove();
    return out;
  });
  const rgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")})`;
  expect(rgb(theme.bg)).toBe(system.canvas);
  expect(rgb(theme.text)).toBe(system.text);
  // the legend's swatches keep the data's colors
  const fills = await page.locator(".atl-legend svg").evaluateAll((els) => els.map((e) => getComputedStyle(e).forcedColorAdjust));
  expect(fills.length).toBeGreaterThan(1);
  expect(new Set(fills)).toEqual(new Set(["none"]));
  // back to normal colors: the theme follows
  await page.emulateMedia({ forcedColors: "none", colorScheme: "light" });
  await expect.poll(() => view(page).evaluate((root: any) => root.__view.theme.bg)).toBe("#ffffff");
});

test("motion: jumps glide to where they go; the wheel stops a glide; reduced motion and animate=False cut", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await open(page, "service_time");
  const cam = () => view(page).evaluate((root: any) => ({ left: root.__view.camera.left, span: root.__view.camera.span, gliding: root.__view.isGliding }));
  const home = await cam();
  // a range: the view glides there, and is there in the end (each jump and what follows it
  // in one call in the page: a slow machine's round trips would outlast a glide)
  const target = await view(page).evaluate((root: any) => {
    const v = root.__view;
    const a = v.camera.left + v.camera.span * 0.4;
    const b = a + v.camera.span * 0.1;
    v.zoomTo([a, b]);
    return { a, b, gliding: v.isGliding, span: v.camera.span };
  });
  expect(target.gliding).toBe(true);
  expect(target.span).toBeGreaterThan((target.b - target.a) * 1.5); // not there at once
  await expect.poll(async () => (await cam()).gliding).toBe(false);
  const end = await cam();
  expect(end.left).toBeCloseTo(target.a, 3);
  expect(end.span).toBeCloseTo(target.b - target.a, 3);
  // Home glides back; the wheel takes over: the glide stops where it is
  const stopped = await view(page).evaluate((root: any) => {
    const v = root.__view;
    v.resetView();
    const gliding = v.isGliding;
    v.stage.dispatchEvent(new WheelEvent("wheel", { deltaY: 0, bubbles: true, cancelable: true }));
    return { gliding, after: v.isGliding, span: v.camera.span };
  });
  expect(stopped.gliding).toBe(true);
  expect(stopped.after).toBe(false);
  expect(stopped.span).toBeLessThan(home.span * 0.999);
  // animate=False: a cut
  await page.evaluate(() => {
    (window as any).__model.state.animate = false;
    (window as any).__model.emit("change:animate");
  });
  await page.locator('.atl-toolbar button[aria-label="Whole timeline"]').click();
  const cut = await cam();
  expect(cut.gliding).toBe(false);
  expect(cut.span).toBeCloseTo(home.span, 3);
  // the reader's system asks for less motion: a cut, also with animate on
  await page.evaluate(() => {
    (window as any).__model.state.animate = true;
    (window as any).__model.emit("change:animate");
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.keyboard.press("+");
  expect((await cam()).gliding).toBe(false);
});

test("motion: between Time and Order the marks move from where they were to where they go", async ({ page }) => {
  for (const scene of ["service_time", "gantt_plan"]) {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await open(page, scene);
    // each mark's place on screen before the switch and right after it, in one call in the
    // page (a slow machine's round trips would let frames pass), and at the end
    await view(page).evaluate((root: any) => {
      root.__places = () => {
        const v = root.__view;
        const px = (x: number) => (x - v.camera.left) * v.camera.scale;
        const ev = v.layers.flatMap((l: any) => Array.from(v.xsrc(l) as Float64Array, px));
        const bars = v.bars.flatMap((b: any) => Array.from(b.ends(v.xscale === "order")[0] as Float64Array, px));
        return [...ev, ...bars] as number[];
      };
    });
    const { before, first, start } = await view(page).evaluate((root: any) => {
      const before = root.__places();
      root.__view.setXScale("order", true);
      return { before, first: root.__places(), start: root.__view.isMorphing };
    });
    expect(start).toBe(true);
    for (let i = 0; i < before.length; i++) expect(first[i]).toBeCloseTo(before[i], 1); // nothing jumps
    await expect.poll(() => view(page).evaluate((root: any) => root.__view.isMorphing)).toBe(false);
    const after: number[] = await view(page).evaluate((root: any) => root.__places());
    expect(after.some((x, i) => Math.abs(x - before[i]) > 5)).toBe(true);
    // a step back finishes a move under way first; with reduced motion the switch cuts
    await page.emulateMedia({ reducedMotion: "reduce" });
    const cut = await view(page).evaluate((root: any) => {
      const v = root.__view;
      v.setXScale("time", true);
      // the marks are at their times again: nothing of a move is left
      const events = v.layers.every((l: any) => v.xsrc(l) === l.data.time);
      const bars = v.bars.every((b: any) => b.ends(false)[0] === b.data.start);
      return { morphing: v.isMorphing, events, bars };
    });
    expect(cut).toEqual({ morphing: false, events: true, bars: true });
  }
});

test("legend: a click hides a category at once, a double-click or Alt-click shows only it, the keys too", async ({ page }) => {
  await open(page, "service_time");
  const entry = (label: string) => page.locator(".atl-legend-row[role=checkbox]", { hasText: label });
  await expect(page.locator(".atl-legend-row[role=checkbox]")).toHaveCount(3); // level; not the symbols
  await expect(entry("info")).toHaveAttribute("aria-checked", "true");
  // the events drawn, and the header's count, in the frame after
  const drawn = () =>
    view(page).evaluate(
      (root: any) =>
        new Promise<{ marks: number; info: string }>((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done({ marks: root.__view.layers.reduce((n: number, l: any) => n + l.draw.visibleCount, 0), info: root.__view.infoText }))),
        ),
    );
  const all = await drawn();
  // a click: hidden at once in the legend and the plot; Python hears of it once
  await page.evaluate(() => ((window as any).__log.length = 0));
  await entry("info").click();
  await expect(entry("info")).toHaveAttribute("aria-checked", "false");
  const fewer = await drawn();
  expect(fewer.marks).toBeLessThan(all.marks);
  expect(fewer.marks).toBeGreaterThan(0);
  expect(fewer.info).not.toBe(all.info); // counts the events drawn
  await expect.poll(() => state(page, "hidden")).toEqual({ level: ["info"] });
  // a double-click: only this one (one setting sent, not three)
  await entry("error").dblclick();
  await expect.poll(() => state(page, "hidden")).toEqual({ level: ["info", "warning"] });
  await page.waitForTimeout(400);
  const sent = await page.evaluate(() => (window as any).__log.filter((m: any) => m.set === "hidden").length);
  expect(sent).toBe(2);
  // again on the only one shown: all shown
  await entry("error").click({ modifiers: ["Alt"] });
  await expect.poll(() => state(page, "hidden")).toEqual({});
  expect((await drawn()).marks).toBe(all.marks);
  // the keys: Space hides, Alt-Enter shows only; the plot's keys do not see them
  await entry("warning").focus();
  await page.keyboard.press(" ");
  await expect.poll(() => state(page, "hidden")).toEqual({ level: ["warning"] });
  await page.keyboard.press("Alt+Enter");
  await expect.poll(() => state(page, "hidden")).toEqual({ level: ["info", "error"] });
  expect(await state(page, "tool")).toBe("pan");
  // Python's setting shows in the legend
  await page.evaluate(() => {
    const m = (window as any).__model;
    m.state.hidden = {};
    m.emit("change:hidden");
  });
  await expect(entry("info")).toHaveAttribute("aria-checked", "true");
});

test("legend: a story hides the boxes of hidden events with their marks", async ({ page }) => {
  await open(page, "story_incident");
  // the boxes drawn, by each one's category (in the frame after)
  const boxes = () =>
    view(page).evaluate(
      (root: any) =>
        new Promise<string[]>((done) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              const v = root.__view;
              const legend = v.spec.layers[0].color.legend;
              done(v.stemHits.map((h: any) => legend.items[v.layers[h.layer].data.codes[h.index]].label));
            }),
          ),
        ),
    );
  const all = await boxes();
  expect(all).toContain("alert");
  await page.locator(".atl-legend-row[role=checkbox]", { hasText: "alert" }).click();
  const after = await boxes();
  expect(after).not.toContain("alert");
  expect(after.length).toBeGreaterThan(0);
  await page.screenshot({ path: "test-results/shots/story_hidden.png" });
});

test("legend: hovering an entry dims the other categories; leaving, or hiding it, undims", async ({ page }) => {
  await open(page, "service_time");
  const entry = (label: string) => page.locator(".atl-legend-row[role=checkbox]", { hasText: label });
  // per category, how many of the layer's events are dimmed (FLAG_DIM), in the frame after
  const dimmed = () =>
    view(page).evaluate(
      (root: any) =>
        new Promise<Record<string, number>>((done) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              const v = root.__view;
              const l = v.layers[0];
              const items = v.spec.layers[0].color.legend.items;
              const out: Record<string, number> = {};
              for (let i = 0; i < l.data.count; i++) {
                const label = items[l.data.codes[i]].label;
                out[label] = (out[label] ?? 0) + ((l.draw.sf.data[4 * i + 1] & 32) !== 0 ? 1 : 0);
              }
              done(out);
            }),
          ),
        ),
    );
  expect(Object.values(await dimmed()).every((n) => n === 0)).toBe(true);
  await entry("error").hover();
  const on = await dimmed();
  expect(on.error).toBe(0);
  expect(on.info).toBeGreaterThan(0);
  expect(on.warning).toBeGreaterThan(0);
  await page.screenshot({ path: "test-results/shots/legend_hover.png" });
  // a click hides it: nothing is dimmed (it would leave nothing bright)
  await entry("error").click();
  expect(Object.values(await dimmed()).every((n) => n === 0)).toBe(true);
  await entry("error").click();
  // the pointer leaves: nothing is dimmed
  await page.mouse.move(5, 5);
  expect(Object.values(await dimmed()).every((n) => n === 0)).toBe(true);
  // the keyboard's focus dims as the pointer does
  await entry("info").focus();
  const keys = await dimmed();
  expect(keys.info).toBe(0);
  expect(keys.error).toBeGreaterThan(0);
});

test("legend: hovering an entry of a story dims the other boxes", async ({ page }) => {
  await open(page, "story_incident");
  await page.locator(".atl-legend-row[role=checkbox]", { hasText: "action" }).hover();
  await page.waitForTimeout(100);
  await page.screenshot({ path: "test-results/shots/story_hover.png" });
});

test("legend: where it goes (right, top, bottom, or above a narrow plot), with counts; l keeps its place", async ({ page }) => {
  const set = (k: string, v: unknown) =>
    page.evaluate(([k, v]) => {
      const m = (window as any).__model;
      m.state[k] = v;
      m.emit(`change:${k}`);
    }, [k, v] as const);
  const where = () =>
    page.evaluate(() => {
      const legend = document.querySelector<HTMLElement>(".atl-legend")!;
      const stage = document.querySelector<HTMLElement>(".atl-stage")!.getBoundingClientRect();
      const r = legend.getBoundingClientRect();
      if (legend.style.display === "none") return "hidden";
      if (legend.classList.contains("atl-legend-column")) return "right";
      return r.bottom <= stage.top + 1 ? "top" : r.top >= stage.bottom - 1 ? "bottom" : "over";
    });
  await page.goto("/test/visual/harness.html?scene=service_time&renderer=webgl2&width=900&height=420");
  await page.waitForFunction(() => (window as any).__perf?.frame_ms !== undefined, null, { timeout: 15_000 });
  expect(await where()).toBe("right");
  const plotW = () => view(page).evaluate((root: any) => root.__view.plot().w);
  const wide = await plotW();
  await set("legend", "top");
  expect(await where()).toBe("top");
  expect(await plotW()).toBeGreaterThan(wide); // the column's room is the plot's
  // the plot keeps its height: the stage gives the band its room
  const total = () => page.evaluate(() => document.querySelector<HTMLElement>(".atl-root")!.getBoundingClientRect().height);
  const h = await total();
  await set("legend", "bottom");
  expect(await where()).toBe("bottom");
  expect(Math.abs((await total()) - h)).toBeLessThan(2);
  await set("legend_counts", true);
  await expect(page.locator(".atl-legend-count").first()).toBeVisible();
  await page.screenshot({ path: "test-results/shots/legend_bottom.png" });
  // l hides it and shows it again where it was; Python hears of both
  await view(page).focus();
  await page.keyboard.press("l");
  expect(await where()).toBe("hidden");
  await expect.poll(() => state(page, "legend")).toBe(false);
  await page.keyboard.press("l");
  expect(await where()).toBe("bottom");
  await expect.poll(() => state(page, "legend")).toBe("bottom");
  // narrow: "auto" goes above the plot
  await set("legend", true);
  await page.setViewportSize({ width: 520, height: 700 });
  await page.evaluate(() => (document.getElementById("plot")!.style.width = "480px"));
  await expect.poll(where).toBe("top");
  await page.screenshot({ path: "test-results/shots/legend_narrow.png" });
});

test("legend: many categories have a search box that finds the others; found ones hide too", async ({ page }) => {
  await open(page, "many_categories");
  const rows = page.locator(".atl-legend-row[role=checkbox]");
  await expect(rows).toHaveCount(16);
  await expect(page.locator(".atl-legend-more")).toHaveText("+24 more");
  const search = page.locator(".atl-legend-search");
  await expect(search).toHaveAttribute("placeholder", "Find among 40");
  await search.fill("host-3");
  await expect(rows).toHaveCount(10); // host-30 … host-39
  await expect(rows.first()).toContainText("host-30");
  // the plot's keys do not see what is typed (l would hide the legend)
  await search.press("l");
  await expect(page.locator(".atl-legend")).toBeVisible();
  await expect(search).toHaveValue("host-3l");
  await search.fill("host-3");
  // a found entry hides, and stays hidden when the search changes
  await rows.first().click();
  await expect.poll(() => state(page, "hidden")).toEqual({ host: ["host-30"] });
  await search.fill("host-30");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toHaveAttribute("aria-checked", "false");
  await search.fill("nothing");
  await expect(page.locator(".atl-legend-more")).toHaveText("No match");
  await page.screenshot({ path: "test-results/shots/legend_search.png" });
  await search.press("Escape");
  await expect(rows).toHaveCount(16);
});

test("legend: a drag across the color bar shows a range at once; a double-click, a click or Escape shows all; the arrows move its ends", async ({ page }) => {
  await open(page, "colored_numbers");
  const bar = page.locator(".atl-legend-bar[role=slider]");
  await expect(bar).toHaveCount(1);
  const drawn = () =>
    view(page).evaluate(
      (root: any) =>
        new Promise<{ marks: number; info: string }>((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done({ marks: root.__view.layers.reduce((n: number, l: any) => n + l.draw.visibleCount, 0), info: root.__view.infoText }))),
        ),
    );
  const all = await drawn();
  const box = (await bar.boundingBox())!;
  const y = box.y + box.height / 2;
  // a drag: the marks outside are hidden while it moves; Python hears of it once it settles
  await page.evaluate(() => ((window as any).__log.length = 0));
  await page.mouse.move(box.x + box.width * 0.2, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.35, y, { steps: 4 });
  const moving = await drawn();
  expect(moving.marks).toBeLessThan(all.marks);
  await page.mouse.move(box.x + box.width * 0.5, y, { steps: 4 });
  await page.mouse.up();
  const fewer = await drawn();
  expect(fewer.marks).toBeLessThan(all.marks);
  expect(fewer.marks).toBeGreaterThan(moving.marks);
  expect(fewer.info).not.toBe(all.info); // counts the events drawn
  const ends = page.locator(".atl-legend-ends > span");
  const [a, b] = await ends.allTextContents();
  expect(Number(a.replace(/\s/g, ""))).toBeLessThan(Number(b.replace(/\s/g, ""))); // the range's ends
  await expect(page.locator(".atl-legend-window")).toBeVisible();
  await expect.poll(() => state(page, "shown")).toHaveProperty("latency");
  const [lo, hi] = (await state(page, "shown")).latency;
  expect(lo).toBeLessThan(hi);
  const sent = await page.evaluate(() => (window as any).__log.filter((m: any) => m.set === "shown").length);
  expect(sent).toBe(1); // not once per move
  await page.screenshot({ path: "test-results/shots/legend_brush.png" });
  // a double-click: all of them again
  await bar.dblclick();
  await expect(page.locator(".atl-legend-window")).toBeHidden();
  await expect(ends).not.toHaveText(["100", "200"]);
  expect(await ends.allTextContents()).not.toEqual([a, b]); // the bar's ends again
  expect((await drawn()).marks).toBe(all.marks);
  await expect.poll(() => state(page, "shown")).toEqual({});
  // the keys: the arrows move the low end, Shift and the arrows the high end, Escape clears
  await bar.focus();
  await bar.press("ArrowRight");
  await bar.press("ArrowRight");
  await bar.press("Shift+ArrowLeft");
  await expect(bar).toHaveAttribute("aria-valuetext", / to /);
  expect((await drawn()).marks).toBeLessThan(all.marks);
  await bar.press("Escape");
  await expect(bar).not.toHaveAttribute("aria-valuetext", / to /);
  expect((await drawn()).marks).toBe(all.marks);
  // Python's range (once the reader's has reached it): shown as it says
  await expect.poll(() => view(page).evaluate((root: any) => root.__view.shownTimer)).toBeUndefined();
  await page.evaluate(() => {
    (window as any).__model.state.shown = { latency: [100, 200] };
    (window as any).__model.emit("change:shown");
  });
  await expect(ends).toHaveText(["100", "200"]);
  // a click (no drag) on the bar: all again
  await bar.click();
  await expect(page.locator(".atl-legend-window")).toBeHidden();
});

test("legend: a range shown leaves out the bins of a layer sent as levels without a number in it", async ({ page }) => {
  await open(page, "colored_levels");
  const bar = page.locator(".atl-legend-bar[role=slider]");
  // the events in the bins drawn (the frame's bins of the layer, culled)
  const binned = () =>
    view(page).evaluate(
      (root: any) =>
        new Promise<number>((done) =>
          requestAnimationFrame(() => {
            try {
              const v = root.__view;
              const l = v.layers.find((x: any) => x.detail);
              const what = l.detail.frame(v, l.data, v.rowsIn(0, v.laneAt.length - 1));
              done(what && what !== "raw" ? what.inView : -1);
            } catch {
              done(-2);
            }
          }),
        ),
    );
  const all = await binned();
  expect(all).toBeGreaterThan(0);
  const box = (await bar.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * 0.9, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.99, y, { steps: 3 });
  await page.mouse.up();
  await expect.poll(binned).toBeLessThan(all);
  expect(await binned()).toBeGreaterThan(0);
  await page.screenshot({ path: "test-results/shots/legend_brush_dense.png" });
});

test("callbacks: clicks and the mark under the pointer reach Python only while it listens, hovers when the mark changes", async ({ page }) => {
  await open(page, "order_only");
  const points = (kind: string) => page.evaluate((k) => (window as any).__log.filter((m: any) => m.type === "point" && m.kind === k), kind);
  const p = await eventAt(page, 0, 2);
  // nobody listens: nothing sent
  await page.mouse.move(p.x, p.y);
  await expect(page.locator(".atl-tooltip.atl-show")).toBeVisible();
  await page.mouse.click(p.x, p.y);
  expect(await points("click")).toEqual([]);
  expect(await points("hover")).toEqual([]);
  // Python listens (on_click, on_hover)
  await page.evaluate(() => {
    (window as any).__model.state._listen = ["click", "hover"];
    (window as any).__model.emit("change:_listen");
  });
  await page.mouse.move(p.x, p.y - 40);
  await page.mouse.move(p.x, p.y, { steps: 3 });
  await expect.poll(async () => (await points("hover")).at(-1)?.layer).toBe("events");
  const hovered = (await points("hover")).at(-1);
  expect(hovered.index).toBeGreaterThanOrEqual(0);
  const before = (await points("hover")).length;
  await page.mouse.move(p.x + 1, p.y); // the same mark: nothing new
  await page.mouse.move(p.x, p.y + 1);
  await page.waitForTimeout(120);
  expect((await points("hover")).length).toBe(before);
  // a plain click in Pan: told, and still selects nothing
  await page.mouse.click(p.x, p.y);
  const [click] = await points("click");
  expect(click).toMatchObject({ layer: "events", index: hovered.index, keys: [] });
  expect(click.lane).toBeGreaterThanOrEqual(0);
  expect(click.at).toBeNull(); // the Order scale: no time under the pointer
  expect(await picks(page)).toEqual([]);
  // Shift: the keys held; it selects as before
  await page.keyboard.down("Shift");
  await page.mouse.click(p.x, p.y);
  await page.keyboard.up("Shift");
  expect((await points("click")).at(-1).keys).toEqual(["shift"]);
  expect((await picks(page)).length).toBe(1);
  // leaving the mark: a hover without a layer, after the last one at most 50 ms later
  await page.mouse.move(p.x, p.y - 40);
  await expect.poll(async () => (await points("hover")).at(-1)?.layer).toBeNull();
  // a click on empty space: no layer
  await page.mouse.click(p.x, p.y - 40);
  expect((await points("click")).at(-1)).toMatchObject({ layer: null, index: -1 });
  // the Zoom tool: a click zooms, it is not told
  const n = (await points("click")).length;
  await page.keyboard.press("z");
  await page.mouse.click(p.x, p.y);
  expect((await points("click")).length).toBe(n);
});

test("overview: it comes once zoomed in; its window pans, an edge zooms, a drag draws a range, a click centers, a double-click shows all", async ({ page }) => {
  await open(page, "service_time");
  const cam = () => view(page).evaluate((root: any) => ({ left: root.__view.camera.left, span: root.__view.camera.span, strip: root.__view.strip() }));
  expect((await cam()).strip).toBeNull(); // "auto": everything shows, no strip
  const stageH = (await stageBox(page)).height;
  const plotH = () => view(page).evaluate((root: any) => root.__view.plot().h);
  const lanesH = await plotH();
  // zoomed in: the strip comes under the lanes, which give it room (a height is set)
  await view(page).evaluate((root: any) => {
    const v = root.__view;
    const [a, b] = v.spec.time.extent;
    v.camera.fit(a + (b - a) * 0.4, a + (b - a) * 0.5, 0);
    v.afterMove();
  });
  await expect.poll(async () => (await cam()).strip).not.toBeNull();
  expect((await stageBox(page)).height).toBe(stageH);
  expect(await plotH()).toBeLessThan(lanesH);
  await page.screenshot({ path: "test-results/shots/overview.png" });
  const box = await stageBox(page);
  // the strip and its window's edges, in the page's px
  const at = async () => {
    const got = await view(page).evaluate((root: any) => {
      const v = root.__view;
      const s = v.strip();
      const [a, b] = v.camera.limits;
      const lo = a - (b - a) * 0.03;
      const hi = b + (b - a) * 0.03;
      const px = (x: number) => s.x + ((x - lo) / (hi - lo)) * s.w;
      return { left: v.camera.left, span: v.camera.span, s, a: px(v.camera.left), b: px(v.camera.right) };
    });
    return { ...got, y: box.y + got.s.y + got.s.h / 2, a: box.x + got.a, b: box.x + got.b };
  };
  let c = await at();
  const frac = (x: number) => box.x + c.s.x + c.s.w * x;
  // drag the window right: the view pans, its span kept
  await page.mouse.move((c.a + c.b) / 2, c.y);
  await page.mouse.down();
  await page.mouse.move((c.a + c.b) / 2 + 60, c.y, { steps: 4 });
  await page.mouse.up();
  let d = await cam();
  expect(d.left).toBeGreaterThan(c.left);
  expect(d.span).toBeCloseTo(c.span, -1);
  // drag its right edge further right: it zooms out
  c = await at();
  await page.mouse.move(c.b - 1, c.y);
  await page.mouse.down();
  await page.mouse.move(c.b + 50, c.y, { steps: 4 });
  await page.mouse.up();
  d = await cam();
  expect(d.span).toBeGreaterThan(c.span * 1.2);
  expect(d.left).toBeCloseTo(c.left, -1);
  // a drag elsewhere on the strip: that range
  c = await at();
  await page.mouse.move(frac(0.05), c.y);
  await page.mouse.down();
  await page.mouse.move(frac(0.2), c.y, { steps: 4 });
  await page.mouse.up();
  d = await cam();
  expect(d.span).toBeLessThan(c.span);
  expect(d.left).toBeLessThan(c.left);
  // a click outside the window: the view goes there, its span kept
  c = await at();
  await page.mouse.click(frac(0.8), c.y);
  await expect.poll(async () => (await cam()).left).toBeGreaterThan(c.left);
  expect((await cam()).span).toBeCloseTo(c.span, -1);
  // a double-click: everything, and the strip goes
  await page.waitForTimeout(350);
  c = await at();
  await page.mouse.dblclick(frac(0.5), c.y);
  await expect.poll(async () => (await cam()).strip).toBeNull();
  // the history: Back goes to the view before
  expect(await view(page).evaluate((root: any) => root.__view.history.length)).toBeGreaterThan(2);
});

test("overview: zoomed in far, the window's middle moves it, grips beside it zoom by steps", async ({ page }) => {
  await open(page, "service_time");
  const box = await stageBox(page);
  const cam = () => view(page).evaluate((root: any) => ({ left: root.__view.camera.left, right: root.__view.camera.right, span: root.__view.camera.span }));
  // a view a two-thousandth of the strip: far narrower than a px of it
  await view(page).evaluate((root: any) => {
    const v = root.__view;
    const [a, b] = v.spec.time.extent;
    v.camera.fit(a + (b - a) * 0.4, a + (b - a) * 0.4005, 0);
    v.afterMove();
  });
  await expect.poll(() => view(page).evaluate((root: any) => root.__view.strip())).not.toBeNull();
  // the window as drawn: 16 px around the view's middle
  const drawn = async () => {
    const got = await view(page).evaluate((root: any) => {
      const v = root.__view;
      const s = v.strip();
      const [a, b] = v.camera.limits;
      const lo = a - (b - a) * 0.03;
      const hi = b + (b - a) * 0.03;
      const mid = s.x + ((v.camera.left + v.camera.span / 2 - lo) / (hi - lo)) * s.w;
      return { mid, y: s.y + s.h / 2 };
    });
    return { a: box.x + got.mid - 8, b: box.x + got.mid + 8, mid: box.x + got.mid, y: box.y + got.y };
  };
  const cursor = (x: number, y: number) => page.mouse.move(x, y).then(() => page.locator(".atl-stage").evaluate((e: HTMLElement) => e.style.cursor));
  let w = await drawn();
  expect(await cursor(w.mid, w.y)).toBe("grab");
  expect(await cursor(w.a - 3, w.y)).toBe("ew-resize");
  expect(await cursor(w.b + 3, w.y)).toBe("ew-resize");
  // its middle: a drag moves it (before, the whole window was its right edge)
  let c = await cam();
  await page.mouse.move(w.mid, w.y);
  await page.mouse.down();
  await page.mouse.move(w.mid + 20, w.y, { steps: 4 });
  await page.mouse.up();
  let d = await cam();
  expect(d.left).toBeGreaterThan(c.right);
  expect(d.span / c.span).toBeCloseTo(1, 3);
  // the grip right of it, 16 px further: the span e times, its left end kept
  w = await drawn();
  c = d;
  await page.mouse.move(w.b + 3, w.y);
  await page.mouse.down();
  await page.mouse.move(w.b + 3 + 16, w.y, { steps: 4 });
  await page.mouse.up();
  d = await cam();
  expect(d.span / c.span).toBeCloseTo(Math.E, 1);
  expect(d.left).toBeCloseTo(c.left, 3);
  // the grip left of it, 16 px in: the span back, its right end kept
  w = await drawn();
  c = d;
  await page.mouse.move(w.a - 3, w.y);
  await page.mouse.down();
  await page.mouse.move(w.a - 3 + 16, w.y, { steps: 4 });
  await page.mouse.up();
  d = await cam();
  expect(c.span / d.span).toBeCloseTo(Math.E, 1);
  expect(d.right).toBeCloseTo(c.right, 3);
});

test("overview: True shows it always, False never; Python sets it; selected marks show on it", async ({ page }) => {
  await open(page, "service_time");
  const strip = () => view(page).evaluate((root: any) => root.__view.strip());
  const set = (value: unknown) =>
    page.evaluate((v) => {
      (window as any).__model.state.overview = v;
      (window as any).__model.emit("change:overview");
    }, value);
  await set(true);
  await expect.poll(strip).not.toBeNull();
  // a selection: ticks on the strip, in the selection's color
  const p = await eventAt(page, 0, 3);
  await page.keyboard.down("Shift");
  await page.mouse.click(p.x, p.y);
  await page.keyboard.up("Shift");
  await page.evaluate(() => {
    const root = document.querySelector(".atl-root") as any;
    root.__view.setMarks({ events: new Int32Array([3, 40, 200]) });
  });
  await page.locator(".atl-root").screenshot({ path: "test-results/shots/overview_true.png" });
  await set(false);
  await view(page).evaluate((root: any) => {
    const v = root.__view;
    const [a, b] = v.spec.time.extent;
    v.camera.fit(a, a + (b - a) * 0.2, 0);
    v.afterMove();
  });
  await page.waitForTimeout(100);
  expect(await strip()).toBeNull();
  await set("auto");
  await expect.poll(strip).not.toBeNull();
});

/** How long the pointer rests on a mark before its tooltip shows (picking.ts TIP_WAIT_MS). */
const TIP_WAIT_MS = 200;

test("tooltips: the first waits a moment, the next mark's comes at once", async ({ page }) => {
  await open(page, "service_time");
  const tip = page.locator(".atl-tooltip.atl-show");
  const a = await eventAt(page, 0, 3);
  const b = await eventAt(page, 0, 40);
  // the page's time stands still unless the test moves it: a slow machine between moving
  // the pointer and looking does not pass the wait (install alone lets time flow: pause it)
  await page.clock.install();
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000));
  await page.mouse.move(a.x, a.y);
  // not at once: a pointer passing over marks raises no tooltip
  await page.clock.runFor(TIP_WAIT_MS - 50);
  expect(await page.evaluate(() => document.querySelector(".atl-tooltip.atl-show") !== null)).toBe(false);
  await page.clock.runFor(50);
  expect(await page.evaluate(() => document.querySelector(".atl-tooltip.atl-show") !== null)).toBe(true);
  // to another mark: at once (no wait between marks)
  await page.mouse.move(b.x, b.y);
  expect(await page.evaluate(() => document.querySelector(".atl-tooltip.atl-show") !== null)).toBe(true);
  // the time is as precise as the view tells apart: whole seconds over an hour
  await expect(tip.locator(".atl-tip-row", { hasText: "time" })).toHaveText(/\d\d:\d\d:\d\d UTC$/);
});

test("card: a click leaves a mark's details, which follow it, copy, link, and close", async ({ page, browserName }) => {
  await open(page, "service_time");
  const card = page.locator(".atl-card");
  const a = await eventAt(page, 0, 3);
  await page.mouse.click(a.x, a.y);
  await expect(card).toBeVisible();
  // what the browser has, with every digit, then Python's columns and the link
  await expect(card.locator(".atl-tip-title")).toHaveText("gateway");
  await expect(card.locator(".atl-tip-row", { hasText: "time" })).toHaveText(/:\d\d\.\d{3}\s\d{3} UTC$/);
  await expect(card.locator(".atl-tip-row.atl-tip-num", { hasText: "bytes" })).toHaveText(/1 234 567/);
  await expect(card.locator(".atl-card-link")).toHaveAttribute("href", /^https:\/\/example\.com\/row\/\d+$/);
  await expect(card.locator(".atl-card-link")).toHaveAttribute("rel", "noopener noreferrer");
  expect(await card.evaluate((e) => getComputedStyle(e).userSelect)).toBe("text");
  // no tooltip over the card's own mark
  await page.mouse.move(a.x + 1, a.y);
  await page.waitForTimeout(300);
  await expect(page.locator(".atl-tooltip.atl-show")).toHaveCount(0);
  await page.locator(".atl-root").screenshot({ path: "test-results/shots/card.png" });
  // the view pans: the card goes with its mark
  const before = (await card.boundingBox())!;
  await view(page).evaluate((root: any) => {
    const v = root.__view;
    v.camera.pan(40); // the marks move 40 px right
    v.afterMove();
  });
  await expect.poll(async () => (await card.boundingBox())!.x).toBeCloseTo(before.x + 40, -1);
  // Copy: name and value per row, a tab between
  if (browserName === "chromium") {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await card.locator(".atl-card-copy").click();
    await expect(card.locator(".atl-card-copy")).toHaveText("Copied");
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text.split("\n")[0]).toBe("gateway");
    expect(text).toContain("bytes\t1 234 567");
  }
  // Escape closes it
  await view(page).focus();
  await page.keyboard.press("Escape");
  await expect(card).toHaveCount(0);
  // its ×, and a click on empty space
  const b = await eventAt(page, 0, 40);
  await page.mouse.click(b.x, b.y);
  await expect(card).toBeVisible();
  await card.locator(".atl-card-close").click();
  await expect(card).toHaveCount(0);
  await page.mouse.click(b.x, b.y);
  await expect(card).toBeVisible();
  // (a point of the plot with no mark under it and outside the card: after the pan the
  // marks reach the plot's corners)
  const empty = await view(page).evaluate((root: any) => {
    const v = root.__view;
    const p = v.plot();
    const stage = root.querySelector(".atl-stage").getBoundingClientRect();
    const c = root.querySelector(".atl-card").getBoundingClientRect();
    for (let y = p.y + p.h - 4; y > p.y + 4; y -= 4)
      for (let x = p.x + p.w - 4; x > p.x + 4; x -= 4) {
        const inCard = stage.x + x >= c.left - 4 && stage.x + x <= c.right + 4 && stage.y + y >= c.top - 4 && stage.y + y <= c.bottom + 4;
        if (!inCard && !v.pick(x, y)) return { x: stage.x + x, y: stage.y + y };
      }
    return null;
  });
  expect(empty).not.toBeNull();
  await page.mouse.click(empty!.x, empty!.y);
  await expect(card).toHaveCount(0);
  // card=False: clicks leave none
  await page.evaluate(() => {
    (window as any).__model.state.card = false;
    (window as any).__model.emit("change:card");
  });
  await page.mouse.click(b.x, b.y);
  await page.waitForTimeout(100);
  await expect(card).toHaveCount(0);
});

// focus on one thing (linked.ts): per mark of a layer, whether it is dimmed (FLAG_DIM), in
// the frame after
const dimmedMarks = (page: Page, layer: number, bars: boolean) =>
  view(page).evaluate(
    (root: any, [at, isBar]) =>
      new Promise<boolean[]>((done) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            const v = root.__view;
            const out: boolean[] = [];
            if (isBar) {
              const b = v.bars[at];
              for (let i = 0; i < b.data.count; i++) out.push((b.draw.flags.data[4 * i] & 32) !== 0);
            } else {
              const l = v.layers[at];
              for (let i = 0; i < l.data.count; i++) out.push((l.draw.sf.data[4 * i + 1] & 32) !== 0);
            }
            done(out);
          }),
        ),
      ),
    [layer, bars] as [number, boolean],
  );

test("focus: hovering an event of a route keeps its route and dims the others; a click keeps it", async ({ page }) => {
  await open(page, "service_sequence");
  // an event in view on a route (colored by its request, so a route is a color)
  const info = await view(page).evaluate((root: any) => {
    const v = root.__view;
    const l = v.layers[0];
    const seg = l.data.segments;
    for (let k = 0; k < l.data.spec.route.count; k++) {
      const i = seg[2 * k];
      const p = v.eventPosition(0, i);
      const plot = v.plot();
      if (p && p.x > plot.x + 40 && p.x < plot.x + plot.w - 40) return { i, codes: Array.from(l.data.codes as Uint16Array) };
    }
    return null;
  });
  expect(info).not.toBeNull();
  const { i, codes } = info!;
  expect((await dimmedMarks(page, 0, false)).some(Boolean)).toBe(false);
  const p = await eventAt(page, 0, i);
  await page.mouse.move(p.x, p.y);
  const on = await dimmedMarks(page, 0, false);
  // its request's events stay, every other request's dim
  expect(on.every((d, k) => d === (codes[k] !== codes[i]))).toBe(true);
  await page.screenshot({ path: "test-results/shots/focus_route.png" });
  // the pointer leaves: nothing dims
  await page.mouse.move(5, 5);
  expect((await dimmedMarks(page, 0, false)).some(Boolean)).toBe(false);
  // a click keeps it while the pointer moves on; Escape lets it go
  await page.mouse.click(p.x, p.y);
  await page.mouse.move(5, 5);
  const kept = await dimmedMarks(page, 0, false);
  expect(kept.every((d, k) => d === (codes[k] !== codes[i]))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(page.locator(".atl-card")).toHaveCount(0);
  expect((await dimmedMarks(page, 0, false)).some(Boolean)).toBe(false);
});

test("focus: hovering a task keeps the tasks before and after it, not those beside", async ({ page }) => {
  await open(page, "gantt_plan");
  const p = await barAt(page, 0, 4); // Build backend
  await page.mouse.move(p.x, p.y);
  const names = await view(page).evaluate((root: any) => root.__view.bars[0].data.text as string[]);
  const on = await dimmedMarks(page, 0, true);
  // before it: Review, Prototype, Design, Requirements; after: Test, Release
  expect(names.filter((_, k) => on[k]).sort()).toEqual(["Build frontend", "Write docs"]);
  await page.screenshot({ path: "test-results/shots/focus_gantt.png" });
});

test("focus: hovering a span keeps its ancestors and descendants", async ({ page }) => {
  await open(page, "trace_waterfall");
  const { i, want } = await view(page).evaluate((root: any) => {
    const d = root.__view.bars[0].data;
    const up: Uint32Array = d.parents;
    const n = d.count;
    // a span with a parent and a child
    let i = -1;
    for (let k = 0; k < n && i < 0; k++) if (up[k] < n && Array.from(up).includes(k)) i = k;
    const want = new Array(n).fill(false);
    want[i] = true;
    for (let a = up[i]; a < n; a = up[a]) want[a] = true;
    const under = (k: number): boolean => k === i || (up[k] < n && under(up[k]));
    for (let k = 0; k < n; k++) if (under(k)) want[k] = true;
    return { i, want };
  });
  expect(i).toBeGreaterThanOrEqual(0);
  const p = await barAt(page, 0, i);
  await page.mouse.move(p.x, p.y);
  const on = await dimmedMarks(page, 0, true);
  expect(on.map((d) => !d)).toEqual(want);
  expect(on.some(Boolean)).toBe(true);
  await page.screenshot({ path: "test-results/shots/focus_spans.png" });
});

test("time cursor: a hairline at the pointer, its time on the axis; gone off the plot or when off", async ({ page }) => {
  await open(page, "service_time");
  const line = page.locator(".atl-cursor");
  const label = page.locator(".atl-cursor-label");
  await expect(line).toBeHidden();
  const box = await stageBox(page);
  const plot = await view(page).evaluate((root: any) => root.__view.plot());
  const at = (fx: number, fy = 0.5) => ({ x: box.x + plot.x + plot.w * fx, y: box.y + plot.y + plot.h * fy });
  // the hour of the scene on 4.5 s a px or so: whole seconds, no date (the view is one day)
  const p = at(0.5);
  await page.mouse.move(p.x, p.y);
  await expect(line).toBeVisible();
  await expect(label).toHaveText(/^08:\d\d:\d\d$/);
  const lb = (await line.boundingBox())!;
  expect(Math.abs(lb.x - p.x)).toBeLessThan(1.5);
  expect(lb.y).toBeCloseTo(box.y + plot.y, 0);
  expect(lb.height).toBeCloseTo(plot.h, 0);
  // the label sits on the axis, centered on the line
  const tb = (await label.boundingBox())!;
  expect(tb.y + tb.height).toBeLessThanOrEqual(box.y + plot.y);
  expect(Math.abs(tb.x + tb.width / 2 - p.x)).toBeLessThan(1.5);
  // what the axis says there: the time under the pointer (where the plot has it: Firefox and
  // WebKit move the mouse to whole px)
  const expected = await view(page).evaluate((root: any) => {
    const v = root.__view;
    const cam = v.camera;
    return v.axis.formatCursor(cam.fromPx(v.pointer.x - v.plot().x), cam.left, cam.right, v.plot().w);
  });
  await expect(label).toHaveText(expected);
  await page.screenshot({ path: "test-results/shots/cursor.png" });
  // at the plot's right edge the label stays inside it
  const edge = at(0.999);
  await page.mouse.move(edge.x, edge.y);
  const eb = (await label.boundingBox())!;
  expect(eb.x + eb.width).toBeLessThanOrEqual(box.x + plot.x + plot.w + 0.5);
  // zoomed in to seconds: milliseconds
  await view(page).evaluate((root: any) => {
    const v = root.__view;
    const mid = (v.camera.left + v.camera.right) / 2;
    const half = (v.camera.right - v.camera.left) / 1800; // about 4 s in view
    v.camera.fit(mid - half, mid + half, 0);
    v.afterMove();
  });
  await page.mouse.move(p.x + 1, p.y);
  await expect(label).toHaveText(/^08:\d\d:\d\d\.\d{3}$/);
  // over the lane names, or off the stage: none
  await page.mouse.move(box.x + plot.x - 20, p.y);
  await expect(line).toBeHidden();
  await page.mouse.move(p.x, p.y);
  await expect(line).toBeVisible();
  await page.mouse.move(5, 5);
  await expect(line).toBeHidden();
  await expect(label).toBeHidden();
  // Timeline(cursor=False)
  await page.evaluate(() => {
    (window as any).__model.state.cursor = false;
    (window as any).__model.emit("change:cursor");
  });
  await page.mouse.move(p.x, p.y);
  await expect(line).toBeHidden();
});

test("card: a story box's card keeps the lines of its text, and nothing shows through it", async ({ page }) => {
  await open(page, "story_incident");
  // the columns Python sends for the box
  await page.evaluate(() => {
    (window as any).__cardRows = [["time", "2026-10-12 14:06:00"], ["title", "Error rate above 2%"], ["kind", "alert"], ["team", "monitoring"], ["importance", "3", "atl-tip-num"]];
  });
  const hit = await view(page).evaluate((root: any) => {
    const v = root.__view;
    const r = root.querySelector(".atl-stage").getBoundingClientRect();
    const h = v.stemHits[0];
    return { x: r.left + (h.x0 + h.x1) / 2, y: r.top + (h.y0 + h.y1) / 2 };
  });
  await page.mouse.click(hit.x, hit.y);
  const card = page.locator(".atl-card");
  await expect(card.locator(".atl-tip-row", { hasText: "importance" })).toBeVisible();
  // "{time:%H:%M}\n{title}": two lines on top, not one
  const title = card.locator(".atl-tip-title");
  const lines = await title.evaluate((e) => Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)));
  expect(lines).toBe(2);
  // an opaque card (and tooltip): the boxes' text under it does not show between its rows
  const alpha = (sel: string) => page.locator(sel).evaluate((e) => {
    const m = getComputedStyle(e).backgroundColor.match(/rgba?\(([^)]+)\)/);
    const parts = m ? m[1].split(",").map(Number) : [];
    return parts.length === 4 ? parts[3] : 1;
  });
  expect(await alpha(".atl-card")).toBe(1);
  expect(await alpha(".atl-tooltip")).toBe(1);
  await page.locator(".atl-root").screenshot({ path: "test-results/shots/story_card.png" });
});

// themes (theme.ts): a theme's colors and font set on the plot, the set of the host's scheme
const themeSpecs = (page: Page) => page.evaluate(() => fetch("scenes/themes.json").then((r) => r.json()));
const setTheme = (page: Page, spec: unknown) =>
  page.evaluate((s) => {
    (window as any).__model.state._theme = s;
    (window as any).__model.emit("change:_theme");
  }, spec);
const drawnTheme = (page: Page) =>
  view(page).evaluate(
    (root: any) =>
      new Promise<any>((done) =>
        requestAnimationFrame(() => {
          const t = root.__view.theme;
          done({ ...t, cssFont: getComputedStyle(root).fontFamily, bg: t.bg, rootBg: getComputedStyle(root).backgroundColor });
        }),
      ),
  );

test("themes: Python's theme colors the plot, follows a dark host when auto, and sets the font", async ({ page }) => {
  await open(page, "service_time");
  const specs = await themeSpecs(page);
  // print: black on white, no bands
  await setTheme(page, specs.print);
  let t = await drawnTheme(page);
  expect(t.bg).toBe("#ffffff");
  expect(t.text).toBe("#000000");
  expect(t.band).toBe(t.bg);
  expect(t.rootBg).toBe("rgb(255, 255, 255)");
  await page.locator("#plot").screenshot({ path: "test-results/shots/theme_print.png" });
  // print stays light on a dark host; auto themes take the host's dark set
  await page.evaluate(() => document.body.classList.add("dark"));
  t = await drawnTheme(page);
  expect(t.bg).toBe("#ffffff");
  await setTheme(page, specs["high-contrast"]);
  t = await drawnTheme(page);
  expect(t.bg).toBe(specs["high-contrast"].dark.bg);
  expect(t.dark).toBe(true);
  await page.locator("#plot").screenshot({ path: "test-results/shots/theme_high_contrast_dark.png" });
  // back to a light host: the light set
  await page.evaluate(() => document.body.classList.remove("dark"));
  t = await drawnTheme(page);
  expect(t.bg).toBe(specs["high-contrast"].light.bg);
  expect(t.text).toBe("#000000");
  // a reader's own: minimal (no grid), its accent and font, in the canvas and the page
  await setTheme(page, specs.custom);
  t = await drawnTheme(page);
  expect(t.grid).toBe(t.bg);
  expect(t.accent).toBe("#0b7285");
  expect(t.font.startsWith("Georgia")).toBe(true);
  expect(t.cssFont.startsWith("Georgia")).toBe(true);
  expect(await view(page).evaluate((root: any) => root.__view.font(0))).toContain("Georgia");
  await page.locator("#plot").screenshot({ path: "test-results/shots/theme_custom.png" });
  // none: the stylesheet's colors again
  await setTheme(page, {});
  t = await drawnTheme(page);
  expect(t.bg).toBe("#ffffff");
  expect(t.text).toBe("#1b2430");
  expect(t.cssFont.startsWith("system-ui")).toBe(true);
});

test("themes: Windows' high contrast still wins over a theme", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await open(page, "service_time");
  const specs = await themeSpecs(page);
  await setTheme(page, specs.print);
  const accent = await view(page).evaluate((root: any) => getComputedStyle(root).getPropertyValue("--atl-accent").trim());
  expect(accent).toBe("Highlight");
});

test("themes: the bars' corner radius and height come from the theme, in every backend", async ({ page }) => {
  for (const renderer of ["canvas2d", "webgl2"]) {
    await page.goto(`/test/visual/harness.html?scene=gantt_plan&renderer=${renderer}&height=640`);
    await page.waitForFunction(() => (window as any).__perf?.frame_ms !== undefined, null, { timeout: 15_000 });
    const specs = await themeSpecs(page);
    const drawn = () =>
      view(page).evaluate(
        (root: any) =>
          new Promise<any>((done) =>
            requestAnimationFrame(() =>
              requestAnimationFrame(() => {
                const v = root.__view;
                done({ radius: v.theme.radius, maxBar: v.bars[0].draw.maxBar });
              }),
            ),
          ),
      );
    // by default: 2.5 px corners, and bars at most 2.2 × the text size
    let d = await drawn();
    expect(d.radius).toBe(2.5);
    expect(d.maxBar).toBe(26);
    await setTheme(page, specs.square);
    d = await drawn();
    expect(d).toEqual({ radius: 0, maxBar: 12 });
    const square = await page.locator(".atl-stage canvas").first().screenshot();
    await setTheme(page, specs.round);
    d = await drawn();
    expect(d).toEqual({ radius: 8, maxBar: 20 });
    await page.locator("#plot").screenshot({ path: `test-results/shots/theme_round_${renderer}.png` });
    // the same height, other corners: other pixels
    await setTheme(page, { ...specs.square, radius: 8 });
    await drawn();
    const round = await page.locator(".atl-stage canvas").first().screenshot();
    expect(round.equals(square)).toBe(false);
  }
});

// Timeline.axis (spec.time.axis): labels, a time to count from, the grid
test("axis: a new axis from Python relabels the ticks and the cursor, and keeps the view", async ({ page }) => {
  await open(page, "service_time");
  const box = await stageBox(page);
  // a view of the reader's own: the middle third
  await view(page).evaluate((root: any) => {
    const v = root.__view;
    const [a, b] = [v.camera.left, v.camera.right];
    v.camera.fit(a + (b - a) / 3, b - (b - a) / 3, 0);
    v.requestRender();
  });
  await page.waitForTimeout(200);
  const before = await view(page).evaluate((root: any) => [root.__view.camera.left, root.__view.camera.right]);
  const setAxis = (axis: unknown) =>
    page.evaluate((a) => {
      const m = (window as any).__model;
      const spec = m.state._spec;
      m.state._spec = { ...spec, time: { ...spec.time, axis: a } };
      m.emit("change:_spec");
    }, axis);
  const labels = () =>
    view(page).evaluate(
      (root: any) =>
        new Promise<string[]>((done) =>
          requestAnimationFrame(() => {
            const v = root.__view;
            done(v.axis.ticks(v.camera.left, v.camera.right, v.plot().w).minor.map((t: any) => t.label));
          }),
        ),
    );
  // from the data's first time (what Python sends for relative_to="start")
  const anchor = await view(page).evaluate((root: any) => String(root.__view.axis.nsOf(root.__view.spec.time.extent[0])));
  await setAxis({ anchor_ns: anchor, grid: "none" });
  await page.waitForTimeout(300);
  const rel = await labels();
  expect(rel.length).toBeGreaterThan(2);
  expect(rel.every((l) => l.startsWith("T"))).toBe(true);
  expect(await view(page).evaluate((root: any) => [root.__view.camera.left, root.__view.camera.right])).toEqual(before);
  await page.mouse.move(box.x + box.width / 2 + 7, box.y + box.height / 2);
  await expect(page.locator(".atl-cursor-label")).toHaveText(/^T[+−0]/);
  await page.locator("#plot").screenshot({ path: "test-results/shots/axis_relative.png" });
  // a format, and back to the default
  await setAxis({ format: "%-H.%M" });
  await page.waitForTimeout(300);
  expect((await labels()).every((l) => /^\d{1,2}\.\d\d$/.test(l))).toBe(true);
  await setAxis(undefined);
  await page.waitForTimeout(300);
  expect((await labels()).every((l) => /^\d\d:\d\d(:\d\d)?$/.test(l))).toBe(true);
});

test("axis: below the lanes, or both: the layout, zooming by the axis, the cursor", async ({ page }) => {
  await open(page, "service_time");
  const box = await stageBox(page);
  const setAxis = (axis: unknown) =>
    page.evaluate((a) => {
      const m = (window as any).__model;
      const spec = m.state._spec;
      m.state._spec = { ...spec, time: { ...spec.time, axis: a } };
      m.emit("change:_spec");
    }, axis);
  const layout = () =>
    view(page).evaluate((root: any) => {
      const v = root.__view;
      return { plot: v.plot(), bands: v.axisBands(), axisH: v.axisH, height: v.height, overviewH: v.overviewH };
    });
  const top = await layout();
  expect(top.bands).toEqual([{ y: 0, h: top.axisH, below: false }]);
  await setAxis({ position: "bottom" });
  await page.waitForTimeout(300);
  const bottom = await layout();
  // the lanes move up into the room the axis left, and the axis is under them
  expect(bottom.plot.y).toBe(top.plot.y - top.axisH);
  expect(bottom.plot.h).toBe(top.plot.h);
  expect(bottom.bands).toHaveLength(1);
  expect(bottom.bands[0].below).toBe(true);
  expect(bottom.bands[0].y).toBeGreaterThanOrEqual(bottom.plot.y + bottom.plot.h);
  expect(bottom.bands[0].y + bottom.axisH).toBeLessThanOrEqual(bottom.height);
  await page.locator("#plot").screenshot({ path: "test-results/shots/axis_bottom.png" });
  // the time cursor's label is on the axis below
  const midY = box.y + bottom.plot.y + bottom.plot.h / 2;
  await page.mouse.move(box.x + box.width / 2, midY);
  const label = (await page.locator(".atl-cursor-label").boundingBox())!;
  expect(label.y - box.y).toBeGreaterThanOrEqual(bottom.bands[0].y);
  // dragging along the axis below zooms to the dragged time, as above
  const span = () => view(page).evaluate((root: any) => root.__view.camera.right - root.__view.camera.left);
  const before = await span();
  const y = box.y + bottom.bands[0].y + bottom.axisH / 2;
  await page.mouse.move(box.x + bottom.plot.x + 100, y);
  await page.mouse.down();
  await page.mouse.move(box.x + bottom.plot.x + 200, y, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(600);
  expect(await span()).toBeLessThan(before / 2);
  // both: one above, one below; the lanes give up room for the second
  await setAxis({ position: "both" });
  await page.waitForTimeout(300);
  const both = await layout();
  expect(both.bands.map((b: any) => b.below)).toEqual([false, true]);
  expect(both.plot.y).toBe(top.plot.y);
  // (zoomed in, the overview strip shows: under the axis below)
  expect(both.overviewH).toBeGreaterThan(0);
  expect(both.plot.h).toBe(top.plot.h - top.axisH - both.overviewH);
  expect(both.bands[1].y + both.axisH + both.overviewH).toBeLessThanOrEqual(both.height);
  await page.locator("#plot").screenshot({ path: "test-results/shots/axis_both.png" });
});

test("lanes: a set height, a names column of a set width, wrapped names", async ({ page }) => {
  await open(page, "service_time");
  // names of several words, to wrap
  const setLanes = (layout: unknown) =>
    page.evaluate((l) => {
      const m = (window as any).__model;
      const spec = m.state._spec;
      const names = spec.lanes.names.map((n: string) => `${n} service in the west region`);
      m.state._spec = { ...spec, lanes: { ...spec.lanes, names, layout: l } };
      m.emit("change:_spec");
    }, layout);
  const state = () =>
    view(page).evaluate((root: any) => {
      const v = root.__view;
      return { laneH: v.laneH, plot: v.plot(), height: v.height, rows: v.laneAt.length };
    });
  const before = await state();
  await setLanes({ height: 22, width: 90, wrap: false });
  await page.waitForTimeout(300);
  const set = await state();
  expect(set.laneH).toBe(22);
  expect(set.plot.x).toBe(90);
  await page.locator("#plot").screenshot({ path: "test-results/shots/lanes_set.png" });
  // a plot of its own height (no Timeline(height=)) fits its lanes
  await view(page).evaluate((root: any) => root.__view.setHeight(0));
  await page.waitForTimeout(300);
  const fit = await state();
  expect(fit.plot.h).toBeGreaterThanOrEqual(fit.rows * 22);
  expect(fit.plot.h).toBeLessThan(fit.rows * 22 + 22);
  // tall lanes and a narrow column: long names wrap onto two lines
  const gutter = async () => {
    const box = await stageBox(page);
    const p = await state();
    return page.screenshot({ clip: { x: box.x, y: box.y + p.plot.y, width: p.plot.x, height: p.laneH * 2 } });
  };
  await setLanes({ height: 44, width: 70, wrap: false });
  await page.waitForTimeout(300);
  const oneLine = await gutter();
  await setLanes({ height: 44, width: 70, wrap: true });
  await page.waitForTimeout(300);
  expect((await state()).laneH).toBe(44);
  const wrapped = await gutter();
  expect(wrapped.equals(oneLine)).toBe(false);
  await page.locator("#plot").screenshot({ path: "test-results/shots/lanes_wrap.png" });
  // back to the default
  await setLanes(null);
  await view(page).evaluate((root: any, h: number) => root.__view.setHeight(h), before.height);
  await page.waitForTimeout(300);
  const back = await state();
  // the lanes share the plot's height again, the names' column as wide as they need
  expect(back.laneH).toBeCloseTo(back.plot.h / back.rows, 5);
  expect(back.plot.x).toBeGreaterThan(before.plot.x); // (the longer names)
});

test("lanes: names of several lines (Lanes.label) take the widest line and draw each", async ({ page }) => {
  await open(page, "service_time");
  const setLabels = (labels: string[] | null, layout: unknown) =>
    page.evaluate(
      ([l, lay]) => {
        const m = (window as any).__model;
        const spec = m.state._spec;
        m.state._spec = { ...spec, lanes: { ...spec.lanes, labels: l, layout: lay } };
        m.emit("change:_spec");
      },
      [labels, layout] as const,
    );
  const state = () => view(page).evaluate((root: any) => ({ x: root.__view.plot().x, laneH: root.__view.laneH, names: root.__view.spec.lanes.names }));
  const before = await state();
  const gutter = async () => {
    const box = await stageBox(page);
    const p = await state();
    const plot = await view(page).evaluate((root: any) => root.__view.plot());
    return page.screenshot({ clip: { x: box.x, y: box.y + plot.y, width: p.x, height: p.laneH * 2 } });
  };
  await setLabels(null, { height: 40 });
  await page.waitForTimeout(300);
  const one = await gutter();
  // a second line, narrower than the name: the column is as wide as before
  const labels = before.names.map((n: string) => `${n}\neu`);
  await setLabels(labels, { height: 40 });
  await page.waitForTimeout(300);
  expect((await state()).x).toBe(before.x);
  expect((await gutter()).equals(one)).toBe(false);
  await page.locator("#plot").screenshot({ path: "test-results/shots/lanes_label.png" });
  // a wider second line widens it
  await setLabels(before.names.map((n: string) => `${n}\nwest of the region`), { height: 40 });
  await page.waitForTimeout(300);
  expect((await state()).x).toBeGreaterThan(before.x);
});

test("bars' text where label= puts it: inside, right, left, above, auto", async ({ page }) => {
  await open(page, "schedule");
  // zoomed in: some bars long enough for their text, some not
  await view(page).evaluate((root: any) => {
    const v = root.__view;
    const [a, b] = v.spec.time.extent;
    v.camera.fit(a, a + (b - a) / 4);
  });
  const drawn = (at: string) =>
    view(page).evaluate((root: any, at: string) => {
      const v = root.__view;
      const m = (window as any).__model;
      const spec = m.state._spec;
      m.state._spec = { ...spec, layers: spec.layers.map((l: any, k: number) => (k === 0 ? { ...l, text_at: at } : l)) };
      m.emit("change:_spec");
      return new Promise<any>((done) =>
        requestAnimationFrame(() => {
          const b = v.bars[0];
          const texts = new Map<string, number[]>();
          for (let i = 0; i < b.data.count; i++) if (b.data.text?.[i]) texts.set(b.data.text[i], [...(texts.get(b.data.text[i]) ?? []), i]);
          const got: any[] = [];
          const proto = CanvasRenderingContext2D.prototype;
          const fill = proto.fillText;
          proto.fillText = function (this: CanvasRenderingContext2D, t: string, x: number, y: number) {
            got.push({ t, x, y, w: this.measureText(t).width });
            return fill.call(this, t, x, y);
          };
          try {
            v.renderFrame();
          } finally {
            proto.fillText = fill;
          }
          const plot = v.plot();
          const bv = { left: v.camera.left, scale: v.camera.scale, plot, laneTop: plot.y - v.scrollY, rowTop: (r: number) => v.rowTop(r), rowH: (r: number) => v.rowH(r), maxBar: v.theme.barHeight || Math.max(16, Math.round(v.fs * 2.2)), sequence: false, slot: v.slot };
          // each text drawn, beside the bar it is the text of (the whole text, or cut with …)
          const out = [];
          for (const g of got) {
            const name = g.t.endsWith("…") ? [...texts.keys()].find((k) => k.startsWith(g.t.slice(0, -1))) : g.t;
            const own = name ? texts.get(name) ?? [] : [];
            const boxes = own.map((i: number) => b.box(i, bv)).filter((x: any) => Math.abs(x.cy - g.y) < x.h + 20);
            if (boxes.length) out.push({ ...g, boxes: boxes.map((x: any) => ({ x0: x.x0, x1: x.x1, cy: x.cy, h: x.h })) });
          }
          done(out);
        }),
      );
    }, at);
  const inside = await drawn("inside");
  expect(inside.length).toBeGreaterThan(5);
  for (const g of inside) expect(g.boxes.some((b: any) => g.x >= b.x0 && g.x + g.w <= b.x1 + 0.5)).toBe(true);
  const right = await drawn("right");
  expect(right.length).toBeGreaterThan(5);
  // right of its bar, on its middle (or, without room there, in it)
  expect(right.filter((g: any) => g.boxes.some((b: any) => Math.abs(g.x - (b.x1 + 5)) < 0.5 && Math.abs(g.y - b.cy) < 0.5)).length).toBeGreaterThan(right.length / 2);
  const left = await drawn("left");
  expect(left.filter((g: any) => g.boxes.some((b: any) => Math.abs(g.x + g.w - (b.x0 - 5)) < 0.5)).length).toBeGreaterThan(left.length / 2);
  // above: the lanes of the schedule are low, the bars' text stays in them
  const above = await drawn("above");
  for (const g of above) expect(g.boxes.some((b: any) => g.y < b.cy - b.h / 2 || (g.x >= b.x0 && g.x + g.w <= b.x1 + 0.5))).toBe(true);
  // auto: whole in its bar, else whole right of it
  const auto = await drawn("auto");
  for (const g of auto) {
    const ok = g.boxes.some((b: any) => (g.x >= b.x0 && g.x + g.w <= b.x1 + 0.5) || Math.abs(g.x - (b.x1 + 5)) < 0.5);
    expect(ok).toBe(true);
  }
  expect(auto.filter((g: any) => !g.t.endsWith("…")).length).toBeGreaterThanOrEqual(inside.filter((g: any) => !g.t.endsWith("…")).length);
  await page.locator("#plot").screenshot({ path: "test-results/shots/bar_text_auto.png" });
});
