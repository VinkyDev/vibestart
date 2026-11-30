import { expect, test } from "@playwright/test";

test("searches the docs from the header, by shortcut and by click", async ({
  page,
}) => {
  await page.goto("/");
  const trigger = page.getByRole("button", { name: "Search docs" });
  const dialog = page.getByRole("dialog", { name: "Search docs" });
  const input = dialog.getByRole("combobox", { name: "Search docs" });

  await trigger.focus();
  await page.keyboard.press("ControlOrMeta+k");
  await input.fill("quick start");
  await expect(dialog.getByRole("option").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();

  await trigger.click();
  await expect(input).toHaveValue("");
  await input.fill("quick start");
  await dialog.getByRole("option").first().click();
  await expect(page).toHaveURL(/\/docs\/quick-start/u);
});
