import { expect, test, type Page } from "@playwright/test";
import { logIn } from "./log-in";

async function openFeature(page: Page, title: string) {
  await logIn(page);
  await page
    .getByRole("navigation", { name: "Projects" })
    .getByRole("link", { name: "club" })
    .click();
  await page.getByRole("list", { name: "Features" }).getByRole("link", { name: title }).click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
}

const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

test("a feature's page starts with its number, its title and what it brings", async ({ page }) => {
  await openFeature(page, "Members can sign up");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^F\d+ Members can sign up$/);
  const lead = page.getByText(
    "People become members by themselves, without the board typing them in.",
  );
  await expect(lead).toBeVisible();
  // before the stories, and not again in the text
  const leadBox = (await lead.boundingBox())!;
  const queued = (await region(page, "Queued").boundingBox())!;
  expect(leadBox.y).toBeLessThan(queued.y);
  await expect(region(page, "The text")).not.toContainText("People become members");
  await expect(
    region(page, "The text").getByRole("heading", { name: "What it brings" }),
  ).toBeVisible();
});

test("a feature's page shows the markdown of its file in the plan", async ({ page, baseURL }) => {
  await openFeature(page, "Members can sign up");
  await expect(page).toHaveURL(new RegExp(`^${baseURL}/club/features/\\d+$`));
  const text = region(page, "The text");
  await expect(text.getByRole("heading", { name: "What it brings" })).toBeVisible();
  await expect(text.getByRole("listitem")).toHaveText(["A sign-up form", "A table of the members"]);
  // a link of the file leads to where it points in Gitea
  await expect(text.getByRole("link", { name: "the form" })).toHaveAttribute(
    "href",
    `${process.env.GITEA_URL}/club/plan/src/branch/main/docs/form.md`,
  );
});

test("a feature without a file for its text says so", async ({ page }) => {
  await openFeature(page, "Invoices by email");
  await expect(region(page, "The text")).toContainText(/There is no features\/F\d+\.md/);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("a feature's page shows its stories by status", async ({ page }) => {
  await openFeature(page, "Members can pay");
  await expect(page.getByRole("main").getByRole("heading", { level: 2 })).toHaveText([
    "Review",
    "Testing",
    "Building",
    "The text",
  ]);
  await expect(region(page, "Review").getByRole("listitem")).toContainText([
    "Pay by bank transfer",
  ]);
  await expect(region(page, "Testing").getByRole("listitem")).toContainText([
    "Pay with a real card",
  ]);
  await expect(region(page, "Building").getByRole("listitem")).toContainText([
    "Payment is taken twice",
  ]);
});

test("every story of a feature links to its issue in Gitea", async ({ page }) => {
  await openFeature(page, "Members can sign up");
  await region(page, "Shipped").getByRole("heading", { name: "Shipped" }).click();
  for (const title of ["Sign-up form", "Member table"]) {
    // the story's own row, which starts with its number
    const row = page.getByRole("main").getByRole("link", { name: new RegExp(`^\\d+.*${title}`) });
    await expect(row).toHaveAttribute(
      "href",
      new RegExp(`^${process.env.GITEA_URL}/club/plan/issues/\\d+$`),
    );
  }
});

const issue = (number: number) => `${process.env.GITEA_URL}/club/plan/issues/${number}`;

test("a story shows the open story it is blocked by, marked as waited on", async ({ page }) => {
  await openFeature(page, "Members can pay");
  const blocker = region(page, "Review").getByRole("link", { name: /Payment is taken twice/ });
  await expect(blocker).toHaveText("Waits on 3 Payment is taken twice");
  await expect(blocker).toHaveAttribute("href", issue(3));
});

test("a blocker that is closed is shown, and not marked", async ({ page }) => {
  await openFeature(page, "Members can sign up");
  const blocker = region(page, "Queued").getByRole("link", { name: /Member table/ });
  await expect(blocker).toHaveText("After 2 Member table");
  await expect(blocker).toHaveAttribute("href", issue(2));
});

const notes = [
  ["Members can pay", "Review", "Pay by bank transfer", /Payment is taken twice/],
  ["Members can sign up", "Queued", "Sign-up form", /Member table/],
] as const;

for (const width of [1440, 375]) {
  for (const [feature, station, title, blocker] of notes) {
    test(`what blocks "${title}" lines up with its title, ${width} px wide`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await openFeature(page, feature);
      const titleBox = (await region(page, station)
        .getByText(title, { exact: true })
        .boundingBox())!;
      const noteBox = (await region(page, station)
        .getByRole("link", { name: blocker })
        .boundingBox())!;
      expect(Math.abs(noteBox.x - titleBox.x)).toBeLessThanOrEqual(1);
    });
  }
}

test("the breadcrumb leads to the project's features", async ({ page, baseURL }) => {
  await openFeature(page, "Members can sign up");
  const breadcrumb = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(breadcrumb.getByRole("link", { name: "club" })).toHaveAttribute("href", "/club");
  await expect(breadcrumb.getByRole("link", { name: "Features" })).toHaveAttribute("href", "/club");
  // the page itself is not a link
  await expect(breadcrumb.getByRole("link")).toHaveCount(2);
  await breadcrumb.getByRole("link", { name: "Features" }).click();
  await expect(page).toHaveURL(`${baseURL}/club`);
});
