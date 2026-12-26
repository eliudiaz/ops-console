import { expect, test } from "@playwright/test";

test.beforeEach(async ({ request }) => {
  const reset = await request.post("/api/demo/reset");
  expect(reset.ok()).toBeTruthy();
});

test("runs overview lists seeded IaC runs and filters by cloud", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "IaC agent runs" })).toBeVisible();
  await expect(page.getByTestId("runs-table")).toBeVisible();
  await expect(page.getByTestId("run-row-run-aks-checkout-prod")).toBeVisible();

  await page.getByTestId("filter-cloud").selectOption("gcp");
  await expect(page.getByTestId("run-row-run-gke-payments-prod")).toBeVisible();
  await expect(page.getByTestId("run-row-run-aks-checkout-prod")).toHaveCount(0);
});

test("run detail shows the timeline and can approve a waiting run", async ({ page }) => {
  await page.goto("/runs/run-aks-checkout-prod");
  await expect(page.getByRole("heading", { name: "Roll checkout API onto AKS prod" })).toBeVisible();
  await expect(page.getByTestId("timeline")).toBeVisible();
  await expect(page.getByTestId("step-human_approval")).toBeVisible();
  await expect(page.getByTestId("logs-viewer")).toBeVisible();
  await expect(page.getByTestId("run-status")).toHaveText(/awaiting approval/i);

  await page.getByTestId("approve-button").click();
  await expect(page.getByTestId("run-status")).toHaveText(/applying|verifying|succeeded/i);
  await expect(page.getByTestId("run-status")).toHaveText(/succeeded/i, { timeout: 15_000 });
});

test("ops chat streams an answer and shows MCP tool results", async ({ page }) => {
  await page.goto("/chat");
  await expect(page.getByRole("heading", { name: "Ops Chat" })).toBeVisible();
  await page.getByTestId("chat-input").fill("Which runs are waiting for approval?");
  await page.getByTestId("chat-send").click();
  await expect(page.getByTestId("tool-call").first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("chat-messages")).toContainText(/run-aks-checkout-prod|awaiting/i);
});
