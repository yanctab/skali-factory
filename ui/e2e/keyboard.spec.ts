import { expect, test, type Page } from "./fixtures";
import { logIn } from "./log-in";

const menu = (page: Page) => page.getByRole("dialog", { name: "Command menu" });
const field = (page: Page) => menu(page).getByRole("combobox");

// opens the command menu, types, and waits for the result that Enter will open
async function jump(page: Page, query: string, result: RegExp) {
  await page.keyboard.press("Control+k");
  await field(page).fill(query);
  await expect(menu(page).getByRole("option", { selected: true })).toHaveText(result);
  await page.keyboard.press("Enter");
  await expect(menu(page)).toBeHidden();
}

test("Ctrl K finds stories, features and projects from any screen, and Enter goes there", async ({
  page,
  baseURL,
}) => {
  await logIn(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Needs you");
  const story = page.getByRole("dialog").getByRole("heading", { level: 2 });

  await jump(page, "bank transfer", /Pay by bank transfer.*club/);
  await expect(page).toHaveURL(`${baseURL}/club/stories?story=5`);
  await expect(story).toHaveText("Pay by bank transfer");

  // over the panel of a story too; a feature by its number
  await jump(page, "F3", /F3.*Members can pay.*club/);
  await expect(page).toHaveURL(`${baseURL}/club/features/3`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Members can pay");

  await jump(page, "demo", /demo/);
  await expect(page).toHaveURL(`${baseURL}/demo`);

  // a story by its number
  await jump(page, "4", /4.*Pay with a real card.*club/);
  await expect(page).toHaveURL(`${baseURL}/club/stories?story=4`);
  await expect(story).toHaveText("Pay with a real card");
});

test("Escape closes the command menu, which the sidebar's button opens too", async ({
  page,
  baseURL,
}) => {
  await logIn(page);
  await page.goto("/club");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Features");
  await page.keyboard.press("Control+k");
  await expect(field(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu(page)).toBeHidden();
  await expect(page).toHaveURL(`${baseURL}/club`);

  const button = page.getByRole("button", { name: /Ctrl K/ });
  await button.click();
  await expect(field(page)).toBeFocused();
  await field(page).fill("zzz");
  await expect(menu(page).getByText("Nothing matches “zzz”.")).toBeVisible();
  // a press beside it closes it as well
  await page.mouse.click(5, 5);
  await expect(menu(page)).toBeHidden();
  await expect(button).toBeFocused();
});

test.describe("on a Mac", () => {
  test.use({
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36",
  });

  test("⌘K opens the command menu", async ({ page }) => {
    await logIn(page);
    await expect(page.getByRole("button", { name: /⌘K/ })).toBeVisible();
    await page.keyboard.press("Meta+k");
    await expect(field(page)).toBeFocused();
  });
});
