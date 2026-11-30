import { expect, test, type Page } from "@playwright/test";

// Hidden lanes (Timeline.hidden_lanes, lanemenu.ts): a lane's menu hides it, the header's
// "N hidden" shows them again, Python's setting hides them, and finding one shows it.

async function open(page: Page, scene: string): Promise<void> {
  await page.goto(`/test/visual/harness.html?scene=${scene}&renderer=canvas2d`);
  await page.waitForFunction(() => (window as any).__perf?.frame_ms !== undefined, null, { timeout: 15_000 });
}

/** The page point on lane `name`'s name (its first, when names repeat). */
async function laneName(page: Page, name: string): Promise<{ x: number; y: number }> {
  return page.evaluate((n) => {
    const v = (document.querySelector(".atl-root") as any).__view;
    const lane = v.spec.lanes.names.indexOf(n);
    const r = v.stage.getBoundingClientRect();
    return { x: r.left + v.plot().x / 2, y: r.top + v.plot().y - v.scrollY + v.rowMid(v.slot[lane]) };
  }, name);
}

const rows = (page: Page) => page.evaluate(() => (document.querySelector(".atl-root") as any).__view.laneAt.length as number);
const shownNames = (page: Page) =>
  page.evaluate(() => {
    const v = (document.querySelector(".atl-root") as any).__view;
    return [...v.laneAt].map((l: number) => String(v.spec.lanes.names[l]));
  });
const sent = (page: Page) => page.evaluate(() => (window as any).__log.filter((m: any) => m.set === "hidden_lanes").map((m: any) => m.value));

test("a right-click on a lane hides it; the header's button shows it again", async ({ page }) => {
  await open(page, "service_time");
  const at = await laneName(page, "cache");
  await page.mouse.click(at.x, at.y, { button: "right" });
  const menu = page.locator(".atl-lane-menu");
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("menuitem")).toHaveText(["Pin to the top", "Hide cache"]);
  await expect(menu.getByRole("menuitem").first()).toBeFocused();
  await menu.getByRole("menuitem", { name: "Hide cache" }).click();
  await expect(menu).toHaveCount(0);
  expect(await shownNames(page)).toEqual(["gateway", "auth", "api", "db"]);
  expect(await sent(page)).toEqual([["cache"]]);
  const button = page.locator(".atl-hidden-lanes");
  await expect(button).toHaveText("1 hidden");
  await expect(button).toHaveAttribute("aria-label", "1 lane hidden (cache): show it");
  // a right-click on a row (not its name) too; the menu offers to show the hidden lane
  const db = await laneName(page, "db");
  await page.mouse.click(db.x + 300, db.y, { button: "right" });
  await expect(menu.getByRole("menuitem")).toHaveText(["Pin to the top", "Hide db", "Show the hidden lane"]);
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(page.locator(".atl-root")).toBeFocused();
  await button.click();
  await expect(button).toBeHidden();
  expect(await rows(page)).toBe(5);
  expect(await sent(page)).toEqual([["cache"], []]);
});

test("Python's lanes hidden; a group's lane hides its lanes; names repeat over groups", async ({ page }) => {
  await open(page, "host_groups");
  const set = (names: string[]) =>
    page.evaluate((n) => {
      const m = (window as any).__model;
      m.state.hidden_lanes = n;
      m.emit("change:hidden_lanes");
    }, names);
  await set(["auth"]);
  expect(await shownNames(page)).toEqual(["web-1", "gateway", "api", "cache", "db", "web-2", "gateway", "api", "cache", "db"]);
  await expect(page.locator(".atl-hidden-lanes")).toHaveText("1 hidden");
  await set(["web-1"]);
  expect(await shownNames(page)).toEqual(["web-2", "gateway", "auth", "api", "cache", "db"]);
  expect(await sent(page)).toEqual([]); // Python's own: not sent back
  // a lane found shows it again
  await set(["db"]);
  await page.evaluate(() => {
    const v = (document.querySelector(".atl-root") as any).__view;
    v.focusLane(v.spec.lanes.names.indexOf("db"));
  });
  expect(await rows(page)).toBe(12);
  expect(await sent(page)).toEqual([[]]);
});

test("by keyboard: the context-menu key on a lane among the marks", async ({ page }) => {
  await open(page, "service_time");
  await page.locator(".atl-marks").focus();
  await page.keyboard.press("ArrowDown"); // the first lane in sight: gateway
  await page.keyboard.press("ArrowRight"); // auth
  await page.keyboard.press("Shift+F10");
  const menu = page.locator(".atl-lane-menu");
  await expect(menu.getByRole("menuitem").first()).toBeFocused();
  await page.keyboard.press("ArrowDown"); // Hide auth
  await page.keyboard.press("Enter");
  await expect(menu).toHaveCount(0);
  await expect(page.locator(".atl-marks")).toBeFocused();
  expect(await shownNames(page)).toEqual(["gateway", "api", "cache", "db"]);
  // the keyboard is on the lane in auth's row now
  const nav = await page.evaluate(() => {
    const v = (document.querySelector(".atl-root") as any).__view;
    return [v.nav.level, String(v.spec.lanes.names[v.nav.lane])];
  });
  expect(nav).toEqual(["lane", "api"]);
});
