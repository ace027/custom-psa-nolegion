import { expect, test } from "@playwright/test";

// Requires seeded data (python -m app.seed) and DEV_LOGIN_ENABLED=true on the API.
// Regression: the palette used to crash and blank the whole app in real Chromium (scrollIntoView
// returns a Promise there, which jsdom unit tests cannot see).
test("palette opens with Ctrl K, shows a live ticket hit and closes with Escape", async ({ page }) => {
  const problems: string[] = [];
  // Network noise (the signed-out /auth/me 401, a missing favicon) is not what this test guards.
  page.on("console", (m) => m.type() === "error" && !m.text().startsWith("Failed to load resource") && problems.push(m.text()));
  page.on("pageerror", (e) => problems.push(e.message));

  await page.goto("/");
  await page.getByLabel("Email").fill("tech@example.com");
  await page.getByRole("button", { name: "Dev login" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();

  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog", { name: "Go to" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("combobox").fill("printer");
  await expect(dialog.getByRole("option", { name: /printer/i }).first()).toBeVisible();
  await expect(dialog.getByRole("option", { name: "See all results" })).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible(); // the app is still there
  expect(problems).toEqual([]);
});
