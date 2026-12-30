import { expect, test, type Page } from "./fixtures";
import { logIn } from "./log-in";

async function openClub(page: Page, path: string) {
  await logIn(page);
  await page.goto(path);
}

const panel = (page: Page) => page.getByRole("dialog");
const list = (page: Page) => page.getByRole("main").getByRole("region");

test("a story opens in a panel over the list, and closing it returns there", async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 1280, height: 420 });
  await openClub(page, "/club/stories");
  const row = list(page).getByRole("link", { name: /Pay by bank transfer/ });
  const last = list(page).getByRole("link", { name: /Sign-up form/ });
  await last.scrollIntoViewIfNeeded();
  const scrolled = await page.evaluate(() => window.scrollY);
  expect(scrolled).toBeGreaterThan(0);

  await last.click();
  await expect(panel(page).getByRole("heading", { level: 2 })).toHaveText(/Sign-up form/);
  // the list is still there, behind the panel
  await expect(page).toHaveURL(`${baseURL}/club/stories?story=1`);
  await expect(row).toBeAttached();
  const box = (await panel(page).boundingBox())!;
  expect(box.x + box.width).toBe(1280);
  expect(box.x).toBeGreaterThan(0);

  await panel(page).getByRole("button", { name: "Close" }).click();
  await expect(panel(page)).toBeHidden();
  await expect(page).toHaveURL(`${baseURL}/club/stories`);
  expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
  await expect(last).toBeFocused();
});

test("the panel opens on the board and a feature's page, and closes with Escape", async ({
  page,
  baseURL,
}) => {
  await openClub(page, "/club/stories?view=board");
  await list(page)
    .getByRole("link", { name: /Member table/ })
    .click();
  await expect(panel(page).getByRole("heading", { level: 2 })).toHaveText(/Member table/);
  await page.keyboard.press("Escape");
  await expect(panel(page)).toBeHidden();
  await expect(page).toHaveURL(`${baseURL}/club/stories?view=board`);

  await page.goto("/club");
  await page.getByRole("link", { name: /Members can pay/ }).click();
  const story = page
    .getByRole("region", { name: "Review" })
    .getByRole("link", { name: /^\d+.*Pay by bank transfer/ });
  await story.click();
  await expect(panel(page).getByRole("heading", { level: 2 })).toHaveText(/Pay by bank transfer/);
  // the browser's Back closes it too
  await page.goBack();
  await expect(panel(page)).toBeHidden();
  await expect(story).toBeVisible();
});

test("a press beside the panel closes it, and an address can open it", async ({
  page,
  baseURL,
}) => {
  await openClub(page, "/club/stories?story=2");
  await expect(panel(page).getByRole("heading", { level: 2 })).toHaveText(/Member table/);
  await page.mouse.click(20, 300);
  await expect(panel(page)).toBeHidden();
  await expect(page).toHaveURL(`${baseURL}/club/stories`);
});

test("a blocker whose work is merged is shown as after it, as for skali-work", async ({ page }) => {
  // the bug in Building waits on the manual test, which is in Testing and so merged
  await page.route("**/api/v1/repos/club/plan/issues/3/dependencies*", (route) =>
    route.fulfill({
      json: [
        {
          number: 4,
          title: "Pay with a real card",
          html_url: `${process.env.GITEA_URL}/club/plan/issues/4`,
          state: "open",
        },
      ],
    }),
  );
  await openClub(page, "/club/stories?story=3");
  const blocker = panel(page).getByRole("link", { name: /Pay with a real card/ });
  await expect(blocker).toHaveText("After 4 Pay with a real card");
  await expect(blocker).not.toHaveClass(/rounded-full/);
});

test("a shipped story's open blocker is shown as after it in the panel, not marked", async ({
  page,
}) => {
  // the member table is shipped, and the bug that its dependency names is still open
  await page.route("**/api/v1/repos/club/plan/issues/2/dependencies*", (route) =>
    route.fulfill({
      json: [
        {
          number: 3,
          title: "Payment is taken twice",
          html_url: `${process.env.GITEA_URL}/club/plan/issues/3`,
          state: "open",
        },
      ],
    }),
  );
  await openClub(page, "/club/stories?story=2");
  const blocker = panel(page).getByRole("link", { name: /Payment is taken twice/ });
  await expect(blocker).toHaveText("After 3 Payment is taken twice, in F3");
  await expect(blocker).not.toHaveClass(/rounded-full/);
});

