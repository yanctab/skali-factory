import { expect, test } from "@playwright/test";
import { logIn } from "./log-in";

// the person is also in notes, an organisation with no plan repo
test("no page logs a console error for an organisation with no plan", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`${message.text()} ${message.location().url}`);
  });
  await logIn(page);
  const projects = page.getByRole("navigation", { name: "Projects" });
  const club = projects.getByRole("link", { name: "club" });
  // a page that is loaded anew looks for the projects again
  for (const path of ["/", "/club", "/club/stories", "/demo"]) {
    await page.goto(path);
    await expect(club).toBeVisible();
    await page.waitForLoadState("networkidle");
  }
  await page.goto("/club");
  await page.getByRole("link", { name: /Members can sign up/ }).click();
  await expect(page.getByRole("heading", { name: "Members can sign up" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  // a feature with no file for its text
  await page.goto("/club");
  await page.getByRole("link", { name: /Invoices by email/ }).click();
  await expect(page.getByRole("heading", { name: /Invoices by email/ })).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(errors).toEqual([]);
});
