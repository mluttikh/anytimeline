import type { Page } from "@playwright/test";

/** Choose an entry of the toolbar's ⋯ menu (by its name for screen readers). */
export async function choose(page: Page, label: string, root = page.locator(".atl-root").first()): Promise<void> {
  await root.locator('.atl-toolbar button[aria-label="More"]').click();
  await root.locator(`.atl-toolbar .atl-toolbar-menu button[aria-label="${label}"]`).click();
}
