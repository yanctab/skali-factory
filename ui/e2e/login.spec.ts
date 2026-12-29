import { expect, test } from "@playwright/test";
import { logIn } from "./log-in";

const gitea = process.env.GITEA_URL!;

test("logs in through Gitea's page and back, and shows the project", async ({ page }) => {
  const callback = page.waitForRequest(
    (request) => new URL(request.url()).pathname === "/callback",
  );
  await logIn(page);
  await callback;
  await expect(
    page.getByRole("navigation", { name: "Projects" }).getByRole("link", { name: "club" }),
  ).toBeVisible();
});

test("Log out shows the login page again", async ({ page }) => {
  await logIn(page);
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
});

test("lists the projects that the person is a member of, and only those", async ({ page }) => {
  await logIn(page);
  const projects = page.getByRole("navigation", { name: "Projects" });
  await expect(projects.getByRole("listitem")).toHaveText([/club/, /demo.*made-up data/]);
  await expect(projects.getByRole("link", { name: "club" })).toHaveAttribute(
    "href",
    `${gitea}/club`,
  );
});

test("the shell is dark, and light when the system is, in Geist", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await logIn(page);
  const pane = page.getByRole("main");
  await expect(pane).toHaveCSS("background-color", "rgb(19, 20, 24)");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(pane).toHaveCSS("background-color", "rgb(255, 255, 255)");
});

test("the pane has a breadcrumb and opens Gitea", async ({ page }) => {
  await logIn(page);
  const pane = page.getByRole("main");
  await expect(pane.getByRole("navigation", { name: "Breadcrumb" })).toHaveText("skáli");
  await expect(pane.getByRole("link", { name: "Open in Gitea" })).toHaveAttribute("href", gitea);
});

test("the login and the shell have addresses of their own", async ({ page, baseURL }) => {
  await page.goto("/");
  await expect(page).toHaveURL(`${baseURL}/login`);
  await logIn(page);
  await expect(page).toHaveURL(`${baseURL}/`);
  await page.goto("/login");
  await expect(page).toHaveURL(`${baseURL}/`);
});

test("Geist is served by the interface itself", async ({ page, baseURL }) => {
  const fonts: string[] = [];
  page.on("request", (request) => {
    if (["font", "stylesheet"].includes(request.resourceType())) fonts.push(request.url());
  });
  await page.goto("/login");
  const loaded = await page.evaluate(async () =>
    (await document.fonts.load('14px "Geist Variable"')).map((face) => face.status),
  );
  expect(loaded).toContain("loaded");
  expect(fonts.filter((url) => !url.startsWith(`${baseURL}/`))).toEqual([]);
});
