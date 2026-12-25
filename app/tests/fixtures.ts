import { test as base } from "@playwright/test";

// The app saves its data once while starting. A test that edits saved data
// before that save loses its edit, so `goto` and `reload` on the app wait
// until it has started (main.ts sets <html data-ready="true">). Plain files
// (like /data/manifest.json, used to edit storage with the app closed) and
// pages that never start the app are not waited for.
export * from "@playwright/test";

export const test = base.extend({
  page: async ({ page }, use) => {
    const ready = async () => {
      if (page.url().includes("/data/")) return;
      await page
        .waitForFunction(() => document.documentElement.dataset.ready === "true", null, {
          timeout: 15_000,
        })
        .catch(() => {});
    };
    const goto = page.goto.bind(page);
    const reload = page.reload.bind(page);
    page.goto = async (url, options) => {
      const response = await goto(url, options);
      await ready();
      return response;
    };
    page.reload = async (options) => {
      const response = await reload(options);
      await ready();
      return response;
    };
    await use(page);
  },
});
