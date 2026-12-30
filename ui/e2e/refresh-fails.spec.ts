import { execFileSync } from "node:child_process";
import type { APIRequestContext } from "@playwright/test";
import { expect, test, type Page } from "./fixtures";
import { logIn } from "./log-in";

const api = `${process.env.GITEA_URL}/api/v1`;
const person = `Basic ${Buffer.from(`person:${process.env.PERSON_PASSWORD}`).toString("base64")}`;

const stale = /Could not refresh, showing what was read at \d\d:\d\d: /;

// Gitea fails while a view is open. The page's clock is moved on by hand, so
// that the tests do not wait.

// logged in, on a page whose clock the test can move on
async function open(page: Page, path = "/") {
  await page.clock.install();
  await logIn(page);
  // the first login of a run asks Gitea's permission: going on before it has
  // ended would cut it off
  await expect(page.getByRole("button", { name: "Log out" })).toBeVisible();
  if (path !== "/") await page.goto(path);
  await page.waitForLoadState("networkidle");
}

// The check of app 1 says that it passed with main as it is, so that there is a
// pull request to approve. No status is written: the other tests find none.
async function passed(page: Page, request: APIRequestContext) {
  const response = await request.get(`${api}/repos/club/app/branches/main`, {
    headers: { Authorization: person },
  });
  const main = ((await response.json()) as { commit: { id: string } }).commit.id;
  const description = `success with main ${main}`;
  await page.route("**/api/v1/repos/club/app/statuses/*", (route) =>
    route.fulfill({
      json: [{ id: 1, context: "just lint and test", status: "success", description }],
    }),
  );
}

// the tests' own Gitea, by the name of its containers: never the factory's
function gitea(action: "stop" | "start") {
  const project = process.env.COMPOSE_PROJECT_NAME;
  if (!project?.startsWith("skali-factory-ui-")) throw new Error("This is not the tests' Gitea.");
  const compose = ["compose", "-p", project, "-f", "../gitea/compose.yaml"];
  execFileSync("docker", [...compose, action, "gitea"], {
    // the file asks for it, and neither action reads it
    env: { ...process.env, GITEA_SECRET_KEY: "any" },
    stdio: "ignore",
  });
}

// whether one thing is higher up on the page than another
async function above(page: Page, first: string, second: string) {
  const boxes = await Promise.all(
    [first, second].map((selector) => page.locator(selector).first().boundingBox()),
  );
  return boxes[0]!.y < boxes[1]!.y;
}

test.describe("while Gitea is stopped", () => {
  // also when the test fails, for the tests that come after
  test.afterEach(async ({ request }) => {
    gitea("start");
    await expect
      .poll(
        () =>
          request.get(`${process.env.GITEA_URL}/api/healthz`).then(
            (response) => response.status(),
            () => 0,
          ),
        { timeout: 60_000 },
      )
      .toBe(200);
  });

  test("Needs you keeps what it showed, with the error above, until Gitea is back", async ({
    page,
    request,
  }) => {
    await passed(page, request);
    await open(page);
    const main = page.getByRole("main");
    const approve = main.getByRole("region", { name: "Approve" });
    await expect(approve).toContainText("Pay by bank transfer");
    const shown = await approve.getByRole("listitem").count();
    const button = approve.getByRole("button", { name: "Approve and merge: app 1" });
    await expect(button).toBeEnabled();

    gitea("stop");
    await page.clock.fastForward(15_000);
    const error = main.getByRole("alert").filter({ hasText: "Try again" });
    await expect(error).toContainText(stale);
    await expect(approve.getByRole("listitem")).toHaveCount(shown);
    await expect(approve).toContainText("Pay by bank transfer");
    expect(await above(page, "main [role=alert]", "main section")).toBe(true);
    await expect(button).toBeDisabled();
    await expect(button).toHaveAccessibleDescription(stale);

    gitea("start");
    await expect(async () => {
      await page.clock.fastForward(15_000);
      await expect(main.getByRole("alert")).toHaveCount(0, { timeout: 2_000 });
    }).toPass({ timeout: 60_000 });
    await expect(approve.getByRole("listitem")).toHaveCount(shown);
    await expect(button).toBeEnabled();
  });
});

// Gitea refuses every read from now on, until the returned function is called
async function refuse(page: Page) {
  const reads = "**/api/v1/**";
  await page.route(reads, (route) =>
    route.fulfill({ status: 500, json: { message: "database is locked" } }),
  );
  return () => page.unroute(reads);
}

const views = [
  { view: "the features", path: "/club", kept: "Members can sign up" },
  { view: "the stories", path: "/club/stories", kept: "Sign-up form" },
  { view: "a feature", path: "/club/features/1", kept: "Sign-up form" },
  {
    view: "an open story",
    path: "/club/stories?story=5",
    kept: "The bank file comes every night.",
  },
];

for (const { view, path, kept } of views) {
  test(`${view} stays when a refresh fails, and the error goes with the next`, async ({ page }) => {
    await open(page, path);
    // the panel is over its page
    const shown = path.includes("?") ? page.getByRole("dialog") : page.getByRole("main");
    await expect(shown).toContainText(kept);

    const restore = await refuse(page);
    await page.clock.fastForward(15_000);
    const error = shown.getByRole("alert").filter({ hasText: "Try again" });
    await expect(error).toContainText(stale);
    await expect(error).toContainText("database is locked");
    await expect(shown).toContainText(kept);

    await restore();
    await page.clock.fastForward(15_000);
    await expect(shown.getByRole("alert")).toHaveCount(0);
    await expect(shown).toContainText(kept);
  });
}
