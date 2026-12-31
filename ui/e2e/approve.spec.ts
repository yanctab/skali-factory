import type { APIRequestContext } from "@playwright/test";
import { expect, test, type Page } from "./fixtures";
import { logIn } from "./log-in";

// The tests make their own stories and pull requests in demo, and remove or
// close them again, so that the other tests find their data as it was.
const api = `${process.env.GITEA_URL}/api/v1`;
const account = (name: string) => ({
  Authorization: `Basic ${Buffer.from(`${name}:${process.env.PERSON_PASSWORD}`).toString("base64")}`,
});
// not the person who logs in: Gitea lets nobody approve their own pull request
const headers = account("factory");
const stories: number[] = [];
const pulls: number[] = [];
const features: number[] = [];

async function call<T>(
  request: APIRequestContext,
  method: string,
  path: string,
  data?: unknown,
  as = headers,
) {
  const response = await request.fetch(`${api}${path}`, { method, headers: as, data });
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

async function columnOf(request: APIRequestContext, number: number) {
  const { path, columns } = await board(request);
  for (const { id, title } of columns) {
    const issues = await call<{ number: number; repository: { full_name: string } }[]>(
      request,
      "GET",
      `${path}/${id}/issues`,
    );
    if (issues.some((it) => it.number === number && it.repository.full_name === "demo/plan")) {
      return title;
    }
  }
}

// a story in Review: in progress, with a pull request whose check says `state`
async function inReview(
  request: APIRequestContext,
  title: string,
  state: "success" | "failure",
  milestone?: number,
  // who opens the pull request
  author = "factory",
) {
  const story = await call<{ id: number; number: number }>(
    request,
    "POST",
    "/repos/demo/plan/issues",
    { title, milestone },
  );
  stories.push(story.number);
  const { path, columns } = await board(request);
  const column = columns.find((column) => column.title === "In progress")!;
  await call(request, "POST", `${path}/${column.id}/issues/${story.id}`);
  const branch = `approve-${story.number}`;
  await call(request, "POST", `/repos/demo/app/contents/${branch}.txt`, {
    content: Buffer.from("made up\n").toString("base64"),
    branch: "main",
    new_branch: branch,
  });
  const pull = await call<{ number: number; head: { sha: string } }>(
    request,
    "POST",
    "/repos/demo/app/pulls",
    {
      title: `feat: ${title.toLowerCase()}`,
      head: branch,
      base: "main",
      body: `Made up.\n\nFor demo/plan#${story.number}`,
    },
    account(author),
  );
  pulls.push(pull.number);
  const main = await call<{ commit: { id: string } }>(
    request,
    "GET",
    "/repos/demo/app/branches/main",
  );
  // as `skali-work pr check` writes it
  await call(request, "POST", `/repos/demo/app/statuses/${pull.head.sha}`, {
    state,
    context: "just lint and test",
    description: `${state} with main ${main.commit.id}`,
  });
  // Gitea takes a moment to find out whether it can be merged
  await expect(async () => {
    const read = await call<{ mergeable: boolean }>(
      request,
      "GET",
      `/repos/demo/app/pulls/${pull.number}`,
    );
    expect(read.mergeable).toBe(true);
  }).toPass();
  return { story: story.number, pull: pull.number, branch };
}

test.afterAll(async ({ request }) => {
  for (const number of pulls) {
    const path = `/repos/demo/app/pulls/${number}`;
    // a merged one is closed already, and Gitea refuses to close it again
    const { state } = await call<{ state: string }>(request, "GET", path);
    if (state === "open") await call(request, "PATCH", path, { state: "closed" });
  }
  for (const number of stories) await call(request, "DELETE", `/repos/demo/plan/issues/${number}`);
  for (const id of features) await call(request, "DELETE", `/repos/demo/plan/milestones/${id}`);
});

const main = (page: Page) => page.getByRole("main");
const group = (page: Page, name: string) => main(page).getByRole("region", { name });
const row = (page: Page, name: string, title: string) =>
  group(page, name).getByRole("listitem").filter({ hasText: title });
const approveButtons = /^Approve and merge: /;

test("on Needs you, a pull request that cannot be approved says why", async ({ page }) => {
  await logIn(page);
  const rows = group(page, "Approve").getByRole("listitem");
  await expect(rows).toHaveCount(2);
  // a commit was pushed after the check of app 1, and main has moved on since web 4's
  for (const [index, reason] of [
    [0, "The check is on an older commit"],
    [1, "The check passed on an older main"],
  ] as const) {
    const button = rows.nth(index).getByRole("button", { name: approveButtons });
    await expect(button).toBeDisabled();
    await expect(button).toHaveAccessibleDescription(reason);
    await expect(rows.nth(index).getByText(reason)).toBeVisible();
  }
});

test("the story panel offers it on the open and draft pull requests only", async ({ page }) => {
  await logIn(page);
  await page.goto("/club/stories?story=5");
  const list = page.getByRole("dialog").getByRole("list", { name: "Pull requests" });
  await expect(list.getByRole("button", { name: approveButtons })).toHaveCount(3);
  await expect(
    list.getByRole("button", { name: "Approve and merge: web 2" }),
  ).toHaveAccessibleDescription("It is a draft");
});

test("Request changes is offered next to Approve, on open pull requests", async ({ page }) => {
  await logIn(page);
  const rows = group(page, "Approve").getByRole("listitem");
  await expect(rows.getByRole("button", { name: /^Request changes: / })).toHaveCount(2);
  await page.goto("/club/stories?story=5");
  const list = page.getByRole("dialog").getByRole("list", { name: "Pull requests" });
  // not on the draft, which the agent has already
  await expect(list.getByRole("button", { name: /^Request changes: / })).toHaveCount(2);
  await expect(list.getByRole("button", { name: "Request changes: web 2" })).toHaveCount(0);
});

test("Request changes cannot be sent without a comment", async ({ page }) => {
  await logIn(page);
  await group(page, "Approve").getByRole("button", { name: "Request changes: app 1" }).click();
  const dialog = page.getByRole("dialog", { name: "Request changes on app 1" });
  const send = dialog.getByRole("button", { name: "Send and set back to draft" });
  const comment = dialog.getByLabel("What should the agent change?");
  await expect(comment).toBeFocused();
  await expect(send).toBeDisabled();
  await comment.fill("  \n ");
  await expect(send).toBeDisabled();
  await comment.fill("Show the year too.");
  await expect(send).toBeEnabled();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();
});

test("Request changes reviews it and makes it a draft again", async ({ page, request }) => {
  const made = await inReview(request, "Date the diplomas", "success");
  await logIn(page);
  const waiting = row(page, "Approve", "Date the diplomas");
  await waiting.getByRole("button", { name: `Request changes: app ${made.pull}` }).click();
  const dialog = page.getByRole("dialog", { name: `Request changes on app ${made.pull}` });
  await dialog.getByLabel("What should the agent change?").fill("Show the year too.");
  await dialog.getByRole("button", { name: "Send and set back to draft" }).click();

  await expect(dialog).toBeHidden();
  await expect(main(page).getByRole("status")).toHaveText(
    `Changes requested: app ${made.pull} is back to draft.`,
  );
  await expect(waiting).toHaveCount(0);
  await page.goto(`/?story=${made.story}&project=demo`);
  const pulls = page.getByRole("dialog").getByRole("list", { name: "Pull requests" });
  await expect(pulls.getByText("Draft", { exact: true })).toBeVisible();
  await expect(pulls.getByRole("button", { name: /^Request changes: / })).toHaveCount(0);

  const path = `/repos/demo/app/pulls/${made.pull}`;
  const read = await call<{ title: string; draft: boolean }>(request, "GET", path);
  expect(read).toMatchObject({ title: "WIP: feat: date the diplomas", draft: true });
  const reviews = await call<{ state: string; body: string }[]>(request, "GET", `${path}/reviews`);
  expect(reviews).toMatchObject([{ state: "REQUEST_CHANGES", body: "Show the year too." }]);
});

test("a story whose only pull request is a draft is Building", async ({ page, request }) => {
  const feature = await call<{ id: number }>(request, "POST", "/repos/demo/plan/milestones", {
    title: "Diplomas by post",
  });
  features.push(feature.id);
  const title = "Post the diplomas";
  const made = await inReview(request, title, "success", feature.id);
  await call(request, "PATCH", `/repos/demo/app/pulls/${made.pull}`, {
    title: "WIP: feat: post the diplomas",
  });
  await logIn(page);

  await page.goto(`/demo/stories?story=${made.story}`);
  const panel = page.getByRole("dialog", { name: title });
  await expect(panel.getByText("Building", { exact: true })).toBeVisible();
  await expect(panel.getByText(/Review/)).toHaveCount(0);

  await page.goto("/demo/stories");
  await expect(row(page, "Building", title)).toHaveCount(1);
  await expect(row(page, "Review", title)).toHaveCount(0);

  await page.goto(`/demo/features/${feature.id}`);
  await expect(row(page, "Building", title)).toHaveCount(1);
  await expect(row(page, "Review", title)).toHaveCount(0);
});

test("Approve merges it, removes the branch and hands the story to testing", async ({
  page,
  request,
}) => {
  const made = await inReview(request, "Name the diplomas", "success");
  await logIn(page);
  const waiting = row(page, "Approve", "Name the diplomas");
  await waiting.getByRole("button", { name: `Approve and merge: app ${made.pull}` }).click();
  const dialog = page.getByRole("dialog", { name: `Approve and merge app ${made.pull}` });
  // the title is fixed, the message is the developer's to change
  await expect(dialog.getByText(`feat: name the diplomas (#${made.pull})`)).toBeVisible();
  const message = dialog.getByLabel("Commit message");
  await expect(message).toHaveValue(`Made up.\n\nFor demo/plan#${made.story}`);
  await message.fill("So that each member finds their own.");
  await dialog.getByRole("button", { name: "Approve and merge" }).click();

  await expect(dialog).toBeHidden();
  await expect(main(page).getByRole("status")).toHaveText(
    `Merged into main: app ${made.pull}. Story ${made.story}'s card is in To test.`,
  );
  await expect(waiting).toHaveCount(0);
  await expect(row(page, "Test", "Name the diplomas")).toHaveCount(1);

  const path = `/repos/demo/app/pulls/${made.pull}`;
  const merged = await call<{ merged: boolean; merge_commit_sha: string }>(request, "GET", path);
  expect(merged.merged).toBe(true);
  const commit = await call<{ commit: { message: string } }>(
    request,
    "GET",
    `/repos/demo/app/git/commits/${merged.merge_commit_sha}`,
  );
  // Gitea adds a line for the author, who is not the one that merges
  expect(commit.commit.message.replace(/^Co-authored-by: .*$/gm, "").trim()).toBe(
    `feat: name the diplomas (#${made.pull})\n\nSo that each member finds their own.`,
  );
  const reviews = await call<{ state: string }[]>(request, "GET", `${path}/reviews`);
  expect(reviews.map((review) => review.state)).toContain("APPROVED");
  const branches = await call<{ name: string }[]>(request, "GET", "/repos/demo/app/branches");
  expect(branches.map((branch) => branch.name)).not.toContain(made.branch);
  const story = await call<{ state: string }>(
    request,
    "GET",
    `/repos/demo/plan/issues/${made.story}`,
  );
  expect(story.state).toBe("open");
  expect(await columnOf(request, made.story)).toBe("To test");
});

test("with a failed check, Approve is off and says so", async ({ page, request }) => {
  const made = await inReview(request, "Fold the diplomas", "failure");
  await logIn(page);
  const name = `Approve and merge: app ${made.pull}`;
  const button = row(page, "Approve", "Fold the diplomas").getByRole("button", { name });
  await expect(button).toBeDisabled();
  await expect(button).toHaveAccessibleDescription("The check failed");
  await page.goto(`/?story=${made.story}&project=demo`);
  const panel = page.getByRole("dialog", { name: "Fold the diplomas" });
  await expect(panel.getByRole("button", { name })).toBeDisabled();
  await expect(panel.getByRole("button", { name })).toHaveAccessibleDescription("The check failed");
});

test("on your own pull request, Approve is off and says so", async ({ page, request }) => {
  const title = "Sign the diplomas";
  const made = await inReview(request, title, "success", undefined, "person");
  await logIn(page);
  const waiting = row(page, "Approve", title);
  const button = waiting.getByRole("button", { name: `Approve and merge: app ${made.pull}` });
  await expect(button).toBeDisabled();
  await expect(button).toHaveAccessibleDescription("It is your own pull request");
  await expect(
    waiting.getByRole("button", { name: `Request changes: app ${made.pull}` }),
  ).toBeEnabled();
});

test("after a merge, only a pull request that conflicts says so", async ({ page, request }) => {
  const made = await inReview(request, "Stamp the diplomas", "success");
  const other = await inReview(request, "Stack the diplomas", "success");
  await call(request, "POST", `/repos/demo/app/pulls/${other.pull}/merge`, { Do: "squash" });
  await logIn(page);
  const name = `Approve and merge: app ${made.pull}`;
  const button = row(page, "Approve", "Stamp the diplomas").getByRole("button", { name });
  await expect(button).toHaveAccessibleDescription("The check passed on an older main");

  // main gets the file that the pull request adds too
  await call(request, "POST", `/repos/demo/app/contents/${made.branch}.txt`, {
    content: Buffer.from("made up too\n").toString("base64"),
    branch: "main",
  });
  await page.reload();
  // it asks Gitea for some seconds before it says so
  await expect(button).toHaveAccessibleDescription("It conflicts with main", { timeout: 20_000 });
});

test("a step that fails is named, with the ones that were done", async ({ page, request }) => {
  const made = await inReview(request, "Frame the diplomas", "success");
  // Gitea refuses to move the card
  await page.route("**/api/v1/orgs/demo/projects/*/columns/*/issues/*", (route) =>
    route.fulfill({ status: 500, json: { message: "the board is locked" } }),
  );
  await logIn(page);
  await page.goto(`/?story=${made.story}&project=demo`);
  const panel = page.getByRole("dialog", { name: "Frame the diplomas" });
  await panel.getByRole("button", { name: `Approve and merge: app ${made.pull}` }).click();
  const dialog = page.getByRole("dialog", { name: `Approve and merge app ${made.pull}` });
  // Ctrl Enter is the dialog's button
  await dialog.getByLabel("Commit message").press("Control+Enter");

  await expect(dialog.getByRole("listitem")).toHaveText([
    "Done: Approve the pull request",
    "Done: Squash-merge into main and remove the branch",
    `Failed: Move story ${made.story} to To test. the board is locked`,
  ]);
  await expect(dialog.getByRole("button", { name: "Approve and merge" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
  // the panel behind it shows what was done
  await expect(panel.getByRole("list", { name: "Pull requests" })).toContainText("Merged");
});

test("a failure to set it back to draft is shown with what was done", async ({ page, request }) => {
  const made = await inReview(request, "Seal the diplomas", "success");
  // Gitea refuses to change the title
  await page.route("**/api/v1/repos/demo/app/pulls/*", (route) =>
    route.request().method() === "PATCH"
      ? route.fulfill({ status: 500, json: { message: "the title is locked" } })
      : route.fallback(),
  );
  await logIn(page);
  await page.goto(`/?story=${made.story}&project=demo`);
  const panel = page.getByRole("dialog", { name: "Seal the diplomas" });
  await panel.getByRole("button", { name: `Request changes: app ${made.pull}` }).click();
  const dialog = page.getByRole("dialog", { name: `Request changes on app ${made.pull}` });
  await dialog.getByLabel("What should the agent change?").fill("Use the blue seal.");
  await dialog.getByRole("button", { name: "Send and set back to draft" }).click();

  await expect(dialog.getByRole("listitem")).toHaveText([
    "Done: Send the review that requests changes",
    "Failed: Set the pull request back to draft. the title is locked",
  ]);
  await expect(dialog.getByRole("button", { name: "Send and set back to draft" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
});
