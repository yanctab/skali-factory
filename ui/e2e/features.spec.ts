import { expect, test, type Page } from "./fixtures";
import { logIn } from "./log-in";

async function openClub(page: Page) {
  await logIn(page);
  await page
    .getByRole("navigation", { name: "Projects" })
    .getByRole("link", { name: "club" })
    .click();
}

const features = (page: Page) => page.getByRole("list", { name: "Features" }).getByRole("listitem");

test("a project lists its features with progress, repos and last update", async ({
  page,
  baseURL,
}) => {
  await openClub(page);
  await expect(page).toHaveURL(`${baseURL}/club`);
  const feature = features(page).filter({ hasText: "Members can sign up" });
  await expect(feature).toContainText("1 of 2 shipped");
  await expect(feature.getByRole("listitem")).toHaveText(["app", "web"]);
  await expect(feature).toContainText(/Updated \d{1,2} \w{3,4} \d{4}/);
  await expect(features(page).filter({ hasText: "Invoices by email" })).toHaveCount(1);
});

test("a feature without stories shows 0 of 0", async ({ page }) => {
  await openClub(page);
  const feature = features(page).filter({ hasText: "Invoices by email" });
  await expect(feature).toContainText("0 of 0 shipped");
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("a feature links to its milestone in Gitea", async ({ page }) => {
  await openClub(page);
  const feature = features(page).filter({ hasText: "Members can sign up" });
  const link = feature.getByRole("link", { name: "Open in Gitea" });
  await expect(link).toHaveAttribute("href", /\/club\/plan\/milestone\/\d+$/);
  await link.click();
  await expect(page).toHaveURL(new RegExp(`^${process.env.GITEA_URL}/club/plan/milestone/\\d+$`));
  await expect(page.getByText("Sign-up form")).toBeVisible();
});

for (const width of [1440, 375]) {
  test(`titles line up whatever the width of their number, ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    // the project has only a few features: one more, F10, with two digits
    await page.route("**/api/v1/repos/club/plan/milestones?*", async (route) => {
      const response = await route.fetch();
      const milestones = await response.json();
      const tenth = { ...milestones[0], id: 10, title: "Members can leave" };
      await route.fulfill({ response, json: [...milestones, tenth] });
    });
    await openClub(page);
    const lefts = [];
    for (const title of ["Members can sign up", "Invoices by email", "Members can leave"]) {
      lefts.push((await features(page).getByText(title, { exact: true }).boundingBox())!.x);
    }
    expect(Math.max(...lefts) - Math.min(...lefts)).toBeLessThanOrEqual(1);
  });
}
