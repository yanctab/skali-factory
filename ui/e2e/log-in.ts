import { expect, type Page } from "@playwright/test";

const gitea = process.env.GITEA_URL!;

// Gitea's own pages: its login, and the question whether the interface may
export async function signIn(page: Page) {
  await page.locator("#user_name").fill("person");
  await page.locator("#password").fill(process.env.PERSON_PASSWORD!);
  await page.getByRole("button", { name: "Sign In" }).click();
  const authorize = page.getByRole("button", { name: "Authorize Application" });
  const projects = page.getByRole("navigation", { name: "Projects" });
  await expect(authorize.or(projects)).toBeVisible();
  if (await authorize.isVisible()) await authorize.click();
}

export async function logIn(page: Page) {
  await page.goto("/");
  await page.waitForURL(`${gitea}/**`);
  await signIn(page);
}
