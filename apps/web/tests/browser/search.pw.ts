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

test("keeps navigation usable when the search dialog fails to load", async ({
  page,
}) => {
  const chunk = /\/assets\/search-dialog-[^/]+\.js$/u;
  await page.route(chunk, async (route) => {
    await route.abort();
  });
  await page.goto("/");

  const failedRequest = page.waitForEvent("requestfailed", {
    predicate: (request) => chunk.test(request.url()),
  });

  await page.getByRole("button", { name: "Search docs" }).focus();
  await failedRequest;
  const status = page.getByRole("status");
  await expect(status).toBeHidden();

  await page.keyboard.press("ControlOrMeta+k");
  await expect(status).toBeVisible();
  await expect(status).toHaveText(/Search could not load/u);
  await page
    .getByRole("banner")
    .getByRole("link", { name: "Docs", exact: true })
    .click();
  await expect(page).toHaveURL(/\/docs$/u);
});
