import { expect, test } from "@playwright/test";

// The toolbar's tips (tips.ts): shown 0.15 s after the pointer comes to a button, also a
// grayed one (which says why), and when a button gets the keyboard's focus.
test("a button's tip shows at once, also on a grayed button and on keyboard focus", async ({ page }) => {
  await page.goto("/test/visual/harness.html?scene=trace_waterfall&renderer=canvas2d");
  await page.waitForFunction(() => (window as any).__perf?.frame_ms !== undefined, null, { timeout: 15_000 });
  const tip = page.locator(".atl-button-tip");
  await expect(tip).toBeHidden();
  // no title: the browser's own tooltip would show a second one, a second later
  expect(await page.locator(".atl-toolbar button[title]").count()).toBe(0);
  // a grayed button: the whole timeline, before any zoom
  const home = page.locator('.atl-toolbar button[aria-label="Whole timeline"]');
  await expect(home).toBeDisabled();
  const box = (await home.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect(tip).toBeVisible({ timeout: 600 });
  await expect(tip).toContainText("shown already");
  // under its button
  const t = (await tip.boundingBox())!;
  expect(t.y).toBeGreaterThan(box.y + box.height);
  // to the next button: its tip at once
  const more = page.locator('.atl-toolbar button[aria-label="More"]');
  const mb = (await more.boundingBox())!;
  await page.mouse.move(mb.x + mb.width / 2, mb.y + mb.height / 2);
  await expect(tip).toContainText("legend");
  await expect(more).toHaveAttribute("aria-describedby", /atl-tip-/);
  // away: gone
  await page.mouse.move(5, 600);
  await expect(tip).toBeHidden();
  // keyboard focus shows it (WebKit on macOS does not tab to buttons: a key, then focus)
  await page.locator(".atl-root").focus();
  await page.keyboard.press("Shift");
  await more.focus();
  await expect(tip).toBeVisible();
  await expect(tip).toContainText("legend");
});

test("no tip over an open menu: the ⋯ button's tip waits until its menu closes", async ({ page }) => {
  await page.goto("/test/visual/harness.html?scene=trace_waterfall&renderer=canvas2d");
  await page.waitForFunction(() => (window as any).__perf?.frame_ms !== undefined, null, { timeout: 15_000 });
  const tip = page.locator(".atl-button-tip");
  const button = page.locator('.atl-toolbar button[aria-label="More"]');
  const b = (await button.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await expect(tip).toContainText("export");
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.locator('.atl-toolbar-menu[aria-label="More"]')).toBeVisible();
  await page.mouse.move(b.x + b.width / 2 + 2, b.y + b.height / 2 + 1);
  await page.waitForTimeout(400);
  await expect(tip).toBeHidden();
});
