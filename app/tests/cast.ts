import type { Page } from "./fixtures";

/**
 * The cast most tests read with: 桂 as main, then 高杉. The first visit's
 * cast is empty (doc/CHARACTER_PAGE_V2.md §1), so these tests save it before
 * their own first navigation.
 */
export async function castKatsuraTakasugi(page: Page): Promise<void> {
  await page.goto("/");
  await page.waitForFunction(
    () => localStorage.getItem("whosayswhat.reader.v2") !== null,
  );
  // Edit storage with the app closed (a plain file on the same origin): the
  // running app would keep its empty cast, and the test's next navigation
  // would only change the hash instead of loading the page.
  await page.goto("/data/manifest.json");
  await page.evaluate(() => {
    const key = "whosayswhat.reader.v2";
    const data = JSON.parse(localStorage.getItem(key)!);
    data.settings.main = "gintama:katsura";
    data.settings.others = ["gintama:takasugi"];
    localStorage.setItem(key, JSON.stringify(data));
  });
}

/**
 * Home's cast menu (a name in 「今天上场」 opens it): press one of its
 * buttons, 「让X当主视角」 or 「让X下场」, then close the menu again.
 */
export async function castMenu(page: Page, name: string): Promise<void> {
  await page.locator(".cast-chip").first().click();
  await page.locator(".cast-menu").getByRole("button", { name, exact: true }).click();
  if (await page.locator(".cast-menu").count()) await page.keyboard.press("Escape");
}
