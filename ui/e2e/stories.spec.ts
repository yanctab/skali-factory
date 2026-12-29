import { expect, test, type Page } from "@playwright/test";
import { logIn } from "./log-in";

async function openStories(page: Page) {
  await logIn(page);
  await page
    .getByRole("navigation", { name: "Projects" })
    .getByRole("link", { name: "club" })
    .click();
  await page
    .getByRole("navigation", { name: "Projects" })
    .getByRole("link", { name: "Stories" })
    .click();
}

const group = (page: Page, name: string) => page.getByRole("region", { name });
const rows = (page: Page, name: string) => group(page, name).getByRole("listitem");

test("the list groups a project's stories by status", async ({ page, baseURL }) => {
  await openStories(page);
  await expect(page).toHaveURL(`${baseURL}/club/stories`);
  await expect(page.getByRole("main").getByRole("region").getByRole("heading")).toHaveText([
    "Review",
    "Testing",
    "Building",
    "Queued",
    "Shipped",
  ]);
  await expect(rows(page, "Review")).toContainText(["Pay by bank transfer"]);
  await expect(rows(page, "Testing")).toContainText(["Pay with a real card"]);
  await expect(rows(page, "Building")).toContainText(["Payment is taken twice"]);
  await expect(rows(page, "Queued")).toContainText(["Sign-up form"]);
  // folded at first
  await expect(rows(page, "Shipped")).toBeHidden();
  await group(page, "Shipped").getByRole("heading", { name: "Shipped" }).click();
  await expect(rows(page, "Shipped")).toContainText(["Member table"]);
});

const views = (page: Page) => page.getByRole("navigation", { name: "Views" });

test("the board shows the same stories in the five stations, and none can be moved", async ({
  page,
  baseURL,
}) => {
  await openStories(page);
  await views(page).getByRole("link", { name: "Board" }).click();
  await expect(page).toHaveURL(`${baseURL}/club/stories?view=board`);
  // the stations of the list, in the order of the line
  await expect(page.getByRole("main").getByRole("region").getByRole("heading")).toHaveText([
    "Queued",
    "Building",
    "Review",
    "Testing",
    "Shipped",
  ]);
  await expect(rows(page, "Queued")).toHaveText([/Sign-up form/]);
  await expect(rows(page, "Building")).toHaveText([/Payment is taken twice/]);
  await expect(rows(page, "Review")).toHaveText([/Pay by bank transfer/]);
  await expect(rows(page, "Testing")).toHaveText([/Pay with a real card/]);
  await expect(rows(page, "Shipped")).toHaveText([/Member table/]);
  await expect(page.locator("[draggable=true]")).toHaveCount(0);
  // a drag leaves the card where it was
  await rows(page, "Queued").first().dragTo(group(page, "Shipped"));
  await page.reload();
  await expect(rows(page, "Queued")).toHaveText([/Sign-up form/]);
});

test("a card in Review has a turquoise border", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await openStories(page);
  await views(page).getByRole("link", { name: "Board" }).click();
  // Needs you, #1F8F81 in the light theme
  await expect(rows(page, "Review").getByRole("link")).toHaveCSS(
    "border-top-color",
    "rgb(31, 143, 129)",
  );
  await expect(rows(page, "Building").getByRole("link")).not.toHaveCSS(
    "border-top-color",
    "rgb(31, 143, 129)",
  );
});

const filter = (page: Page, filters: string, name: string | RegExp) =>
  page.getByRole("group", { name: filters }).getByRole("button", { name });

test("filters by feature, repo and type narrow the list and the board, together too", async ({
  page,
}) => {
  await openStories(page);
  const stories = page.getByRole("main").getByRole("region").getByRole("listitem");
  await expect(page.getByText("5 of 5 shown")).toBeVisible();

  await filter(page, "Feature", /Members can pay/).click();
  await expect(filter(page, "Feature", /Members can pay/)).toHaveAttribute("aria-pressed", "true");
  await expect(stories).toContainText([
    "Pay by bank transfer",
    "Pay with a real card",
    "Payment is taken twice",
  ]);
  await expect(page.getByText("3 of 5 shown")).toBeVisible();

  await filter(page, "Repo", "app").click();
  await expect(stories).toContainText(["Payment is taken twice"]);
  await expect(stories).toHaveCount(1);

  // the board is narrowed by the same filters
  await views(page).getByRole("link", { name: "Board" }).click();
  await expect(stories).toContainText(["Payment is taken twice"]);
  await expect(stories).toHaveCount(1);

  await filter(page, "Type", "Test by hand").click();
  await expect(page.getByText("No story matches these filters.")).toBeVisible();

  // a filter that is on is switched off by choosing it again
  await filter(page, "Repo", "app").click();
  await expect(stories).toContainText(["Pay with a real card"]);
  await views(page).getByRole("link", { name: "List" }).click();
  await expect(stories).toContainText(["Pay with a real card"]);
  await expect(stories).toHaveCount(1);
});

test("every story links to its issue in Gitea, in the list and on the board", async ({ page }) => {
  const issue = new RegExp(`^${process.env.GITEA_URL}/club/plan/issues/\\d+$`);
  await openStories(page);
  await group(page, "Shipped").getByRole("heading", { name: "Shipped" }).click();
  const stories = page.getByRole("main").getByRole("region").getByRole("listitem");
  for (const view of ["List", "Board"]) {
    await views(page).getByRole("link", { name: view }).click();
    await expect(stories).toHaveCount(5);
    for (const story of await stories.all()) {
      await expect(story.getByRole("link")).toHaveAttribute("href", issue);
    }
  }
  await stories.getByRole("link", { name: /Sign-up form/ }).click();
  await expect(page).toHaveURL(issue);
  await expect(page.getByRole("heading", { name: /Sign-up form/ })).toBeVisible();
});