test("the panel marks an open blocker of a story that is not shipped", async ({ page }) => {
  // the story in Review waits on the bug in Building
  await openClub(page, "/club/stories?story=5");
  const blocker = panel(page).getByRole("link", { name: /Payment is taken twice/ });
  await expect(blocker).toHaveText("Waits on 3 Payment is taken twice");
  await expect(blocker).toHaveClass(/rounded-full/);
});

test("the panel names the feature of a blocker from another feature only", async ({ page }) => {
  // the manual test waits on a story of another feature, and on one of its own
  await page.route("**/api/v1/repos/club/plan/issues/4/dependencies*", (route) =>
    route.fulfill({
      json: [
        [1, "Sign-up form"],
        [3, "Payment is taken twice"],
      ].map(([number, title]) => ({
        number,
        title,
        html_url: `${process.env.GITEA_URL}/club/plan/issues/${number}`,
        state: "open",
      })),
    }),
  );
  await openClub(page, "/club/stories?story=4");
  await expect(
    panel(page).getByRole("list", { name: "Blockers" }).getByRole("listitem"),
  ).toHaveText(["Waits on 1 Sign-up form, in F1", "Waits on 3 Payment is taken twice"]);
});

test("the panel shows the story's text, status, labels, blockers and comments", async ({
  page,
}) => {
  await openClub(page, "/club/stories?story=5");
  const story = panel(page);
  await expect(story.getByText("Review, waits on you")).toBeVisible();
  await expect(story.getByRole("list", { name: "Labels" }).getByRole("listitem")).toHaveText([
    "web",
    "Story",
  ]);
  await expect(story.getByRole("link", { name: /Payment is taken twice/ })).toHaveText(
    "Waits on 3 Payment is taken twice",
  );
  await expect(story.getByRole("heading", { name: "What to build" })).toBeVisible();
  await expect(story.getByText("Members pay by bank transfer.")).toBeVisible();
  const comments = story.getByRole("list", { name: "Comments" }).getByRole("listitem");
  await expect(comments).toHaveText([/factory.*The bank file comes every night\./]);
});

test("the panel says when a story has no text and no comments", async ({ page }) => {
  await openClub(page, "/club/stories?story=1");
  const story = panel(page);
  await expect(story.getByText("Queued", { exact: true })).toBeVisible();
  await expect(story.getByText("This story has no text.")).toBeVisible();
  await expect(story.getByText("No comments yet.")).toBeVisible();
});

const pulls = (page: Page) =>
  panel(page).getByRole("list", { name: "Pull requests" }).getByRole("listitem");

test("the panel lists the pull requests of every repo, with their state and check", async ({
  page,
}) => {
  await openClub(page, "/club/stories?story=5");
  await expect(pulls(page)).toHaveText([
    // passed on an older commit, and not checked on the newest
    /pay by bank transfer.*app 1.*Open.*Not checked/,
    /bank file.*web 1.*Merged.*Check passed/,
    /reminder.*web 2.*Draft.*Check running/,
    /by post.*web 3.*Closed.*Check failed/,
    /export the payments.*web 4.*Open.*Passed on an older main/,
  ]);
  // the state says that it is a draft, and not its title
  await expect(
    pulls(page).getByRole("link", { name: "feat: send a reminder", exact: true }),
  ).toBeVisible();
});

test("the panel says when a story has no pull request", async ({ page }) => {
  await openClub(page, "/club/stories?story=1");
  await expect(panel(page).getByText("No pull request yet.")).toBeVisible();
});

