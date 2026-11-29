import { expect, test, type Page } from "@playwright/test";

// A typed range: a click on the axis' date (or the key g) opens a box; Enter shows what was
// typed, text it cannot read stays with a hint; Escape closes it.

async function open(page: Page): Promise<void> {
  await page.goto("/test/visual/harness.html?scene=service_time&renderer=canvas2d");
  await page.waitForFunction(() => (window as any).__perf?.frame_ms !== undefined, null, { timeout: 15_000 });
}

/** The view as the axis writes it at its ends, and where the date row is. */
const state = (page: Page) =>
  page.evaluate(() => {
    const root = document.querySelector(".atl-root") as any;
    const v = root.__view;
    const stage = root.querySelector(".atl-stage").getBoundingClientRect();
    const plot = v.plot();
    const iso = (x: number) => new Date(Number(v.axis.nsOf(x) / 1_000_000n)).toISOString();
    return { from: iso(v.camera.left), to: iso(v.camera.right), xscale: v.xscale, x: stage.left + plot.x + 120, y: stage.top + 6 };
  });

const box = (page: Page) => page.locator(".atl-goto-input");

test("a click on the axis' date opens the box; Enter shows the range typed", async ({ page }) => {
  await open(page);
  const s = await state(page);
  const day = s.from.slice(0, 10);
  await page.mouse.click(s.x, s.y);
  await expect(box(page)).toBeFocused();
  // what it cannot read: the box stays, with what it can
  await box(page).fill("soon");
  await box(page).press("Enter");
  await expect(page.locator(".atl-goto-error")).toContainText("14:00 to 14:30");
  await expect(box(page)).toHaveAttribute("aria-invalid", "true");
  await box(page).fill("08:20 to 08:25");
  await expect(box(page)).not.toHaveAttribute("aria-invalid", "true");
  await box(page).press("Enter");
  await expect(box(page)).toHaveCount(0);
  await page.waitForTimeout(500);
  const t = await state(page);
  expect(t.from).toBe(`${day}T08:20:00.000Z`);
  expect(t.to).toBe(`${day}T08:25:00.000Z`);
  // Back: the view before
  await page.keyboard.press("Backspace");
  await page.waitForTimeout(500);
  expect((await state(page)).from).toBe(s.from);
});

test("a double-click on the date zooms to the ticks without the box; g opens it; Escape closes", async ({ page }) => {
  await open(page);
  const s = await state(page);
  await page.mouse.dblclick(s.x, s.y);
  await page.waitForTimeout(500);
  await expect(box(page)).toHaveCount(0);
  expect((await state(page)).from).not.toBe(s.from);
  await page.locator(".atl-root").focus();
  await page.keyboard.press("g");
  await expect(box(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(box(page)).toHaveCount(0);
  await expect(page.locator(".atl-root")).toBeFocused();
});

test("on the Order scale a typed range shows the events in it", async ({ page }) => {
  await open(page);
  const day = (await state(page)).from.slice(0, 10);
  await page.locator(".atl-root").focus();
  await page.keyboard.press("t");
  await expect.poll(async () => (await state(page)).xscale).toBe("order");
  await page.keyboard.press("g");
  await box(page).fill("08:20 to 08:25");
  await box(page).press("Enter");
  await page.waitForTimeout(500);
  // the events at the view's ends are those just inside the range
  const ends = await page.evaluate(() => {
    const v = (document.querySelector(".atl-root") as any).__view;
    const t = (r: number) => new Date(Number(v.axis.nsOf(v.seq.time(r)) / 1_000_000n)).toISOString();
    return [t(Math.ceil(v.camera.left)), t(Math.floor(v.camera.right))];
  });
  expect(ends[0] >= `${day}T08:20:00`).toBe(true);
  expect(ends[1] <= `${day}T08:25:00`).toBe(true);
  expect(ends[1] >= `${day}T08:24:00`).toBe(true);
});
