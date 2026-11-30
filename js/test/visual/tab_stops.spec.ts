import { expect, test, type Page } from "@playwright/test";

// The toolbar and each group of the legend's entries are one Tab stop each, the arrows
// moving inside (the ARIA toolbar pattern): Tab passes a plot in a few presses. The marks
// (marks.spec.ts) are a stop of their own, before the toolbar.

async function open(page: Page): Promise<void> {
  await page.goto("/test/visual/harness.html?scene=service_time&renderer=canvas2d");
  await page.waitForFunction(() => (window as any).__perf?.frame_ms !== undefined, null, { timeout: 15_000 });
}

/** What has the focus: its label, or its role and text. */
const focused = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || !el.closest(".atl-root")) return "outside";
    if (el.classList.contains("atl-root")) return "plot";
    if (el.classList.contains("atl-marks")) return "marks";
    return el.getAttribute("aria-label") ?? `${el.getAttribute("role")}:${el.textContent}`;
  });

/** The focus stops Tab passes, from the plot until it leaves it. */
async function stops(page: Page): Promise<string[]> {
  await page.locator(".atl-root").focus();
  const seen = [await focused(page)];
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press("Tab");
    const f = await focused(page);
    if (f === "outside") break;
    seen.push(f);
  }
  return seen;
}

test("Tab passes the toolbar and the legend's entries in one press each", async ({ page }) => {
  await open(page);
  const tabs = await stops(page);
  // the plot, its marks (marknav), the toolbar, the legend's level entries
  expect(tabs).toEqual(["plot", "marks", "Pan", "checkbox:info"]);
});

test("the arrows move along the toolbar; Home and End; the down arrow opens ⋯", async ({ page }) => {
  await open(page);
  await page.locator(".atl-marks").focus();
  await page.keyboard.press("Tab");
  expect(await focused(page)).toBe("Pan");
  await page.keyboard.press("ArrowRight");
  expect(await focused(page)).toBe("Zoom");
  // the plot's keys do not move the view meanwhile
  const view = () => page.evaluate(() => (document.querySelector(".atl-root") as any).__view.camera.left);
  const before = await view();
  await page.keyboard.press("ArrowLeft");
  expect(await focused(page)).toBe("Pan");
  await page.keyboard.press("ArrowLeft"); // wraps
  expect(await focused(page)).toBe("More");
  expect(await view()).toBe(before);
  await page.keyboard.press("Home");
  expect(await focused(page)).toBe("Pan");
  await page.keyboard.press("End");
  expect(await focused(page)).toBe("More");
  await page.keyboard.press("ArrowDown");
  await expect(page.locator(".atl-toolbar-menu[aria-label='More']")).toBeVisible();
  expect(await focused(page)).not.toBe("More");
  await page.keyboard.press("Escape");
  // the toolbar's stop is the button last in focus: Tab comes back to it
  await page.locator(".atl-marks").focus();
  await page.keyboard.press("Tab");
  expect(await focused(page)).toBe("More");
  // a key of the plot's still works from a button
  await page.keyboard.press("z");
  await expect(page.locator(".atl-toolbar button[aria-label='Zoom']")).toHaveAttribute("aria-pressed", "true");
});

test("in the legend the arrows move between entries and Space hides one", async ({ page }) => {
  await open(page);
  await page.locator(".atl-marks").focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  expect(await focused(page)).toBe("checkbox:info");
  await page.keyboard.press("ArrowDown");
  expect(await focused(page)).toBe("checkbox:warning");
  await page.keyboard.press("End");
  expect(await focused(page)).toBe("checkbox:error");
  await page.keyboard.press("Space");
  await expect(page.locator(".atl-legend [role=checkbox]", { hasText: "error" })).toHaveAttribute("aria-checked", "false");
  await expect(page.locator(".atl-legend [role=group]")).toHaveAttribute("aria-label", "level");
});

test("with toolbar=False the range buttons are the toolbar's one stop", async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const m = (window as any).__model;
    m.state._spec = { ...m.state._spec, time: { ...m.state._spec.time, ranges: [{ label: "5min", span: 300e9 }, { label: "all", span: null }] } };
    m.emit("change:_spec");
    m.state.toolbar = false;
    m.emit("change:toolbar");
  });
  await expect(page.locator(".atl-range").first()).toBeVisible();
  const tabs = await stops(page);
  expect(tabs).toEqual(["plot", "marks", "Show 5min", "checkbox:info"]);
});
