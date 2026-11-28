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
