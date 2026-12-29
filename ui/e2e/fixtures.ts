import { test as base } from "@playwright/test";

export { expect, type Page } from "@playwright/test";

// Playwright's `test`, with every request of the browser, navigations too, sent
// by Node instead. Chromium aborts requests under way with
// net::ERR_NETWORK_CHANGED when the machine's network changes, and Docker
// making or removing a network or container counts as one: the tests' own
// Gitea instances do that, also beside a run. Every browser test takes `test`
// from here (`just lint` checks it). A route of a test's own that lets a
// request through ends in `route.fallback()`, not `route.continue()`, so that
// the request comes here.
export const test = base.extend({
  context: async ({ context }, use) => {
    // with the browser's headers and the context's cookies; a redirect is
    // handed back to the browser, so that it follows it as before
    await context.route("**/*", async (route) =>
      route.fulfill({ response: await route.fetch({ maxRedirects: 0 }) }),
    );
    await use(context);
    // a request still under way when the test ends is not its failure
    for (const page of context.pages()) await page.unrouteAll({ behavior: "ignoreErrors" });
    await context.unrouteAll({ behavior: "ignoreErrors" });
  },
});
