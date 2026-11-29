import { expect, test } from "@playwright/test";
import { choose } from "./menu";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Timeline.save_html: one file that works from disk, without Python or a network.
const file = resolve(dirname(fileURLToPath(import.meta.url)), "scenes/saved_traces.html");

test("a saved page draws from disk, fills the window, has tooltips and folds", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  await page.setViewportSize({ width: 1100, height: 700 });
  await page.goto(pathToFileURL(file).href);
  const host = page.locator(".anytimeline-embed");
  await expect(host).toHaveAttribute("data-state", "ready", { timeout: 15_000 });
  expect(errors).toEqual([]);
  expect(requests.filter((u) => !u.startsWith("file:") && !u.startsWith("data:"))).toEqual([]);
  // the plot fills the window
  const box = (await page.locator(".atl-root").boundingBox())!;
  expect(box.height).toBeGreaterThan(600);
  // inside the page's padding: no scroll bar (an axis at the bottom stays in view)
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight)).toBe(true);
  // a span's tooltip has its columns, from the page
  const p = await page.locator(".atl-root").evaluate((root: any) => root.__view.barPosition(0, 0));
  const stage = (await page.locator(".atl-stage").boundingBox())!;
  await page.mouse.move(stage.x + p.x, stage.y + p.y);
  const tip = page.locator(".atl-tooltip.atl-show");
  await expect(tip).toContainText("service");
  await expect(tip).toContainText("gateway");
  // a click on a name unfolds it
  const before = await page.locator(".atl-root").evaluate((root: any) => root.__view.laneAt.length);
  await page.mouse.click(stage.x + 40, stage.y + p.y);
  const after = await page.locator(".atl-root").evaluate((root: any) => root.__view.laneAt.length);
  expect(after).toBeGreaterThan(before);
  await page.screenshot({ path: "test-results/shots/saved_traces.png" });
});

test("a saved page exports PNG only: there is no Python to draw an SVG", async ({ page }) => {
  await page.goto(pathToFileURL(file).href);
  await expect(page.locator(".anytimeline-embed")).toHaveAttribute("data-state", "ready", { timeout: 15_000 });
  await choose(page, "Export image");
  const hows = await page.locator(".atl-export-menu button").evaluateAll((bs) => bs.map((b) => (b as HTMLElement).dataset.how));
  expect(hows.filter((h) => h !== "copy")).toEqual(["png"]);
  const [png] = await Promise.all([page.waitForEvent("download"), page.locator('.atl-export-menu button[data-how="png"]').click()]);
  expect(png.suggestedFilename()).toMatch(/\.png$/);
});

test("a saved page hides categories from its legend, without Python", async ({ page }) => {
  await page.goto(pathToFileURL(file).href);
  await expect(page.locator(".anytimeline-embed")).toHaveAttribute("data-state", "ready", { timeout: 15_000 });
  const bars = () =>
    page.locator(".atl-root").evaluate(
      (root: any) => new Promise<number>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(root.__view.bars.reduce((n: number, b: any) => n + b.draw.visibleCount, 0))))),
    );
  const all = await bars();
  const entry = page.locator(".atl-legend-row[role=checkbox]", { hasText: "gateway" }); // the roots, drawn folded
  await entry.click();
  await expect(entry).toHaveAttribute("aria-checked", "false");
  const fewer = await bars();
  expect(fewer).toBeLessThan(all);
  await entry.dblclick(); // only it: the roots again
  expect(await bars()).toBe(all);
  await expect(page.locator(".atl-legend-row[aria-checked=true]")).toHaveCount(1);
  const api = page.locator(".atl-legend-row[role=checkbox]", { hasText: "api" });
  await api.click({ modifiers: ["Alt"] }); // only api: no root
  expect(await bars()).toBe(0);
  await page.screenshot({ path: "test-results/shots/saved_hidden.png" });
  await api.click({ modifiers: ["Alt"] }); // all again
  expect(await bars()).toBe(all);
});

test("tooltips: the lane on top, a chip for the color, a template's text, numbers set right", async ({ page }) => {
  await page.goto(pathToFileURL(resolve(dirname(file), "saved_template.html")).href);
  const hosts = page.locator(".anytimeline-embed");
  await expect(hosts.first()).toHaveAttribute("data-state", "ready", { timeout: 15_000 });
  await expect(hosts.nth(1)).toHaveAttribute("data-state", "ready", { timeout: 15_000 });
  // hover an event of the n-th plot
  const hover = async (n: number) => {
    const root = page.locator(".atl-root").nth(n);
    const p = await root.evaluate((r: any) => {
      const v = r.__view;
      const d = v.layers[0].data;
      const pl = v.plot();
      const i = Math.floor(d.count / 2);
      return { x: pl.x + (d.time[i] - v.camera.left) * v.camera.scale, y: pl.y + (d.lane[i] + 0.5) * v.laneH - v.scrollY, lane: v.spec.lanes.names[d.lane[i]] };
    });
    const stage = (await root.locator(".atl-stage").boundingBox())!;
    await page.mouse.move(stage.x + p.x, stage.y + p.y);
    const tip = root.locator(".atl-tooltip.atl-show");
    await expect(tip).toBeVisible();
    return { tip, lane: p.lane };
  };
  const { tip, lane } = await hover(0);
  await expect(tip.locator(".atl-tip-title")).toHaveText(lane); // no text: the lane on top
  const level = tip.locator(".atl-tip-row", { hasText: "level" });
  await expect(level.locator(".atl-tip-chip")).toHaveCount(1);
  expect(await level.locator(".atl-tip-chip").evaluate((e) => getComputedStyle(e).backgroundColor)).toMatch(/^rgb/);
  // the template, filled in by Python when the page was saved: its own lines
  const line = tip.locator(".atl-tip-line:not(.atl-tip-title):not(.atl-tip-gap)");
  await expect(line).toHaveText(/^r\d+ · [\d,]+ B\nu\d+$/);
  await page.screenshot({ path: "test-results/shots/tooltip_template.png" });
  // columns: a number set right, as wide as its column
  const second = await hover(1);
  const bytes = second.tip.locator(".atl-tip-row.atl-tip-num", { hasText: "bytes" }).locator(".atl-tip-value");
  await expect(bytes).toHaveCSS("text-align", "right");
  await expect(second.tip.locator(".atl-tip-row", { hasText: "request" })).not.toHaveClass(/atl-tip-num/);
  // a click leaves the card: in a page, the tooltip's columns and the link saved with them
  await page.mouse.down();
  await page.mouse.up();
  const card = page.locator(".atl-root").nth(1).locator(".atl-card");
  await expect(card).toBeVisible();
  await expect(card.locator(".atl-tip-row", { hasText: "request" })).toHaveText(/r\d+/);
  await expect(card.locator(".atl-card-link")).toHaveAttribute("href", /^https:\/\/example\.com\/requests\/r\d+$/);
});
