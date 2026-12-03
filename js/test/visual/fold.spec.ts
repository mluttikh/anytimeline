import { expect, test, type Page } from "@playwright/test";

// fold="day": each day over one 24-hour axis, a group per day. The axis says clock times,
// and a mark's tooltip its time of day and its day.

async function open(page: Page): Promise<void> {
  await page.goto("/test/visual/harness.html?scene=folded&renderer=webgl2");
  await page.waitForFunction(() => (window as any).__perf?.frame_ms !== undefined, null, { timeout: 15_000 });
}

const view = (page: Page) => page.locator(".atl-root");

test("a folded plot: clock times on the axis, the day and time of day in a tooltip", async ({ page }) => {
  await open(page);
  const labels = await view(page).evaluate((root: any) => {
    const v = root.__view;
    return v.axis.ticks(v.camera.left, v.camera.right, v.plot().w).minor.map((t: { label: string }) => t.label);
  });
  expect(labels).toContain("12:00");
  expect(labels.some((l: string) => l.endsWith(" h"))).toBe(false);
  // Tuesday's build, at 13:30
  const at = await view(page).evaluate((root: any) => {
    const v = root.__view;
    const names: string[] = v.spec.lanes.names;
    const headers: number[] = v.spec.lanes.tree.header;
    const d = v.layers[0].data;
    for (let i = 0; i < d.count; i++) {
      const lane = d.lane[i];
      const header = Math.max(...headers.filter((h) => h <= lane));
      if (names[lane] === "build" && names[header] === "Tue Oct 6, 2026") return v.eventPosition(0, i);
    }
    return null;
  });
  expect(at).not.toBeNull();
  const box = (await page.locator(".atl-stage").boundingBox())!;
  await page.mouse.move(box.x + at.x, box.y + at.y);
  const tip = page.locator(".atl-tooltip.atl-show");
  await expect(tip).toContainText("Tue Oct 6, 2026");
  await expect(tip).toContainText("13:30:00");
  await expect(tip).not.toContainText("1.0 d");
});
