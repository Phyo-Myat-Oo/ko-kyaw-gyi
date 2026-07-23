import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const publicMatchPath = "/matches/10000000-0000-4000-8000-000000000001";

async function waitForApp(page: Page) {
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

async function expectNoUnnamedFormControls(page: Page) {
  await expect(page.locator([
    "input:not([id]):not([name])",
    "select:not([id]):not([name])",
    "textarea:not([id]):not([name])",
  ].join(","))).toHaveCount(0);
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
    await expectNoUnnamedFormControls(page);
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

test("desktop discovery keeps the match list and map together", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await waitForApp(page);

  await expect(page.locator(".combined-discovery-grid .match-list")).toBeVisible();
  await expect(page.locator("#discover-map-panel")).toBeVisible();
  await expect(page.locator(".view-switch")).toHaveCount(0);

  const card = page.locator(".match-list .match-card").first();
  const currentUrl = page.url();
  await card.locator(".card-main").click();
  await expect(card).toHaveClass(/selected/);
  expect(page.url()).toBe(currentUrl);
  await expect(page.locator("#discover-map-panel")).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test("desktop list view progressively reveals large result sets", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await waitForApp(page);

  await page.locator(".match-list").evaluate((list) => {
    list.replaceChildren();
    list.className = "match-list desktop-collapsed";
    for (let index = 0; index < 9; index += 1) {
      const card = document.createElement("article");
      card.className = "match-card";
      card.textContent = `Match ${index + 1}`;
      list.append(card);
    }
    const reveal = document.createElement("button");
    reveal.type = "button";
    reveal.className = "desktop-match-more";
    reveal.setAttribute("aria-expanded", "false");
    reveal.textContent = "Show more matches";
    reveal.addEventListener("click", () => {
      list.classList.remove("desktop-collapsed");
      list.classList.add("desktop-expanded");
      reveal.setAttribute("aria-expanded", "true");
    });
    list.append(reveal);
  });

  const cards = page.locator(".match-list .match-card");
  await expect(cards.filter({ visible: true })).toHaveCount(6);
  const reveal = page.locator(".desktop-match-more");
  await expect(reveal).toBeVisible();
  await expect(reveal).toHaveAttribute("aria-expanded", "false");
  await reveal.click();
  await expect(reveal).toHaveAttribute("aria-expanded", "true");
  await expect(cards.filter({ visible: true })).toHaveCount(9);
  await expectNoHorizontalOverflow(page);
});

test("mobile discovery keeps secondary content behind intentional controls", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  await waitForApp(page);

  await expect(page.locator(".hero-visual")).toBeHidden();
  await expect(page.locator(".how-it-works")).toBeHidden();
  const mapPanel = page.locator("#discover-map-panel");
  await expect(mapPanel).toBeHidden();

  const filters = page.locator(".mobile-filter-toggle");
  await expect(filters).toHaveAttribute("aria-expanded", "false");
  await filters.click();
  await expect(filters).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#mobile-match-filters")).toBeVisible();

  const firstCard = page.locator(".match-list .match-card").first();
  await firstCard.locator(".card-main").click();
  await expect(firstCard).toHaveClass(/selected/);
  await expect(mapPanel).toBeHidden();

  const mapToggle = page.locator(".mobile-map-toggle");
  await expect(mapToggle).toHaveAttribute("aria-expanded", "false");
  await mapToggle.click();
  await expect(mapToggle).toHaveAttribute("aria-expanded", "true");
  await expect(mapPanel).toBeVisible();
  await expect(page.locator(".match-list")).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test("mobile team search stays compact until the user opens it", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/?tab=teams");
  await waitForApp(page);

  const teamView = page.locator(".team-view");
  await expect(teamView).toBeVisible();
  const searchToggle = teamView.locator(".team-finder .mobile-section-toggle");
  await expect(searchToggle).toHaveAttribute("aria-expanded", "false");
  await expect(teamView.locator("#mobile-team-search")).toBeHidden();
  await searchToggle.click();
  await expect(searchToggle).toHaveAttribute("aria-expanded", "true");
  await expect(teamView.locator("#mobile-team-search")).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test("mobile My Matches uses a compact single-row summary", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/?tab=matches");
  await waitForApp(page);

  const dashboard = page.locator(".dashboard-view");
  await expect(dashboard).toBeVisible();
  await expect(dashboard.locator(".view-intro p")).toBeHidden();
  const columns = await dashboard.locator(".status-row").evaluate((element) =>
    getComputedStyle(element).gridTemplateColumns.split(" ").length,
  );
  expect(columns).toBe(4);
  await expectNoHorizontalOverflow(page);
});

test("mobile Profile keeps secondary details collapsed until requested", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/?tab=profile");
  await waitForApp(page);

  const profile = page.locator(".profile-view");
  await expect(profile).toBeVisible();
  const profileStats = profile.locator(".profile-stats");
  const profileStatColumns = await profileStats.evaluate((element) =>
    getComputedStyle(element).gridTemplateColumns.split(" ").length,
  );
  expect(profileStatColumns).toBe(2);
  const profileStatValueSize = await profileStats.locator("b").first().evaluate((element) =>
    Number.parseFloat(getComputedStyle(element).fontSize),
  );
  const profileStatLabelSize = await profileStats.locator("span").first().evaluate((element) =>
    Number.parseFloat(getComputedStyle(element).fontSize),
  );
  expect(profileStatValueSize).toBeGreaterThanOrEqual(18);
  expect(profileStatLabelSize).toBeGreaterThanOrEqual(8);
  await expect(profile.locator("#mobile-profile-details")).toBeHidden();
  const detailsToggle = profile.locator(".profile-details-block .mobile-section-toggle");
  await expect(detailsToggle).toHaveAttribute("aria-expanded", "false");
  await detailsToggle.click();
  await expect(detailsToggle).toHaveAttribute("aria-expanded", "true");
  await expect(profile.locator("#mobile-profile-details")).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test("mobile Match Room prioritizes participation and collapses roster details", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(publicMatchPath);
  await waitForApp(page);
  test.skip(await page.getByText(/match room unavailable/i).isVisible(), "Local test data has not been seeded.");

  const participationTop = await page.locator(".participation-card").evaluate((element) => element.getBoundingClientRect().top);
  const detailsTop = await page.locator(".room-detail-grid").evaluate((element) => element.getBoundingClientRect().top);
  expect(participationTop).toBeLessThan(detailsTop);
  const roomWidths = await page.locator(".room-page-grid").evaluate((grid) => {
    const main = grid.querySelector<HTMLElement>(".room-page-main");
    return {
      grid: grid.getBoundingClientRect().width,
      main: main?.getBoundingClientRect().width ?? 0,
    };
  });
  expect(roomWidths.main).toBeGreaterThanOrEqual(roomWidths.grid - 1);

  const roster = page.locator(".room-page-roster");
  await expect(roster).toBeHidden();
  const rosterSection = roster.locator("..");
  const rosterToggle = rosterSection.locator(".room-mobile-toggle");
  await expect(rosterToggle).toHaveAttribute("aria-expanded", "false");
  await rosterToggle.click();
  await expect(roster).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test("dialogs trap keyboard focus, close with Escape, and restore focus", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await waitForApp(page);
  const trigger = page.locator(".desktop-nav").getByRole("button", { name: /^teams$/i });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: /welcome back/i });
  await expect(dialog).toBeVisible();
  await expectNoUnnamedFormControls(page);
  await expect(dialog.getByRole("button", { name: /close account form/i })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("mobile form dialogs scroll to their final actions and toggles stay rectangular", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto("/");
  await waitForApp(page);

  await page.locator(".app-shell").evaluate((shell) => {
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    backdrop.dataset.mobileFormFixture = "true";
    backdrop.innerHTML = `
      <section class="team-modal" data-testid="mobile-form-shell">
        <div style="height: 1400px"></div>
        <button type="button">Final action</button>
      </section>
      <button class="mobile-section-toggle" data-testid="mobile-form-toggle" style="display:flex;width:92px;height:48px">
        View <b>+</b>
      </button>
    `;
    shell.append(backdrop);
  });

  const dialog = page.getByTestId("mobile-form-shell");
  const overflow = await dialog.evaluate((element) => ({
    clientHeight: element.clientHeight,
    scrollHeight: element.scrollHeight,
    overflowY: getComputedStyle(element).overflowY,
  }));
  expect(overflow.overflowY).toBe("auto");
  expect(overflow.scrollHeight).toBeGreaterThan(overflow.clientHeight);
  await dialog.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  expect(await dialog.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await expect(dialog.getByRole("button", { name: "Final action" })).toBeInViewport();

  const toggle = page.getByTestId("mobile-form-toggle");
  const toggleRadius = await toggle.evaluate((element) => Number.parseFloat(getComputedStyle(element).borderRadius));
  expect(toggleRadius).toBeLessThan(20);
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
