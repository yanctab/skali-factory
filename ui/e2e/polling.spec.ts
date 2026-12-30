import type { APIRequestContext } from "@playwright/test";
import { expect, test, type Page } from "./fixtures";
import { logIn } from "./log-in";

// An agent changes things in demo while a page is open. Its clock is moved on by
// hand, so that the tests do not wait. They remove what they file, so that the
// other tests find their data as it was.
const api = `${process.env.GITEA_URL}/api/v1`;
const person = `Basic ${Buffer.from(`person:${process.env.PERSON_PASSWORD}`).toString("base64")}`;
const agent = `token ${process.env.AGENT_TOKEN}`;
const made: number[] = [];

async function call<T>(
  request: APIRequestContext,
  method: string,
  path: string,
  data?: unknown,
  authorization = agent,
) {
  const headers = { Authorization: authorization };
  const response = await request.fetch(`${api}${path}`, { method, headers, data });
  expect(response.ok(), `${method} ${path}`).toBe(true);
  const text = await response.text();
  return (text ? JSON.parse(text) : null) as T;
}

async function newStory(request: APIRequestContext, title: string) {
  const story = await call<{ id: number; number: number }>(
    request,
    "POST",
    "/repos/demo/plan/issues",
    { title },
  );
  made.push(story.number);
  return story;
}

type Named = { id: number; title: string };

// the move that puts a story in front of the developer
async function toTest(request: APIRequestContext, story: { id: number }) {
  const boards = await call<Named[]>(request, "GET", "/orgs/demo/projects");
  const board = `/orgs/demo/projects/${boards.find((it) => it.title === "Stories")!.id}/columns`;
  const columns = await call<Named[]>(request, "GET", board);
  const column = columns.find((it) => it.title === "To test")!;
  await call(request, "POST", `${board}/${column.id}/issues/${story.id}`);
}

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

const toBeTested = (page: Page) =>
  page.getByRole("main").getByRole("region", { name: "Test" }).getByRole("listitem");

test.afterEach(async ({ request }) => {
  for (const number of made.splice(0)) {
    await call(request, "DELETE", `/repos/demo/plan/issues/${number}`, undefined, person);
  }
});

test("Needs you shows what an agent did within one poll, with no reload", async ({
  page,
  request,
}) => {
  await open(page);
  const story = await newStory(request, "Mend the gate");
  await toTest(request, story);
  await page.clock.fastForward(15_000);
  await expect(toBeTested(page).filter({ hasText: "Mend the gate" })).toBeVisible();
});

test("an open story shows an agent's comment within one poll", async ({ page, request }) => {
  const { number } = await newStory(request, "Oil the hinges");
  await open(page, `/?story=${number}&project=demo`);
  const panel = page.getByRole("dialog", { name: "Oil the hinges" });
  await expect(panel).toContainText("No comments yet.");
  await call(request, "POST", `/repos/demo/plan/issues/${number}/comments`, {
    body: "The oil is in the shed.",
  });
  await page.clock.fastForward(15_000);
  await expect(panel.getByRole("list", { name: "Comments" })).toContainText("in the shed");
});

// what the browser says of a tab that is not looked at
const hide = (page: Page) =>
  page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
  });

// every read of Gitea's API from now on
function reads(page: Page) {
  const asked: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/api/")) asked.push(pathname.slice("/api/v1".length));
  });
  return asked;
}

// what Needs you is made of: the searches, and each project's board
const ofNeedsYou = /^\/(repos\/issues\/search$|orgs\/[^/]+\/projects(\/|$))/;

const waiting = async (page: Page) => Number(/^\((\d+)\)/.exec(await page.title())![1]);

test("a hidden tab reads Needs you once a minute, and nothing else", async ({ page, request }) => {
  const { number } = await newStory(request, "Paint the fence");
  // with a story open over Needs you, so that there is more that could be read
  await open(page, `/?story=${number}&project=demo`);
  await expect(page.getByRole("dialog")).toContainText("No comments yet.");
  const before = await waiting(page);
  await hide(page);
  const asked = reads(page);
  await toTest(request, await newStory(request, "Stack the wood"));

  await page.clock.fastForward(45_000);
  // a request that a timer made is known of before the page answers
  await page.evaluate(() => 0);
  expect(asked).toEqual([]);

  await page.clock.fastForward(15_000);
  await expect(page).toHaveTitle(`(${before + 1}) skali-factory`);
  expect(asked.filter((path) => !ofNeedsYou.test(path))).toEqual([]);
});

test("a pull request that arrives in a hidden tab is not looked into", async ({ page }) => {
  // no pull request is open, until the tab is hidden
  let arrived = false;
  await page.route("**/api/v1/repos/issues/search?type=pulls&state=open*", (route) =>
    arrived ? route.fallback() : route.fulfill({ json: [] }),
  );
  await open(page);
  const before = await waiting(page);
  await hide(page);
  const asked = reads(page);
  arrived = true;

  await page.clock.fastForward(60_000);
  // its two pull requests to approve are rows now, though nobody sees them
  await expect(page.getByRole("main").getByRole("region", { name: "Approve" })).toBeAttached();
  // two more to approve, and one less to test: the bank transfer counts as one
  // while its open pull requests are not seen
  await expect(page).toHaveTitle(`(${before + 1}) skali-factory`);
  await page.waitForLoadState("networkidle");
  expect(asked.filter((path) => !ofNeedsYou.test(path))).toEqual([]);
});

// a window that was behind another one never counts as hidden, so the browser
// says only that it has the focus again
test("a window that gets the focus again is read at once", async ({ page, request }) => {
  await open(page);
  const story = await newStory(request, "Sweep the yard");
  await toTest(request, story);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  // well before the next poll
  await expect(toBeTested(page).filter({ hasText: "Sweep the yard" })).toBeVisible();
});
