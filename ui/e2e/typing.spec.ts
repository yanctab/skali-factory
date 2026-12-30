import { expect, test, type Page } from "./fixtures";
import { logIn } from "./log-in";

const menu = (page: Page) => page.getByRole("dialog", { name: "Command menu" });

test("Ctrl K does nothing while you write a comment", async ({ page }) => {
  await logIn(page);
  await page.goto("/club/stories?story=5");
  const box = page.getByRole("textbox", { name: "New comment" });
  await box.click();
  await page.keyboard.press("Control+k");
  // had the menu opened, it would have taken these
  await page.keyboard.type("jk");
  await expect(box).toHaveValue("jk");
  await expect(menu(page)).toHaveCount(0);
});

test("j and k are letters in a text field beside a list", async ({ page }) => {
  await logIn(page);
  await expect(page.getByRole("main").getByRole("region").getByRole("listitem")).toHaveCount(4);
  // no list page has a field of its own yet
  await page.evaluate(() =>
    document
      .querySelector("main")!
      .insertAdjacentHTML("afterbegin", '<input aria-label="A field">'),
  );
  const field = page.getByRole("textbox", { name: "A field" });
  await field.click();
  await page.keyboard.type("jk");
  await expect(field).toHaveValue("jk");
  await expect(field).toBeFocused();
});
