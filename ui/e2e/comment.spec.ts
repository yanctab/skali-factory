import type { APIRequestContext } from "@playwright/test";
import { expect, test, type Page } from "./fixtures";
import { logIn } from "./log-in";

// The tests comment on stories of their own in demo, and remove them again, so
// that the other tests find their data as it was.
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

type Named = { id: number; title: string };

// a story on the board, as `skali-work` files one
async function newStory(request: APIRequestContext, title: string) {
  const story = await call<{ id: number; number: number }>(
    request,
    "POST",
    "/repos/demo/plan/issues",
    { title },
  );
  made.push(story.number);
  const boards = await call<Named[]>(request, "GET", "/orgs/demo/projects");
  const board = `/orgs/demo/projects/${boards.find((it) => it.title === "Stories")!.id}/columns`;
  const columns = await call<Named[]>(request, "GET", board);
  const todo = columns.find((column) => column.title === "Todo")!;
  await call(request, "POST", `${board}/${todo.id}/issues/${story.id}`);
  return story.number;
}

async function openStory(page: Page, request: APIRequestContext, title: string) {
  const number = await newStory(request, title);
  await logIn(page);
  // the first login of a run asks Gitea's permission: going on before it has
  // ended would cut it off
  await expect(page.getByRole("button", { name: "Log out" })).toBeVisible();
  await page.goto(`/?story=${number}&project=demo`);
  const panel = page.getByRole("dialog", { name: title });
  return {
    number,
    panel,
    box: panel.getByRole("textbox", { name: "New comment" }),
    send: panel.getByRole("button", { name: "Comment", exact: true }),
  };
}

test.afterAll(async ({ request }) => {
  for (const number of made) {
    await call(request, "DELETE", `/repos/demo/plan/issues/${number}`);
  }
});

test("the panel has a box to write a comment and send it", async ({ page, request }) => {
  const { box, send } = await openStory(page, request, "Book the hall");
  await box.fill("Ask for the big one.");
  await expect(send).toBeEnabled();
});

test("a comment appears in the panel and in Gitea, under who is logged in", async ({
  page,
  request,
}) => {
  const { number, panel, box, send } = await openStory(page, request, "Hire the band");
  await box.fill("Ask them for **Friday**.");
  await send.click();

  await expect(panel.getByRole("list", { name: "Comments" })).toContainText(
    /person.*Ask them for Friday\./,
  );
  // ready for the next one
  await expect(box).toHaveValue("");
  await expect(box).toBeFocused();
  const comments = await call<{ body: string; user: { login: string } }[]>(
    request,
    "GET",
    `/repos/demo/plan/issues/${number}/comments`,
  );
  expect(comments.map(({ body, user }) => [user.login, body])).toEqual([
    ["person", "Ask them for **Friday**."],
  ]);
});

test("an empty comment cannot be sent", async ({ page, request }) => {
  const { box, send } = await openStory(page, request, "Rent the chairs");
  await expect(send).toBeDisabled();
  await box.fill("  \n ");
  await expect(send).toBeDisabled();
});

test("when Gitea refuses a comment, the panel says why and keeps the text", async ({
  page,
  request,
}) => {
  const { number, panel, box, send } = await openStory(page, request, "Print the tickets");
  // only Gitea's refusal is made up: it has none to give to the person
  await page.route(`**/repos/demo/plan/issues/${number}/comments`, (route) =>
    route.fulfill({ status: 403, json: { message: "The story is locked." } }),
  );
  await box.fill("Two hundred of them.");
  await send.click();

  await expect(panel.getByRole("alert")).toHaveText(
    "The comment was not sent: The story is locked.",
  );
  await expect(box).toHaveValue("Two hundred of them.");
  // it can be sent again
  await expect(send).toBeEnabled();
});
