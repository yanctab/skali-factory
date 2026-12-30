import type { APIRequestContext } from "@playwright/test";
import { expect, test, type Page } from "./fixtures";
import { logIn } from "./log-in";

// The tests make their own stories in demo, and remove them again, so that the
// other tests find their data as it was.
const api = `${process.env.GITEA_URL}/api/v1`;
const headers = {
  Authorization: `Basic ${Buffer.from(`person:${process.env.PERSON_PASSWORD}`).toString("base64")}`,
};
const made: number[] = [];

async function call<T>(request: APIRequestContext, method: string, path: string, data?: unknown) {
  const response = await request.fetch(`${api}${path}`, { method, headers, data });
  expect(response.ok(), `${method} ${path}`).toBe(true);
  const text = await response.text();
  return (text ? JSON.parse(text) : null) as T;
}

async function board(request: APIRequestContext) {
  const projects = await call<{ id: number; title: string }[]>(
    request,
    "GET",
    "/orgs/demo/projects",
  );
  const path = `/orgs/demo/projects/${projects.find((it) => it.title === "Stories")!.id}/columns`;
  return { path, columns: await call<{ id: number; title: string }[]>(request, "GET", path) };
}

async function storyIn(
  request: APIRequestContext,
  place: string,
  title: string,
  labels: number[] = [],
) {
  const story = await call<{ id: number; number: number }>(
    request,
    "POST",
    "/repos/demo/plan/issues",
    { title, labels },
  );
  made.push(story.number);
  const { path, columns } = await board(request);
  const column = columns.find((column) => column.title === place)!;
  await call(request, "POST", `${path}/${column.id}/issues/${story.id}`);
  return story.number;
}

// a story that waits for its test
const toTest = (request: APIRequestContext, title: string) => storyIn(request, "To test", title);

// merges a pull request for the story, and leaves its card where it is
async function merge(request: APIRequestContext, number: number) {
  const branch = `story-${number}`;
  await call(request, "POST", `/repos/demo/app/contents/${branch}.txt`, {
    content: Buffer.from("made up\n").toString("base64"),
    branch: "main",
    new_branch: branch,
  });
  const pull = await call<{ number: number }>(request, "POST", "/repos/demo/app/pulls", {
    title: `feat: ${branch}`,
    head: branch,
    base: "main",
    body: `For demo/plan#${number}`,
  });
  // Gitea takes a moment before it can merge a new pull request
  await expect(async () => {
    await call(request, "POST", `/repos/demo/app/pulls/${pull.number}/merge`, { Do: "squash" });
  }).toPass();
}

// what Gitea holds about a story: its state, its column and its comments
async function inGitea(request: APIRequestContext, number: number) {
  const story = `/repos/demo/plan/issues/${number}`;
  const { state } = await call<{ state: string }>(request, "GET", story);
  const comments = await call<{ body: string }[]>(request, "GET", `${story}/comments`);
  const { path, columns } = await board(request);
  let column: string | undefined;
  for (const { id, title } of columns) {
    const issues = await call<{ number: number; repository: { full_name: string } }[]>(
      request,
      "GET",
      `${path}/${id}/issues`,
    );
    if (issues.some((it) => it.number === number && it.repository.full_name === "demo/plan")) {
      column = title;
    }
  }
  return { state, column, comments: comments.map((comment) => comment.body) };
}

test.afterAll(async ({ request }) => {
  for (const number of made) await call(request, "DELETE", `/repos/demo/plan/issues/${number}`);
});

const main = (page: Page) => page.getByRole("main");
const testRows = (page: Page) => main(page).getByRole("region", { name: "Test" });
// by its title: two projects have stories with the same number
const testRow = (page: Page, title: string) =>
  testRows(page).getByRole("listitem").filter({ hasText: title });

const offered = (page: Page) => page.getByRole("button", { name: /^(Pass|Fail with a note):/ });

test("Pass and Fail are offered on a story in To test, and nowhere else", async ({ page }) => {
  await logIn(page);
  // the one story to test, and neither a pull request to approve nor one sent back
  await expect(testRows(page).getByRole("listitem")).toHaveCount(1);
  await expect(offered(page)).toHaveCount(2);
  await expect(testRows(page).getByRole("button")).toHaveCount(2);

  // in Review, Building, Queued and Shipped
  for (const story of [5, 3, 1, 2]) {
    await page.goto(`/club/stories?story=${story}`);
    await expect(page.getByRole("dialog").getByRole("list", { name: "Labels" })).toBeVisible();
    await expect(offered(page)).toHaveCount(0);
  }
  await page.goto("/club/stories?story=4");
  await expect(offered(page)).toHaveCount(2);
  // Escape in a dialog leaves the panel under it open
  await offered(page).first().click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(1);

  // not on the lists themselves
  await page.goto("/club/stories");
  await expect(main(page).getByText("Sign-up form")).toBeVisible();
  await expect(offered(page)).toHaveCount(0);
});

