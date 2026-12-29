import { expect, type Page } from "@playwright/test";

const gitea = process.env.GITEA_URL!;

// Gitea's own pages: its login, and the question whether the interface may
export async function signIn(page: Page) {
  await page.locator("#user_name").fill("person");
  await page.locator("#password").fill(process.env.PERSON_PASSWORD!);
  await page.getByRole("button", { name: "Sign In" }).click();
  const authorize = page.getByRole("button", { name: "Authorize Application" });
  // there on every page of a login, also when the projects cannot be read
  const loggedIn = page.getByRole("button", { name: "Log out" });
  await expect(authorize.or(loggedIn)).toBeVisible();
  if (await authorize.isVisible()) await authorize.click();
}

export async function logIn(page: Page) {
  await page.goto("/");
  await page.waitForURL(`${gitea}/**`);
  await signIn(page);
}
