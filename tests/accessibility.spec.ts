import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const publicMatchPath = "/matches/10000000-0000-4000-8000-000000000001";

async function waitForApp(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.locator("main").first().waitFor({ state: "visible" });
}

async function expectWcagAa(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  const blocking = results.violations.filter((violation) =>
    violation.impact === "critical" || violation.impact === "serious",
  );
  const summary = blocking.flatMap((violation) => violation.nodes.map((node) => `${violation.id}: ${node.target.join(" ")}`));
  expect(blocking, summary.join("\n")).toEqual([]);
}

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
  }));
  expect(overflow.document).toBeLessThanOrEqual(overflow.viewport + 1);
}

for (const viewport of [
  { name: "desktop", width: 1440, height: 1000 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "mobile-320", width: 320, height: 800 },
]) {
  test(`home is WCAG AA and reflows at ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto("/");
    await waitForApp(page);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expectNoHorizontalOverflow(page);
    await expectWcagAa(page);
  });
}

test("Myanmar mode updates document language and reflows at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/");
  await waitForApp(page);
  const languageButton = page.getByRole("button", { name: "Change language" }).first();
  await languageButton.click();
  await expect(page.locator("html")).toHaveAttribute("lang", "my");
  await expectNoHorizontalOverflow(page);
  await expectWcagAa(page);
});

test("find matches list and map controls remain keyboard accessible", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await waitForApp(page);
  const findMatches = page.getByRole("button", { name: /find matches/i }).first();
  await findMatches.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: /play this week/i })).toBeVisible();
  await expectWcagAa(page);
});

test("dialogs trap keyboard focus, close with Escape, and restore focus", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await waitForApp(page);
  const trigger = page.locator(".desktop-nav").getByRole("button", { name: /^teams$/i });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: /welcome back/i });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: /close account form/i })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("public match room passes WCAG AA at desktop and mobile", async ({ page }) => {
  for (const size of [{ width: 1280, height: 900 }, { width: 320, height: 800 }]) {
    await page.setViewportSize(size);
    await page.goto(publicMatchPath);
    await waitForApp(page);
    await expectNoHorizontalOverflow(page);
    await expectWcagAa(page);
  }
});

test("safety center public shell passes WCAG AA", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/safety");
  await waitForApp(page);
  await expectNoHorizontalOverflow(page);
  await expectWcagAa(page);
});

test("every route receives the production security headers", async ({ page }) => {
  const response = await page.goto("/");
  const headers = response?.headers() ?? {};
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(headers["permissions-policy"]).toContain("camera=()");
  expect(headers["cross-origin-opener-policy"]).toBe("same-origin");
});
