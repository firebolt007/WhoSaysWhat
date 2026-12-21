import type { Page } from "@playwright/test";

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
