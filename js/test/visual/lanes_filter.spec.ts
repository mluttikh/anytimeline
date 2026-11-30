import { expect, test, type Page } from "@playwright/test";

// The find box's lane filter ("lane:" and a part of names): only the lanes it keeps show
// while the box is open; Enter keeps it (hides the other lanes), Esc lets it go.

async function open(page: Page, scene: string): Promise<void> {
  await page.goto(`/test/visual/harness.html?scene=${scene}&renderer=canvas2d`);
  await page.waitForFunction(() => (window as any).__perf?.frame_ms !== undefined, null, { timeout: 15_000 });
}

const shownNames = (page: Page) =>
  page.evaluate(() => {
    const v = (document.querySelector(".atl-root") as any).__view;
    return [...v.laneAt].map((l: number) => String(v.spec.lanes.names[l]));
  });
const sent = (page: Page) => page.evaluate(() => (window as any).__log.filter((m: any) => m.set === "hidden_lanes").map((m: any) => m.value));
const asked = (page: Page) => page.evaluate(() => (window as any).__log.filter((m: any) => m.type === "find").length);

async function find(page: Page, text: string): Promise<void> {
  await page.locator(".atl-root").focus();
  await page.keyboard.press("/");
  const input = page.locator(".atl-finder input");
  await expect(input).toBeFocused();
  await input.fill(text);
}

test("lane: shows only the lanes whose names hold it; Esc shows them all again", async ({ page }) => {
  await open(page, "service_time");
  await find(page, "lane:A");
  await expect.poll(() => shownNames(page)).toEqual(["gateway", "auth", "api", "cache"]);
  await expect(page.locator(".atl-finder-status")).toHaveText("4 of 5 lanes · Enter keeps them");
  expect(await asked(page)).toBe(0); // not a search of the marks
  expect(await sent(page)).toEqual([]); // nor hidden lanes: it goes with the box
  await page.locator(".atl-finder input").fill("lane:zzz");
  await expect(page.locator(".atl-finder-status")).toHaveText("no lane");
  await expect.poll(() => shownNames(page)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(page.locator(".atl-finder")).toBeHidden();
  expect(await shownNames(page)).toEqual(["gateway", "auth", "api", "cache", "db"]);
});

test("Enter keeps it: the other lanes hidden, as hidden_lanes", async ({ page }) => {
  await open(page, "service_time");
  await find(page, "lane:ca");
  await expect.poll(() => shownNames(page)).toEqual(["cache"]);
  await page.keyboard.press("Enter");
  await expect(page.locator(".atl-finder")).toBeHidden();
  expect(await shownNames(page)).toEqual(["cache"]);
  expect(await sent(page)).toEqual([["gateway", "auth", "api", "db"]]);
  await expect(page.locator(".atl-hidden-lanes")).toHaveText("4 hidden");
});

test("in groups: a match shows with its group, opened; a group's name shows its lanes", async ({ page }) => {
  await open(page, "host_groups");
  // fold web-1
  await page.evaluate(() => {
    const v = (document.querySelector(".atl-root") as any).__view;
    v.open[0] = 0;
    v.setLaneFilter("x");
    v.setLaneFilter(null);
  });
  expect(await shownNames(page)).toEqual(["web-1", "web-2", "gateway", "auth", "api", "cache", "db"]);
  await find(page, "lane:auth");
  await expect.poll(() => shownNames(page)).toEqual(["web-1", "auth", "web-2", "auth"]);
  await page.locator(".atl-finder input").fill("lane:web-2");
  await expect.poll(() => shownNames(page)).toEqual(["web-2", "gateway", "auth", "api", "cache", "db"]);
  // Esc: as before, web-1 folded
  await page.keyboard.press("Escape");
  expect(await shownNames(page)).toEqual(["web-1", "web-2", "gateway", "auth", "api", "cache", "db"]);
});