test("a merged story whose card is not in To test says why it has no buttons", async ({
  page,
  request,
}) => {
  const number = await storyIn(request, "In progress", "Count the unpaid fees");
  await merge(request, number);
  await logIn(page);
  await page.goto(`/?story=${number}&project=demo`);
  const panel = page.getByRole("dialog", { name: "Count the unpaid fees" });
  await expect(panel.getByText("Testing, waits on you")).toBeVisible();
  await expect(panel.getByText("No Pass or Fail: its card is not in To test.")).toBeVisible();
  await expect(panel.getByRole("button", { name: /^(Pass|Fail with a note):/ })).toHaveCount(0);
});

test("a manual test in In progress has no Pass or Fail", async ({ page, request }) => {
  const labels = await call<{ id: number; name: string }[]>(
    request,
    "GET",
    "/repos/demo/plan/labels?limit=50",
  );
  const manual = labels.find((label) => label.name === "type/test")!.id;
  const number = await storyIn(request, "In progress", "Pay at the door", [manual]);
  await logIn(page);
  await page.goto(`/?story=${number}&project=demo`);
  const panel = page.getByRole("dialog", { name: "Pay at the door" });
  await expect(panel.getByRole("list", { name: "Labels" })).toBeVisible();
  await expect(panel.getByRole("button", { name: /^(Pass|Fail with a note):/ })).toHaveCount(0);
  // it is Building, so there is nothing to explain
  await expect(panel.getByText(/No Pass or Fail/)).toHaveCount(0);
});

test("Fail with a note, from Needs you, puts the story in Todo", async ({ page, request }) => {
  const number = await toTest(request, "Print the member cards");
  await logIn(page);
  await testRow(page, "Print the member cards")
    .getByRole("button", { name: `Fail with a note: story ${number}` })
    .click();
  const dialog = page.getByRole("dialog", { name: `Fail story ${number}` });
  const send = dialog.getByRole("button", { name: "Fail with a note" });
  // no note, no fail
  await expect(send).toBeDisabled();
  await dialog.getByLabel("What went wrong").fill("   ");
  await expect(send).toBeDisabled();
  await dialog.getByLabel("What went wrong").fill("The cards have no names.");
  await send.click();

  await expect(dialog).toBeHidden();
  await expect(main(page).getByRole("status")).toHaveText(
    `Failed: story ${number} is back in Queued.`,
  );
  await expect(main(page).getByText("Print the member cards")).toBeHidden();
  expect(await inGitea(request, number)).toEqual({
    state: "open",
    column: "Todo",
    comments: ["The cards have no names."],
  });
});

test("Pass, from the story's panel, closes it and puts it in Done", async ({ page, request }) => {
  const number = await toTest(request, "Order the diplomas");
  await logIn(page);
  await page.goto(`/?story=${number}&project=demo`);
  const panel = page.getByRole("dialog", { name: "Order the diplomas" });
  await panel.getByRole("button", { name: `Pass: story ${number}` }).click();
  const dialog = page.getByRole("dialog", { name: `Pass story ${number}` });
  await dialog.getByLabel("Note (optional)").fill("They arrived.");
  await dialog.getByRole("button", { name: "Pass", exact: true }).click();

  await expect(dialog).toBeHidden();
  await expect(panel.getByRole("status")).toHaveText(`Passed: story ${number}.`);
  // the panel shows the result, and offers nothing more
  await expect(panel.getByText("Shipped", { exact: true })).toBeVisible();
  await expect(panel.getByRole("list", { name: "Comments" })).toContainText("They arrived.");
  // in the panel: the list behind it has the buttons of other stories
  await expect(panel.getByRole("button", { name: /^(Pass|Fail with a note):/ })).toHaveCount(0);
  expect(await inGitea(request, number)).toEqual({
    state: "closed",
    column: "Done",
    comments: ["They arrived."],
  });
});

test("Pass is refused, naming the story, while one it builds on is open", async ({
  page,
  request,
}) => {
  const first = await toTest(request, "Choose a printer");
  const number = await toTest(request, "Print the diplomas");
  await call(request, "POST", `/repos/demo/plan/issues/${number}/dependencies`, {
    owner: "demo",
    repo: "plan",
    index: first,
  });
  await logIn(page);
  await testRow(page, "Print the diplomas")
    .getByRole("button", { name: `Pass: story ${number}` })
    .click();
  const dialog = page.getByRole("dialog", { name: `Pass story ${number}` });
  await expect(dialog.getByRole("alert")).toHaveText(
    `Story ${number} builds on ${first} Choose a printer, which must pass first.`,
  );
  await expect(dialog.getByRole("button", { name: "Pass", exact: true })).toBeDisabled();
  // Escape leaves it as it was
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  expect((await inGitea(request, number)).state).toBe("open");
});
