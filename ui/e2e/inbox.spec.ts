import { expect, test, type Page } from "./fixtures";
import { logIn } from "./log-in";

const gitea = process.env.GITEA_URL!;

const group = (page: Page, name: string) =>
  page.getByRole("main").getByRole("region", { name }).getByRole("listitem");

test("the start page has a pull request waiting, a story to test and a failed one", async ({
  page,
}) => {
  await logIn(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Needs you");
  // not the draft, which waits on nobody yet
  await expect(group(page, "Approve")).toHaveText([
    /5.*Pay by bank transfer.*app 1.*club/,
    /5.*Pay by bank transfer.*web 4.*club/,
  ]);
  await expect(group(page, "Test")).toHaveText([/4.*Pay with a real card.*by hand.*club/]);
  await expect(group(page, "Sent back")).toHaveText([/1.*Send the newsletter.*demo/]);
});

test("closed pull requests that have not changed for 90 days are not read", async ({ page }) => {
  const pages: (string | null)[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.searchParams.get("state") === "closed") pages.push(url.searchParams.get("page"));
  });
  await logIn(page);
  await expect(group(page, "Sent back")).toHaveCount(1);
  // more than one page of them
  expect(pages).toEqual(["1", "2"]);

  // 91 days later, by the browser's clock, the same ones are all old
  pages.length = 0;
  await page.clock.setSystemTime(Date.now() + 91 * 24 * 60 * 60 * 1000);
  await page.reload();
  await expect(group(page, "Approve")).toHaveCount(2);
  await expect(group(page, "Test")).toHaveCount(1);
  await expect(group(page, "Sent back")).toHaveCount(0);
  expect(pages).toEqual(["1"]);
});

test("an item opens the story panel, and closing it returns to the list", async ({
  page,
  baseURL,
}) => {
  await logIn(page);
  const panel = page.getByRole("dialog");
  const row = group(page, "Sent back")
    .getByRole("link", { name: /Send the newsletter/ })
    .first();
  await row.click();
  await expect(panel.getByRole("heading", { level: 2 })).toHaveText("Send the newsletter");
  await expect(panel.getByRole("list", { name: "Pull requests" })).toContainText("Merged");
  await expect(page).toHaveURL(`${baseURL}/?story=1&project=demo`);
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(panel).toBeHidden();
  await expect(page).toHaveURL(`${baseURL}/`);
  await expect(row).toBeFocused();

  // an address opens it too, and closing it leaves the list
  await page.goto("/?story=4&project=club");
  await expect(panel.getByRole("heading", { level: 2 })).toHaveText("Pay with a real card");
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(page).toHaveURL(`${baseURL}/`);
});

test("each item links to Gitea", async ({ page }) => {
  await logIn(page);
  const links = (name: string) => group(page, name).getByRole("link", { name: /^Open in Gitea/ });
  await expect(links("Approve").first()).toHaveAttribute("href", `${gitea}/club/app/pulls/1`);
  await expect(links("Approve").last()).toHaveAttribute("href", `${gitea}/club/web/pulls/4`);
  await expect(links("Test")).toHaveAttribute("href", `${gitea}/club/plan/issues/4`);
  await expect(links("Sent back")).toHaveAttribute("href", `${gitea}/demo/plan/issues/1`);
});

test("the sidebar leads back to Needs you, with the count", async ({ page, baseURL }) => {
  await logIn(page);
  await page.goto("/club");
  const link = page.getByRole("link", { name: /^Needs you/ });
  await expect(link).toHaveText("Needs you4");
  await link.click();
  await expect(page).toHaveURL(`${baseURL}/`);
});

test("the tab title counts what waits, on every page", async ({ page }) => {
  await logIn(page);
  await expect(page).toHaveTitle("(4) skali-factory");
  await page.goto("/club/stories");
  await expect(page).toHaveTitle("(4) skali-factory");
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveTitle("skali-factory");
});

test("with nothing waiting, the page says so and the title has no count", async ({ page }) => {
  await page.route("**/api/v1/repos/issues/search*", (route) => route.fulfill({ json: [] }));
  await logIn(page);
  await expect(page.getByRole("main").getByText("Nothing waits on you.")).toBeVisible();
  await expect(page).toHaveTitle("skali-factory");
});
