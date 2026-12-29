import { expect, test } from "@playwright/test";
import { logIn } from "./log-in";

test("shows what Gitea says when it cannot list the projects", async ({ page }) => {
  await page.route("**/api/v1/user/orgs?*", (route) =>
    route.fulfill({ status: 500, json: { message: "database is locked" } }),
  );
  await logIn(page);
  await expect(page.getByRole("alert")).toContainText("database is locked");
});

test("shows what Gitea says when it cannot look for a plan", async ({ page }) => {
  await page.route("**/api/v1/orgs/notes/repos?*", (route) =>
    route.fulfill({ status: 500, json: { message: "database is locked" } }),
  );
  await logIn(page);
  await expect(page.getByRole("alert")).toContainText("database is locked");
});

test("shows why a login failed, and offers to log in again", async ({ page }) => {
  await page.goto("/callback?code=wrong&state=wrong");
  await expect(page.getByRole("alert")).toContainText("This login did not start here.");
  await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
});
