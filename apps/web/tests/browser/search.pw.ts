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
  await input.fill("docker");
  await expect(
    dialog.getByRole("option", { name: /docker/iu }).first()
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();

  await trigger.click();
  await expect(input).toHaveValue("");
  await dialog.getByRole("option", { name: "Quick start" }).click();
  await expect(page).toHaveURL(/\/docs\/quick-start/u);
});
