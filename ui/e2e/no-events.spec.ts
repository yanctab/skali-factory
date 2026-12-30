import { expect, test, type Page } from "./fixtures";
import { logIn } from "./log-in";

// A story filed by hand in Gitea has no card, no label and no comment, so Gitea
// answers `null` for its timeline. The test files one in demo, and removes it
// again, so that the other tests find their data as it was.
const api = `${process.env.GITEA_URL}/api/v1`;
const headers = {
  Authorization: `Basic ${Buffer.from(`person:${process.env.PERSON_PASSWORD}`).toString("base64")}`,
};
const title = "Water the plants";
let number: number;

test.beforeAll(async ({ request }) => {
  const filed = await request.post(`${api}/repos/demo/plan/issues`, { headers, data: { title } });
  expect(filed.ok()).toBe(true);
  number = ((await filed.json()) as { number: number }).number;
  const timeline = await request.get(`${api}/repos/demo/plan/issues/${number}/timeline`, {
    headers,
  });
  expect(await timeline.json(), "a story with no events").toBeNull();
});

test.afterAll(async ({ request }) => {
  await request.delete(`${api}/repos/demo/plan/issues/${number}`, { headers });
});

async function open(page: Page, path: string) {
  await logIn(page);
  // the first login of a run asks Gitea's permission: going on before it has
  // ended would cut it off
  await expect(page.getByRole("button", { name: "Log out" })).toBeVisible();
  await page.goto(path);
}

test("the panel of a story with no events shows the story", async ({ page }) => {
  await open(page, `/?story=${number}&project=demo`);
  const panel = page.getByRole("dialog", { name: title });

  await expect(panel).toContainText("No pull request yet.");
  await expect(panel).toContainText("No comments yet.");
});

test("the list of a project with a story with no events shows all its stories", async ({
  page,
}) => {
  await open(page, "/demo/stories");

  await expect(page.getByRole("main").getByRole("region").getByRole("listitem")).toContainText([
    "Send the newsletter",
    title,
  ]);
});
