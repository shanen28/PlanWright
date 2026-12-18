import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

test("create a project, draw, and see it persist after a reload", async ({ page }) => {
  await page.getByPlaceholder("New project name").fill("E2E house");
  await page.getByRole("button", { name: "New project" }).click();
  await expect(page.getByLabel("Project name")).toHaveValue("E2E house");

  // Draw with the real tools: pick Wall, then click two points on the canvas.
  await page.keyboard.press("w");
  const canvas = page.locator("canvas");
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.6);
  await page.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.6);
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.6);
  await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.6);
  await expect(page.getByRole("button", { name: "GLB" })).toBeEnabled();

  await expect(page.getByRole("status")).toHaveText("Saved", { timeout: 5000 });
  await page.reload();
  await page.getByRole("button", { name: "Open" }).click();
  await expect(page.getByRole("button", { name: "GLB" })).toBeEnabled();
});

test("undo and redo with the keyboard", async ({ page }) => {
  await page.getByRole("button", { name: "New project" }).click();
  await page.keyboard.press("w");
  const box = (await page.locator("canvas").boundingBox())!;
  for (const fx of [0.4, 0.6]) {
    await page.mouse.move(box.x + box.width * fx, box.y + box.height * 0.6);
    await page.mouse.click(box.x + box.width * fx, box.y + box.height * 0.6);
  }
  await expect(page.getByRole("button", { name: "GLB" })).toBeEnabled();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+z");
  await expect(page.getByRole("button", { name: "GLB" })).toBeDisabled();
  await page.keyboard.press("Control+y");
  await expect(page.getByRole("button", { name: "GLB" })).toBeEnabled();
});

test("the assistant panel reports a missing backend instead of failing silently", async ({ page }) => {
  await page.getByRole("button", { name: "New project" }).click();
  await page.getByRole("button", { name: "Assistant" }).click();
  await page.getByPlaceholder("Ask the assistant…").fill("draw a room");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText(/Request failed|Error/)).toBeVisible({ timeout: 10_000 });
});
