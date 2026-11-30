import { expect, test, type Page } from "@playwright/test";

// The marks by keyboard (marknav.ts): a Tab stop of their own, a tree of the plot, its
// groups, their lanes and the lanes' marks. ↓ enters, ↑ leaves, ← → move, Enter selects.

async function open(page: Page, scene: string): Promise<void> {
  await page.goto(`/test/visual/harness.html?scene=${scene}&renderer=canvas2d`);
  await page.waitForFunction(() => (window as any).__perf?.frame_ms !== undefined, null, { timeout: 15_000 });
}

/** Where the keyboard is: its level, the lane's name, and the mark in focus. */
const where = (page: Page) =>
  page.evaluate(() => {
    const v = (document.querySelector(".atl-root") as any).__view;
    const names: string[] = v.spec.lanes.names;
    const nav = v.nav;
    return {
      level: nav?.level ?? null,
      lane: nav && nav.lane >= 0 ? names[nav.lane] : null,
      mark: v.focus ? { lane: names[v.focus.lane], x: v.focus.x, index: v.focus.index, layer: v.focus.layer } : null,
    };
  });

/** What the live region says now, once the keys are quiet. */
const said = (page: Page) => page.locator(".atl-announce");

const press = async (page: Page, ...keys: string[]) => {
  for (const k of keys) {
    await page.keyboard.press(k);
    await page.waitForTimeout(60);
  }
};

test("↓ enters the lanes and a lane's marks; ← → move; ↑ leaves; Esc goes back to the plot", async ({ page }) => {
  await open(page, "service_time");
  await page.locator(".atl-marks").focus();
  expect(await where(page)).toMatchObject({ level: "plot" });
  await expect(said(page)).toHaveText(/^Requests through services, 2[\s\u202f]256 events, 5 lanes, down arrow goes into them$/);
  await expect(said(page)).toHaveAttribute("role", "status");
  await press(page, "ArrowDown");
  expect(await where(page)).toMatchObject({ level: "lane", lane: "gateway" });
  await expect(said(page)).toHaveText(/^gateway, \d+ events, 1 of 5$/);
  await press(page, "ArrowRight");
  expect(await where(page)).toMatchObject({ level: "lane", lane: "auth" });
  await press(page, "ArrowLeft", "ArrowLeft"); // the first: stays
  expect(await where(page)).toMatchObject({ level: "lane", lane: "gateway" });
  await expect(said(page)).toHaveText("The first");
  await press(page, "End");
  expect(await where(page)).toMatchObject({ level: "lane", lane: "db" });
  // into the marks: the first from the view's left edge, with its tooltip
  await press(page, "ArrowDown");
  await expect.poll(async () => (await where(page)).level).toBe("mark");
  const first = (await where(page)).mark!;
  expect(first.lane).toBe("db");
  await expect(page.locator(".atl-tooltip.atl-show")).toBeVisible();
  // the mark as its tooltip shows it (not its lane), and its place in the lane
  const inLane = await page.evaluate(() => {
    const v = (document.querySelector(".atl-root") as any).__view;
    const s = v.layers[0].data.laneStarts;
    return s[v.focus.lane + 1] - s[v.focus.lane];
  });
  await expect(said(page)).toHaveText(new RegExp(`^time .*, level \\w+, .*\\d+ of ${inLane}$`));
  await expect(said(page)).not.toContainText("db");
  await press(page, "ArrowRight");
  await expect.poll(async () => (await where(page)).mark?.index).not.toBe(first.index);
  const second = (await where(page)).mark!;
  expect(second.lane).toBe("db");
  expect(second.x).toBeGreaterThanOrEqual(first.x);
  await press(page, "ArrowLeft");
  await expect.poll(async () => (await where(page)).mark?.index).toBe(first.index);
  await press(page, "ArrowUp");
  expect(await where(page)).toMatchObject({ level: "lane", lane: "db", mark: null });
  await expect(page.locator(".atl-tooltip.atl-show")).toHaveCount(0);
  await press(page, "ArrowUp");
  expect(await where(page)).toMatchObject({ level: "plot" });
  await press(page, "Escape");
  await expect(page.locator(".atl-root")).toBeFocused();
  expect(await where(page)).toMatchObject({ level: null });
  // back in: where it was
  await page.locator(".atl-marks").focus();
  expect(await where(page)).toMatchObject({ level: "plot" });
});

test("End among a lane's marks goes to its last; Enter selects the mark", async ({ page }) => {
  await open(page, "service_time");
  await page.locator(".atl-marks").focus();
  await press(page, "ArrowDown", "ArrowDown");
  await expect.poll(async () => (await where(page)).level).toBe("mark");
  await press(page, "End");
  const last = await page.evaluate(() => {
    const v = (document.querySelector(".atl-root") as any).__view;
    const l = v.layers[0];
    let best = -Infinity;
    for (let i = 0; i < l.data.count; i++) if (l.data.lane[i] === v.focus.lane) best = Math.max(best, l.data.time[i]);
    return best;
  });
  await expect.poll(async () => (await where(page)).mark?.x).toBe(last);
  await press(page, "Enter");
  const picks = await page.evaluate(() => (window as any).__log.filter((m: any) => m.set === "_pick").map((m: any) => m.value));
  const mark = (await where(page)).mark!;
  expect(picks.at(-1)).toMatchObject({ kind: "click", layer: mark.layer, index: mark.index, mode: "replace" });
});

test("with groups: ↓ enters a group, then its lanes; ↑ goes back to the group", async ({ page }) => {
  await open(page, "host_groups");
  await page.locator(".atl-marks").focus();
  await press(page, "ArrowDown");
  expect(await where(page)).toMatchObject({ level: "lane", lane: "web-1" });
  await press(page, "ArrowRight");
  expect(await where(page)).toMatchObject({ level: "lane", lane: "web-2" });
  await expect(said(page)).toHaveText(/^web-2, group, 5 lanes, [\d\s\u202f,]+ events, open, 2 of 2$/);
  await press(page, "ArrowDown");
  const inside = await where(page);
  expect(inside.level).toBe("lane");
  expect(inside.lane).not.toBe("web-2");
  // the lanes of the group: → stays in it
  await press(page, "End");
  const last = await page.evaluate(() => {
    const v = (document.querySelector(".atl-root") as any).__view;
    const tree = v.spec.lanes.tree;
    const h = v.spec.lanes.names.indexOf("web-2");
    return v.spec.lanes.names[h + tree.size[h] - 1];
  });
  expect(await where(page)).toMatchObject({ level: "lane", lane: last });
  await press(page, "ArrowUp");
  expect(await where(page)).toMatchObject({ level: "lane", lane: "web-2" });
  // Space folds the group; ↓ unfolds it again on the way in
  await press(page, "Space");
  const open_ = () => page.evaluate(() => {
    const v = (document.querySelector(".atl-root") as any).__view;
    return v.open[v.spec.lanes.names.indexOf("web-2")];
  });
  expect(await open_()).toBe(0);
  await press(page, "ArrowDown");
  expect(await open_()).toBe(1);
});
