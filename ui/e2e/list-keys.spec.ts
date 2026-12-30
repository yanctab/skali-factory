import { expect, test, type Page } from "./fixtures";
import { logIn } from "./log-in";

const main = (page: Page) => page.getByRole("main");
const panel = (page: Page) => page.getByRole("dialog").getByRole("heading", { level: 2 });

const press = async (page: Page, keys: string) => {
  for (const key of keys) await page.keyboard.press(key);
};

test("j and k move in the Inbox, and Enter opens the item", async ({ page, baseURL }) => {
  await logIn(page);
  const rows = main(page).getByRole("region").getByRole("listitem");
  await expect(rows).toHaveCount(4);
  const row = (name: RegExp) => main(page).getByRole("link", { name });

  await press(page, "j");
  await expect(row(/Pay by bank transfer.*app 1/)).toBeFocused();
  // over the groups, and no further than the last
  await press(page, "jjjjj");
  await expect(row(/Send the newsletter.*Failed a test/)).toBeFocused();
  await press(page, "k");
  await expect(row(/Pay with a real card.*Test by hand/)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(panel(page)).toHaveText("Pay with a real card");
  await expect(page).toHaveURL(`${baseURL}/?story=4&project=club`);
});

test("j and k move in the stories list, past a folded group", async ({ page, baseURL }) => {
  await logIn(page);
  await page.goto("/club/stories");
  const row = (name: RegExp) => main(page).getByRole("link", { name });
  await expect(row(/Sign-up form/)).toBeVisible();

  await press(page, "jj");
  await expect(row(/Pay with a real card/)).toBeFocused();
  // Shipped is folded, so the last row is the last one that is queued
  await press(page, "jjjjj");
  await expect(row(/Sign-up form/)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(panel(page)).toHaveText("Sign-up form");
  // the keys leave the list alone behind the panel, and go on from the row after it
  await press(page, "k");
  await page.keyboard.press("Escape");
  await expect(row(/Sign-up form/)).toBeFocused();
  await press(page, "k");
  await expect(row(/Payment is taken twice/)).toBeFocused();
  await expect(page).toHaveURL(`${baseURL}/club/stories`);
});

test("j and k move in the features list, and Enter opens the feature", async ({
  page,
  baseURL,
}) => {
  await logIn(page);
  await page.goto("/club");
  await expect(main(page).getByRole("link", { name: /Members can pay/ })).toBeVisible();

  await press(page, "jjjk");
  await expect(main(page).getByRole("link", { name: /Invoices by email/ })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${baseURL}/club/features/2`);
});
