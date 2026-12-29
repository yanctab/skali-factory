import { expect, test } from "@playwright/test";
import { logIn, signIn } from "./log-in";

const gitea = process.env.GITEA_URL!;

test("with no login, it goes to Gitea by itself and back to the opened page", async ({
  page,
  baseURL,
}) => {
  await page.goto("/club/stories");
  await page.waitForURL(`${gitea}/**`);
  await signIn(page);
  await expect(page).toHaveURL(`${baseURL}/club/stories`);
});

test("going back from Gitea's page does not send the browser there again", async ({ page }) => {
  await page.goto("about:blank");
  await page.goto("/");
  await page.waitForURL(`${gitea}/**`);
  await page.goBack();
  await expect(page).toHaveURL("about:blank");
});

test("after Gitea refuses, it shows why and does not try again", async ({ page, baseURL }) => {
  let logins = 0;
  await page.route(`${gitea}/login/oauth/authorize?**`, (route) => {
    logins++;
    const state = new URL(route.request().url()).searchParams.get("state")!;
    const answer = new URLSearchParams({ error: "access_denied", state });
    answer.set("error_description", "the request is denied");
    return route.fulfill({ status: 302, headers: { location: `${baseURL}/callback?${answer}` } });
  });
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText("the request is denied");
  await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
  // long enough for another round through Gitea
  await page.waitForTimeout(1000);
  expect(logins).toBe(1);
});

test("after Log out, a new tab does not log in until Log in is clicked", async ({ page }) => {
  await logIn(page);
  await page.getByRole("button", { name: "Log out" }).click();
  const tab = await page.context().newPage();
  await tab.goto("/");
  await tab.getByRole("button", { name: "Log in" }).click();
  await expect(tab.getByRole("navigation", { name: "Projects" })).toBeVisible();
});

test("after Log out, Log in brings you back to the page you were on", async ({ page, baseURL }) => {
  await logIn(page);
  await page.goto("/club");
  await page.getByRole("button", { name: "Log out" }).click();
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("navigation", { name: "Projects" })).toBeVisible();
  await expect(page).toHaveURL(`${baseURL}/club`);
});

test("a new tab logs in with no click while Gitea's login lasts", async ({ page, baseURL }) => {
  await logIn(page);
  const tab = await page.context().newPage();
  await tab.goto("/club/stories");
  await expect(tab.getByRole("navigation", { name: "Projects" })).toBeVisible();
  await expect(tab).toHaveURL(`${baseURL}/club/stories`);
});

test("after Gitea refuses, Log in brings you back to the page that was opened", async ({
  page,
  baseURL,
}) => {
  // refused once, and then let through
  await page.route(
    `${gitea}/login/oauth/authorize?**`,
    (route) => {
      const state = new URL(route.request().url()).searchParams.get("state")!;
      const answer = new URLSearchParams({ error: "access_denied", state });
      return route.fulfill({ status: 302, headers: { location: `${baseURL}/callback?${answer}` } });
    },
    { times: 1 },
  );
  await page.goto("/club/stories");
  await expect(page.getByRole("alert")).toBeVisible();
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL(`${gitea}/**`);
  await signIn(page);
  await expect(page).toHaveURL(`${baseURL}/club/stories`);
});
