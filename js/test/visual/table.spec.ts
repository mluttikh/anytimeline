import { expect, test, type Page } from "@playwright/test";

// "Show as table" (table.ts): the selection, else the marks in the time range shown, as a
// table under the plot that sorts by a click on a column's name; at most 500 rows.

async function open(page: Page, scene: string): Promise<void> {
  await page.goto(`/test/visual/harness.html?scene=${scene}&renderer=canvas2d`);
  await page.waitForFunction(() => (window as any).__perf?.frame_ms !== undefined, null, { timeout: 15_000 });
}

async function showTable(page: Page): Promise<void> {
  await page.locator('.atl-toolbar button[aria-label="More"]').click();
  await page.locator('[role=menuitemcheckbox][aria-label="Show as table"]').click();
  await expect(page.locator(".atl-table")).toBeVisible();
}

const rows = (page: Page) => page.locator(".atl-table tbody tr");
const column = (page: Page, name: string) =>
  page.evaluate((n) => {
    const heads = [...document.querySelectorAll(".atl-table th")].map((th) => th.textContent!.replace(/ [▲▼]$/, ""));
    const k = heads.indexOf(n);
    return [...document.querySelectorAll(".atl-table tbody tr")].map((tr) => tr.children[k]?.textContent ?? "");
  }, name);

test("the marks in the time range shown, at most 500, with a count; sorted by a click", async ({ page }) => {
  await open(page, "service_time");
  await showTable(page);
  await expect(page.locator(".atl-table-count")).toHaveText(/^500 of 2[\s ]256 marks in the time range shown$/);
  await expect(rows(page)).toHaveCount(500);
  await expect(page.locator('[role=menuitemcheckbox][aria-label="Show as table"]')).toHaveAttribute("aria-checked", "true");
  // the tooltip's columns, and Python's (the harness answers a row and bytes)
  await expect(page.locator(".atl-table th")).toContainText(["service", "time", "level", "event", "row", "bytes"]);
  const time = page.locator(".atl-table th", { hasText: "time" });
  await time.locator("button").click();
  await expect(time).toHaveAttribute("aria-sort", "ascending");
  let times = await column(page, "time");
  expect([...times].sort()).toEqual(times);
  await time.locator("button").click();
  await expect(time).toHaveAttribute("aria-sort", "descending");
  times = await column(page, "time");
  expect([...times].sort().reverse()).toEqual(times);
  // numbers sort as numbers, and sit right
  await expect(page.locator(".atl-table th", { hasText: "bytes" })).toHaveClass(/atl-num/);
  // zoomed in: fewer rows, all of them
  await page.evaluate(() => {
    const v = (document.querySelector(".atl-root") as any).__view;
    v.camera.fit(v.camera.left, v.camera.left + v.camera.span / 40, 0);
    v.afterMove();
  });
  await expect(page.locator(".atl-table-count")).toHaveText(/^\d+ marks in the time range shown$/);
  const n = Number((await page.locator(".atl-table-count").textContent())!.split(" ")[0]);
  await expect(rows(page)).toHaveCount(n);
});

test("the selection when there is one; a click on a row shows its mark; Close", async ({ page }) => {
  await open(page, "service_routes");
  await showTable(page);
  await expect(page.locator(".atl-table-count")).toHaveText("6 marks selected");
  await expect(rows(page)).toHaveCount(6);
  expect(new Set(await column(page, "request"))).toEqual(new Set(["r0211"]));
  await rows(page).nth(2).click();
  const focus = await page.evaluate(() => (document.querySelector(".atl-root") as any).__view.focus?.text);
  expect(focus).toBe((await column(page, "text"))[2]);
  // tab-separated for a spreadsheet: the columns' names, then the rows
  const tsv: string = await page.evaluate(() => (document.querySelector(".atl-root") as any).__view.marksTable.tsv());
  expect(tsv.split("\n")).toHaveLength(7);
  expect(tsv.split("\n")[0].split("\t")).toContain("request");
  await page.locator(".atl-table button", { hasText: "Close" }).click();
  await expect(page.locator(".atl-table")).toBeHidden();
  await expect(page.locator(".atl-root")).toBeFocused();
});

test("categories hidden by the legend are not listed", async ({ page }) => {
  await open(page, "service_time");
  await page.evaluate(() => {
    const v = (document.querySelector(".atl-root") as any).__view;
    v.camera.fit(v.camera.left, v.camera.left + v.camera.span / 20, 0);
    v.afterMove();
  });
  await showTable(page);
  await expect(page.locator(".atl-table-count")).toHaveText(/marks in the time range shown$/);
  const all = await rows(page).count();
  expect(new Set(await column(page, "level"))).toContain("info");
  await page.locator(".atl-legend [role=checkbox]", { hasText: "info" }).click();
  await expect.poll(() => rows(page).count()).toBeLessThan(all);
  expect(new Set(await column(page, "level"))).not.toContain("info");
});