test("the story, each pull request and each comment link to Gitea", async ({ page }) => {
  const gitea = process.env.GITEA_URL;
  await openClub(page, "/club/stories?story=5");
  const story = panel(page);
  await expect(story.getByRole("link", { name: "Open in Gitea" })).toHaveAttribute(
    "href",
    `${gitea}/club/plan/issues/5`,
  );
  await expect(story.getByRole("link", { name: /pay by bank transfer/ })).toHaveAttribute(
    "href",
    `${gitea}/club/app/pulls/1`,
  );
  await expect(story.getByRole("link", { name: /read the bank file/ })).toHaveAttribute(
    "href",
    `${gitea}/club/web/pulls/1`,
  );
  const comment = story
    .getByRole("list", { name: "Comments" })
    .getByRole("link", { name: /factory/ });
  await expect(comment).toHaveAttribute(
    "href",
    new RegExp(`^${gitea}/club/plan/issues/5#issuecomment-\\d+$`),
  );
  await story.getByRole("link", { name: "Open in Gitea" }).click();
  await expect(page).toHaveURL(`${gitea}/club/plan/issues/5`);
});

test("focus is on Close every time the panel opens", async ({ page, baseURL }) => {
  await openClub(page, "/club/stories");
  const row = list(page).getByRole("link", { name: /Sign-up form/ });
  const close = panel(page).getByRole("button", { name: "Close" });
  await row.focus();
  // the second time, the story is already read when the panel opens
  for (let time = 0; time < 2; time++) {
    await page.keyboard.press("Enter");
    await expect(panel(page).getByRole("link", { name: "Open in Gitea" })).toBeVisible();
    await expect(close).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(panel(page)).toBeHidden();
    await expect(row).toBeFocused();
  }
  await expect(page).toHaveURL(`${baseURL}/club/stories`);
});

test("an address with no story number opens no panel", async ({ page }) => {
  await openClub(page, "/club/stories");
  for (const asked of ["abc", "", "0", "-1", "1.5", "0x2"]) {
    await page.goto(`/club/stories?story=${asked}`);
    // by its text: an open panel would take the list's roles away
    await expect(page.getByRole("main").getByText("Sign-up form")).toBeVisible();
    await expect(panel(page)).toBeHidden();
  }
  // the page works as ever
  await list(page)
    .getByRole("link", { name: /Sign-up form/ })
    .click();
  await expect(panel(page).getByRole("heading", { level: 2 })).toHaveText(/Sign-up form/);
});

test("the panel says when there is no story with the number in the address", async ({ page }) => {
  await openClub(page, "/club/stories?story=999");
  await expect(panel(page).getByText("There is no story 999 in club/plan.")).toBeVisible();
  await panel(page).getByRole("button", { name: "Close" }).click();
  await expect(panel(page)).toBeHidden();
});

const chip = (page: Page, name: string | RegExp) =>
  panel(page).getByRole("link", { name, exact: true });

test("the feature chip leads to the feature's page", async ({ page }) => {
  await openClub(page, "/club/stories?story=5");
  await chip(page, /^F\d+ Members can pay$/).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^F\d+ Members can pay$/);
  await expect(panel(page)).toBeHidden();
});

test("a repo or type chip leads to the list filtered on it", async ({ page, baseURL }) => {
  await openClub(page, "/club/stories");
  for (const [name, filter, group] of [
    ["web", "repo=web", "Repo"],
    ["Story", "type=story", "Type"],
  ]) {
    await page.goto("/club/stories?story=5");
    await chip(page, name).click();
    await expect(page).toHaveURL(`${baseURL}/club/stories?${filter}`);
    await expect(panel(page)).toBeHidden();
    await expect(
      page.getByRole("group", { name: group }).getByRole("button", { name }),
    ).toHaveAttribute("aria-pressed", "true");
  }
});

test("another label's chip leads to the stories with it in Gitea", async ({ page }) => {
  await openClub(page, "/club/stories?story=4");
  await chip(page, "urgent").click();
  await expect(page).toHaveURL(
    new RegExp(`^${process.env.GITEA_URL}/club/plan/issues\\?state=all&labels=\\d+$`),
  );
  await expect(page.getByRole("link", { name: "Pay with a real card" })).toBeVisible();
  // also one that is done
  await expect(page.getByRole("link", { name: "Member table" })).toBeVisible();
});
