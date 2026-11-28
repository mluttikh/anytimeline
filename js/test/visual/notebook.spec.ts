// The notebook connection (widget.ts): a plot in a marimo app run headless, its kernel running
// the real Python package. The data comes from Python; what the plot changes reaches Python.
// The app (apps/connection.py) shows what Python knows of the plot in #python-state.

import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { expect, type Page, test } from "@playwright/test";

const hasPython = spawnSync("uv", ["--version"]).status === 0;
// a marimo app with a kernel: one retry on a busy CI machine
test.describe.configure({ mode: "default", retries: process.env.CI ? 1 : 0 });
let server: ChildProcess | null = null;
let url = "";

test.beforeAll(async ({}, info) => {
  if (!hasPython) return;
  const port = 2950 + info.workerIndex;
  url = `http://127.0.0.1:${port}/`;
  server = spawn("uv", ["run", "marimo", "run", "js/test/visual/apps/connection.py", "--headless", "--port", String(port), "--no-token"], { cwd: "..", stdio: "ignore" });
  for (let i = 0; i < 160; i++) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // not yet
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("marimo did not start");
});

test.afterAll(() => server?.kill());

async function open(page: Page) {
  await page.goto(url);
  await page.locator(".atl-root").waitFor({ timeout: 60_000 });
  await expect(page.locator(".atl-info")).toContainText("events", { timeout: 30_000 });
  return async () => JSON.parse(await page.locator("#python-state").innerText());
}

test.describe("in marimo", () => {
  test.skip(!hasPython, "needs uv and Python");

  test("the plot draws data from Python, and clicks and the scale switch reach Python", async ({ page }) => {
    const python = await open(page);
    await expect.poll(async () => (await python()).xscale).toBe("time");
    // a click on an event selects its row in Python
    const pos = await page.locator(".atl-root").evaluate((root) => {
      const view = (root as any).__view;
      for (let i = 0; i < 300; i++) {
        const p = view.eventPosition(0, i);
        if (p && p.x > 120 && p.x < 700) return p;
      }
      return null;
    });
    expect(pos).not.toBeNull();
    const box = (await page.locator(".atl-stage").boundingBox())!;
    await page.mouse.move(box.x + pos.x, box.y + pos.y);
    await expect(page.locator(".atl-tooltip")).toContainText("request", { timeout: 10_000 }); // from Python
    await page.mouse.click(box.x + pos.x, box.y + pos.y); // Pan: a plain click selects nothing
    await page.locator('.atl-toolbar button[aria-label="Select"]').click();
    await expect.poll(async () => (await python()).tool).toBe("select");
    await page.mouse.click(box.x + pos.x, box.y + pos.y);
    await expect.poll(async () => (await python()).selected.events).toBe(1);
    await page.locator('.atl-toolbar button[aria-label="Order"]').click();
    await expect.poll(async () => (await python()).xscale).toBe("order");
  });

  test("a cell of anytimeline.marimo.selection runs again on a selection, and on nothing else", async ({ page }) => {
    const python = await open(page);
    const runs = async () => JSON.parse(await page.locator("#selection-runs").innerText());
    await expect.poll(async () => (await runs()).runs).toEqual([0]);
    // a tool and the scale switch change synced settings, not the selection
    await page.locator('.atl-toolbar button[aria-label="Select"]').click();
    await expect.poll(async () => (await python()).tool).toBe("select");
    await page.locator('.atl-toolbar button[aria-label="Order"]').click();
    await expect.poll(async () => (await python()).xscale).toBe("order");
    expect((await runs()).runs).toEqual([0]);
    const pos = await page.locator(".atl-root").evaluate((root) => {
      const view = (root as any).__view;
      for (let i = 0; i < 300; i++) {
        const p = view.eventPosition(0, i);
        if (p && p.x > 120 && p.x < 700) return p;
      }
      return null;
    });
    const box = (await page.locator(".atl-stage").boundingBox())!;
    await page.mouse.click(box.x + pos.x, box.y + pos.y);
    await expect.poll(async () => (await runs()).runs).toEqual([0, 1]);
    expect((await runs()).requests).toHaveLength(1);
  });

  test("on_click: a click on an event reaches Python with its row, as marimo state", async ({ page }) => {
    await open(page);
    const clicked = async () => JSON.parse(await page.locator("#clicked").innerText());
    const runs = async () => JSON.parse(await page.locator("#selection-runs").innerText());
    await expect.poll(clicked).toBeNull();
    const pos = await page.locator(".atl-root").evaluate((root) => {
      const view = (root as any).__view;
      for (let i = 0; i < 300; i++) {
        const p = view.eventPosition(0, i);
        if (p && p.x > 120 && p.x < 700) return p;
      }
      return null;
    });
    const box = (await page.locator(".atl-stage").boundingBox())!;
    // Pan: a plain click selects nothing, and Python hears of it
    await page.mouse.click(box.x + pos.x, box.y + pos.y);
    await expect.poll(async () => (await clicked())?.layer, { timeout: 15_000 }).toBe("events");
    const got = await clicked();
    expect(got.row).toBeGreaterThanOrEqual(0);
    expect(got.lane).toBeTruthy();
    expect(got.time).toMatch(/^2026-/);
    expect((await runs()).runs).toEqual([0]); // the selection did not change
    // a Shift-click on it selects the same row
    await page.keyboard.down("Shift");
    await page.mouse.click(box.x + pos.x, box.y + pos.y);
    await page.keyboard.up("Shift");
    await expect.poll(async () => (await runs()).requests).toEqual([got.request]);
    // the click left the event's card open; Escape closes it (a click on the card stays in it)
    await expect(page.locator(".atl-card")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(".atl-card")).toHaveCount(0);
    // a click on empty space in the plot (no event within 16 px): no layer
    const empty = await page.locator(".atl-root").evaluate((root) => {
      const view = (root as any).__view;
      const plot = view.plot();
      const marks: { x: number; y: number }[] = [];
      for (let i = 0; i < view.layers[0].data.count; i++) {
        const p = view.eventPosition(0, i);
        if (p) marks.push(p);
      }
      for (let y = plot.y + 10; y < plot.y + plot.h; y += 7)
        for (let x = plot.x + 10; x < plot.x + plot.w; x += 7) if (marks.every((m) => Math.hypot(m.x - x, m.y - y) > 16)) return { x, y };
      return null;
    });
    expect(empty).not.toBeNull();
    await page.mouse.click(box.x + empty!.x, box.y + empty!.y);
    await expect.poll(async () => (await clicked())?.layer).toBeNull();
  });
});
