import { expect, test, type Page } from "./fixtures";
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
    "Progress",
    "Order of work",
    "Review",
    "Testing",
    "Building",
    "The text",
    // the column about the feature
    "Needs you",
    "Agents at work",
    "Repos",
    "Planned",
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

test("every story of a feature links to its panel", async ({ page }) => {
  await openFeature(page, "Members can sign up");
  await region(page, "Shipped").getByRole("heading", { name: "Shipped" }).click();
  for (const title of ["Sign-up form", "Member table"]) {
    // the story's own row, which starts with its number
    const row = page.getByRole("main").getByRole("link", { name: new RegExp(`^\\d+.*${title}`) });
    await expect(row).toHaveAttribute("href", /\/club\/features\/\d+\?story=\d+$/);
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

test("a queued story's blocker from another feature is named with that feature", async ({
  page,
}) => {
  // the sign-up form also waits on a story of another feature, and on an issue of a repo
  await page.route("**/api/v1/repos/club/plan/issues/1/dependencies*", (route) =>
    route.fulfill({
      json: [
        { number: 2, title: "Member table", html_url: issue(2), state: "closed" },
        { number: 3, title: "Payment is taken twice", html_url: issue(3), state: "open" },
        {
          number: 1,
          title: "Bank key",
          html_url: `${process.env.GITEA_URL}/club/app/issues/1`,
          state: "open",
        },
      ],
    }),
  );
  await openFeature(page, "Members can sign up");
  await expect(region(page, "Queued").getByRole("link", { name: /^(After|Waits on) / })).toHaveText(
    ["Waits on 1 Bank key", "After 2 Member table", "Waits on 3 Payment is taken twice, in F3"],
  );
});

test("a shipped story's open blocker is shown as after it, not marked", async ({ page }) => {
  // the member table is shipped, and the bug that its dependency names is still open
  await page.route("**/api/v1/repos/club/plan/issues/2/dependencies*", (route) =>
    route.fulfill({
      json: [{ number: 3, title: "Payment is taken twice", html_url: issue(3), state: "open" }],
    }),
  );
  await openFeature(page, "Members can sign up");
  // Shipped is folded at first
  await region(page, "Shipped").getByRole("heading", { name: "Shipped" }).click();
  const blocker = region(page, "Shipped").getByRole("link", { name: /Payment is taken twice/ });
  await expect(blocker).toHaveText("After 3 Payment is taken twice, in F3");
  await expect(blocker).not.toHaveClass(/rounded-full/);
});

// each station's story also has a blocker of another feature, and one of its own
const stations = [
  ["Members can pay", "Review", 5, [1, 3], ["Waits on", "Waits on"], [", in F1", ""]],
  ["Members can pay", "Testing", 4, [1, 3], ["Waits on", "Waits on"], [", in F1", ""]],
  ["Members can pay", "Building", 3, [1, 4], ["Waits on", "After"], [", in F1", ""]],
  ["Members can sign up", "Shipped", 2, [1, 3], ["After", "After"], ["", ", in F3"]],
] as const;

const titles: Record<number, string> = {
  1: "Sign-up form",
  3: "Payment is taken twice",
  4: "Pay with a real card",
};

for (const [feature, station, story, blockers, verbs, features] of stations) {
  test(`under ${station}, only a blocker of another feature is named with its feature`, async ({
    page,
  }) => {
    await page.route(`**/api/v1/repos/club/plan/issues/${story}/dependencies*`, (route) =>
      route.fulfill({
        json: blockers.map((number) => ({
          number,
          title: titles[number],
          html_url: issue(number),
          state: "open",
        })),
      }),
    );
    await openFeature(page, feature);
    // Shipped is folded at first
    if (station === "Shipped")
      await region(page, station).getByRole("heading", { name: station }).click();
    await expect(
      region(page, station).getByRole("link", { name: /^(After|Waits on) / }),
    ).toHaveText(
      blockers.map((number, at) => `${verbs[at]} ${number} ${titles[number]}${features[at]}`),
    );
  });
}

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

const progress = (page: Page) => region(page, "Progress");
const counts = (page: Page) =>
  progress(page).getByRole("list", { name: "Stories by station" }).getByRole("listitem");

test("the progress bar shows every station's share, with the counts", async ({ page }) => {
  await openFeature(page, "Members can pay");
  await expect(counts(page)).toHaveText([
    "Queued 0",
    "Building 1",
    "Review 1",
    "Testing 1",
    "Shipped 0",
  ]);
  await expect(progress(page)).toContainText("0 of 3 shipped");
  const bar = (await progress(page).getByTestId("bar").boundingBox())!;
  // one third each for the three stations that have a story
  for (const station of ["working", "review", "to-test"]) {
    const part = (await progress(page).getByTestId(`bar-${station}`).boundingBox())!;
    expect(Math.abs(part.width - bar.width / 3)).toBeLessThanOrEqual(3);
  }
  await expect(progress(page).getByTestId("bar-open")).toHaveCount(0);
});

test("a feature without stories shows 0 of 0 on its page", async ({ page }) => {
  await openFeature(page, "Invoices by email");
  await expect(progress(page)).toContainText("0 of 0 shipped");
  await expect(counts(page)).toHaveText([
    "Queued 0",
    "Building 0",
    "Review 0",
    "Testing 0",
    "Shipped 0",
  ]);
});

const order = (page: Page) => region(page, "Order of work");
const cards = (page: Page, column: string) =>
  order(page).getByRole("list", { name: column }).getByRole("listitem");

test("order of work puts the stories in columns by what blocks what", async ({ page, baseURL }) => {
  await openFeature(page, "Members can pay");
  await expect(cards(page, "Can start now")).toHaveText([/3.*Building.*Payment is taken twice/]);
  await expect(cards(page, "After those")).toHaveText([/5.*Review.*Pay by bank transfer.*After 3/]);
  const rest = order(page).getByRole("link", { name: "1 story has no order: see Stories" });
  await rest.click();
  await expect(page).toHaveURL(new RegExp(`^${baseURL}/club/stories\\?feature=\\d+$`));
  await expect(page.getByText("3 of 5 shown")).toBeVisible();
});

test("order of work leaves shipped stories out, and says so", async ({ page }) => {
  await openFeature(page, "Members can sign up");
  await expect(cards(page, "Can start now")).toHaveText([/1.*Queued.*Sign-up form.*After 2/]);
  await expect(order(page)).toContainText("1 shipped story is left out.");
});

test("a blocker whose work is merged is shown as after it, as in the order of work", async ({
  page,
}) => {
  // the bug in Building waits on the manual test, which is in Testing and so merged
  await page.route("**/api/v1/repos/club/plan/issues/3/dependencies*", (route) =>
    route.fulfill({
      json: [{ number: 4, title: "Pay with a real card", html_url: issue(4), state: "open" }],
    }),
  );
  await openFeature(page, "Members can pay");
  const blocker = region(page, "Building").getByRole("link", { name: /Pay with a real card/ });
  await expect(blocker).toHaveText("After 4 Pay with a real card");
  await expect(blocker).not.toHaveClass(/rounded-full/);
  await expect(cards(page, "Can start now")).toContainText([/4.*Testing.*Pay with a real card/]);
});

const card = (page: Page, title: string) => order(page).getByRole("button", { name: title });

// Members can pay, where the manual test also waits on a story of another
// feature, so that one card is outside the chain of the other two
async function openOrder(page: Page) {
  await page.route("**/api/v1/repos/club/plan/issues/4/dependencies*", (route) =>
    route.fulfill({
      json: [{ number: 1, title: "Sign-up form", html_url: issue(1), state: "open" }],
    }),
  );
  await openFeature(page, "Members can pay");
}

// what each card is in the chain: the bug, the bank transfer, the manual test
async function expectChain(page: Page, chain: (string | null)[]) {
  const titles = ["Payment is taken twice", "Pay by bank transfer", "Pay with a real card"];
  for (const [index, title] of titles.entries()) {
    const value = chain[index];
    if (value === null) await expect(card(page, title)).not.toHaveAttribute("data-chain");
    else await expect(card(page, title)).toHaveAttribute("data-chain", value);
  }
}

const none = [null, null, null];

test("selecting a card lights its chain, and selecting it again clears it", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await openOrder(page);
  await expect(card(page, "Pay with a real card")).toContainText("After 1 in F1");
  await expectChain(page, none);
  await card(page, "Payment is taken twice").click();
  await expect(card(page, "Payment is taken twice")).toHaveAttribute("aria-pressed", "true");
  await expectChain(page, ["selected", "lit", "dimmed"]);
  // Needs you, #1F8F81 in the light theme, marks the chain
  const turquoise = "rgb(31, 143, 129)";
  await expect(card(page, "Pay by bank transfer")).toHaveCSS("border-top-color", turquoise);
  await expect(card(page, "Pay with a real card")).not.toHaveCSS("border-top-color", turquoise);
  await card(page, "Payment is taken twice").click();
  await expect(card(page, "Payment is taken twice")).toHaveAttribute("aria-pressed", "false");
  await expectChain(page, none);
});

test("a card is selected by keyboard, and Escape clears it", async ({ page }) => {
  await openOrder(page);
  await card(page, "Pay by bank transfer").focus();
  await page.keyboard.press("Enter");
  await expectChain(page, ["lit", "selected", "dimmed"]);
  await expect(order(page).getByRole("status")).toHaveText(
    "Story 5 is selected, with 3 in its chain.",
  );
  await page.keyboard.press("Escape");
  await expectChain(page, none);
  await page.keyboard.press("Space");
  await expectChain(page, ["lit", "selected", "dimmed"]);
  // another card moves the selection
  await card(page, "Pay with a real card").press("Enter");
  await expectChain(page, ["dimmed", "dimmed", "selected"]);
});

test("the text shows its first part, and Read the whole text the rest", async ({ page }) => {
  await openFeature(page, "Members can sign up");
  const text = region(page, "The text");
  await expect(text.getByRole("heading", { name: "What it brings" })).toBeVisible();
  await expect(text).not.toContainText("Out of scope");
  const more = text.getByRole("button", { name: "Read the whole text" });
  await expect(more).toHaveAttribute("aria-expanded", "false");
  await more.click();
  await expect(text.getByRole("heading", { name: "Out of scope" })).toBeVisible();
  await expect(text).toContainText("Paying a fee when signing up.");
  const less = text.getByRole("button", { name: "Show less" });
  await expect(less).toHaveAttribute("aria-expanded", "true");
  await less.click();
  await expect(text).not.toContainText("Out of scope");
});

const side = (page: Page) => page.getByRole("complementary", { name: "About the feature" });
const inSide = (page: Page, name: string) => side(page).getByRole("region", { name, exact: true });

test("the right-hand column shows what Gitea holds about the feature", async ({ page }) => {
  await openFeature(page, "Members can pay");
  await expect(inSide(page, "Needs you").getByRole("listitem")).toHaveText([
    /5.*Pay by bank transfer.*Review/,
    /4.*Pay with a real card.*Testing/,
  ]);
  await expect(inSide(page, "Agents at work").getByRole("listitem")).toHaveText([
    /3.*Payment is taken twice.*agent/,
  ]);
  await expect(inSide(page, "Repos").getByRole("link")).toHaveText(["app", "web"]);
  await expect(inSide(page, "Repos").getByRole("link", { name: "app" })).toHaveAttribute(
    "href",
    `${process.env.GITEA_URL}/club/app`,
  );
  await expect(inSide(page, "Planned")).toContainText(/\d{1,2} \w{3,4} \d{4}/);
  // Gitea holds nothing that says it
  await expect(side(page)).not.toContainText(/done means/i);

  await inSide(page, "Needs you")
    .getByRole("link", { name: /Pay by bank transfer/ })
    .click();
  await expect(page.getByRole("dialog").getByRole("heading", { level: 2 })).toHaveText(
    /Pay by bank transfer/,
  );
});

test("the right-hand column says when nothing waits, and leaves out no repos", async ({ page }) => {
  await openFeature(page, "Invoices by email");
  await expect(inSide(page, "Needs you")).toContainText("Nothing waits on you.");
  await expect(inSide(page, "Agents at work")).toContainText("No story is being built.");
  await expect(inSide(page, "Repos")).toHaveCount(0);
});

for (const [width, place] of [
  [1440, "on the right"],
  [375, "under the rest"],
] as const) {
  test(`the column about the feature is ${place} at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openFeature(page, "Members can sign up");
    // measured once all of the page is there: what loads later moves the rest
    await expect(page.getByText(/^Loading /)).toHaveCount(0);
    await page.waitForLoadState("networkidle");
    const column = (await side(page).boundingBox())!;
    const text = (await region(page, "The text").boundingBox())!;
    if (width === 1440) expect(column.x).toBeGreaterThanOrEqual(text.x + text.width);
    else expect(column.y).toBeGreaterThanOrEqual(text.y + text.height);
    // nothing is wider than the screen
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}

for (const colorScheme of ["dark", "light"] as const) {
  test(`the breadcrumb's links look like links, ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await openFeature(page, "Members can sign up");
    const breadcrumb = page.getByRole("navigation", { name: "Breadcrumb" });
    const here = breadcrumb.getByText(/^Feature F\d+$/);
    await expect(here).toHaveCSS("text-decoration-line", "none");
    const plain = await here.evaluate((element) => getComputedStyle(element).color);
    for (const link of await breadcrumb.getByRole("link").all()) {
      await expect(link).toHaveCSS("text-decoration-line", "underline");
      await expect(link).not.toHaveCSS("color", plain);
    }
  });
}
