import { expect, test, type Page } from "@playwright/test"

function currentState(page: Page) {
  return page.locator("section").filter({ has: page.getByRole("heading", { name: "Current state" }) })
}

test("live backend exposes both running plugins through the generic catalog", async ({ page }) => {
  test.skip(process.env.RELIAFORGE_E2E_LIVE !== "1", "Set RELIAFORGE_E2E_LIVE=1 for the cross-repository smoke.")
  await page.goto("/plugins")
  await expect(page.getByTestId("plugin-card")).toHaveCount(2)
  const runbookCard = page.getByTestId("plugin-card").filter({ hasText: "Runbook Preview" })
  await runbookCard.getByRole("link", { name: "Inspect Runbook Preview" }).click()
  await expect(currentState(page).getByText("healthy", { exact: true })).toBeVisible()
  await expect(page.getByText("runbook.preview", { exact: true })).toBeVisible()
  await expect(page.getByText("^1.0.0", { exact: true })).toBeVisible()
})

test("live backend executes an authorized lifecycle transition", async ({ page }, testInfo) => {
  test.skip(process.env.RELIAFORGE_E2E_LIVE !== "1", "Set RELIAFORGE_E2E_LIVE=1 for the cross-repository smoke.")
  test.skip(testInfo.project.name !== "chromium", "Run the real mutation once.")

  await page.goto("/plugins/runbook")
  await page.getByRole("button", { name: "Restart" }).click()
  const dialog = page.getByRole("dialog")
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText("Restart this plugin?")

  const restartResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      response.url().endsWith("/api/v1/plugins/runbook/restart"),
  )
  await dialog.getByRole("button", { name: "Confirm" }).click()
  await expect(dialog).toHaveCount(0)

  const response = await restartResponse
  expect(response.status()).toBe(200)
  await expect(response.json()).resolves.toMatchObject({ id: "runbook", state: "running" })
  await expect(currentState(page).getByText("running", { exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "Restart" })).toBeEnabled()
})
