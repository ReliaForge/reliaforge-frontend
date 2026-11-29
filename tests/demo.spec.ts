import { expect, test, type Page } from "@playwright/test"

function observeApiRequests(page: Page): string[] {
  const apiRequests: string[] = []
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.includes("/api/v1")) apiRequests.push(request.url())
  })
  return apiRequests
}

interface ViewportMeasure {
  scrollWidth: number
  clientWidth: number
}

async function assertNoHorizontalOverflow(page: Page) {
  const metrics = await page.evaluate(() => {
    const root = (globalThis as unknown as { document: { documentElement: ViewportMeasure } }).document.documentElement
    return { scrollWidth: root.scrollWidth, clientWidth: root.clientWidth }
  })
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth)
}

const BRAND_STEEL_LIGHT = "rgb(15, 23, 42)"
const BRAND_STEEL_DARK = "rgb(241, 245, 249)"
const BRAND_EMERALD = "rgb(16, 185, 129)"

async function assertBrandMark(page: Page, containerSelector: "aside" | "header", theme: "light" | "dark") {
  await expect(page.locator("img.brand-mark")).toHaveCount(0)
  const mark = page.locator(`${containerSelector} svg.brand-mark`)
  await expect(mark).toBeVisible()
  await expect(mark).toHaveAttribute("viewBox", "0 0 32 32")
  await expect(mark).toHaveAttribute("aria-hidden", "true")
  await expect(mark).toHaveCSS("filter", "none")
  await expect(mark).toHaveCSS("color", theme === "dark" ? BRAND_STEEL_DARK : BRAND_STEEL_LIGHT)
  const hardy = mark.locator("rect")
  await expect(hardy).toHaveAttribute("fill", "#10b981")
  await expect(hardy).toHaveCSS("fill", BRAND_EMERALD)
}

async function assertIconLinks(page: Page) {
  await expect(page.locator('head link[rel="icon"]')).toHaveAttribute("type", "image/svg+xml")
  await expect(page.locator('head link[rel="icon"]')).toHaveAttribute("href", "/favicon.svg")
  await expect(page.locator('head link[rel="apple-touch-icon"]')).toHaveAttribute("href", "/mark.png")
  expect((await page.request.get("./favicon.svg")).status()).toBe(200)
  expect((await page.request.get("./mark.png")).status()).toBe(200)
}

async function verifyOverviewAndPalette(page: Page) {
  await assertIconLinks(page)
  await assertBrandMark(page, "aside", "light")
  await expect(page.getByTestId("demo-notice")).toContainText("Read-only demo")
  await expect(page.getByRole("heading", { name: "Overview", exact: true })).toBeVisible()
  await expect(page.getByRole("link", { name: "pve-prod-01" })).toBeVisible()
  await expect(page.getByText("Payments API")).toBeVisible()
  await expect(page.getByTestId("operator-identity-badge")).toContainText("sre-demo@example.com")
  await expect(page.getByTestId("operator-role-badge")).toContainText("Admin")
  await assertNoHorizontalOverflow(page)

  await expect(page.getByTestId("command-palette-trigger")).toBeVisible()
  await page.keyboard.press("Control+k")
  const palette = page.getByTestId("command-palette")
  await expect(palette).toBeVisible()
  await palette.getByRole("combobox").fill("Runbooks")
  await expect(palette.getByRole("option", { name: /Runbooks/i }).first()).toBeVisible()
  await palette.getByRole("combobox").fill("k8s-node-01")
  await expect(palette.getByRole("option", { name: /k8s-node-01/i }).first()).toBeVisible()
  await palette.getByRole("combobox").fill("102")
  await expect(palette.getByRole("option", { name: /102 · k8s-node-01/i }).first()).toBeVisible()
  await palette.getByRole("combobox").fill("Payments API")
  await expect(palette.getByRole("option", { name: /Payments API/i }).first()).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(palette).toHaveCount(0)

  await page.getByTestId("theme-toggle").click()
  await expect(page.locator("html")).toHaveClass(/\bdark\b/)
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(11, 12, 14)")
  await assertBrandMark(page, "aside", "dark")

  await page.keyboard.press("Control+k")
  await expect(palette).toBeVisible()
  await palette.getByRole("combobox").fill("Follow system theme")
  await expect(palette.getByRole("option", { name: /Follow system theme/i }).first()).toBeVisible()
  await palette.getByRole("combobox").press("Enter")
  await expect(palette).toHaveCount(0)
  await expect(page.locator("html")).not.toHaveClass(/\bdark\b/)
}

async function verifyProxmoxWorkspace(page: Page) {
  await page.getByRole("link", { name: "Proxmox", exact: true }).click()
  await expect(page).toHaveURL(/#\/p\/proxmox$/)
  await expect(page.getByRole("heading", { name: "Proxmox", exact: true })).toBeVisible()
  await expect(page.getByText("ingress-gw-01")).toBeVisible()

  await page.getByRole("button", { name: "Shell" }).first().click()
  await expect(page.getByLabel("Mock terminal command")).toBeVisible()
  await page.getByLabel("Mock terminal command").fill("uptime")
  await page.getByLabel("Mock terminal command").press("Enter")
  await expect(page.getByText(/load average: 0\.14/)).toBeVisible()
  await page.keyboard.press("Escape")

  await page.getByRole("button", { name: "Snapshots" }).first().click()
  await expect(page.getByText("pre-upgrade-2026-11")).toBeVisible()
  await page.keyboard.press("Escape")

  await page.getByRole("button", { name: "Backups", exact: true }).click()
  await expect(page.getByText("Stale · 54h")).toBeVisible()
  await page.getByRole("button", { name: "Disks & SMART", exact: true }).click()
  await expect(page.getByText("/dev/nvme0n1")).toBeVisible()
  await expect(page.getByText(/rpool/)).toBeVisible()
}

async function verifyKubernetesWorkspace(page: Page) {
  await page.getByRole("link", { name: "Kubernetes", exact: true }).click()
  await expect(page).toHaveURL(/#\/p\/kubernetes$/)
  await expect(page.getByRole("heading", { name: "Kubernetes", exact: true })).toBeVisible()
  await expect(page.getByText("payments-api", { exact: true })).toBeVisible()

  await page.getByRole("button", { name: "Logs" }).first().click()
  await expect(page.getByText(/listening=0\.0\.0\.0:8080/)).toBeVisible()
  await page.keyboard.press("Escape")

  await page.getByRole("button", { name: "Diagnostics" }).click()
  await expect(page.getByText("OOMKilled · 137")).toBeVisible()
  await page.keyboard.press("Escape")

  const switcher = page.getByTestId("target-switcher")
  await switcher.getByRole("button").click()
  await page.getByRole("option", { name: /staging-eu/ }).click()
  await expect(page.getByText("eu-node-01")).toBeVisible()
}

async function verifyDockerAndGitOps(page: Page) {
  await page.getByRole("link", { name: "Docker", exact: true }).click()
  await expect(page).toHaveURL(/#\/p\/docker_compose$/)
  await expect(page.getByRole("heading", { name: "Docker Compose", exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Diff" }).first().click()
  await expect(page.getByTestId("code-diff-viewer")).toBeVisible()
  await page.keyboard.press("Escape")

  await page.getByRole("link", { name: "GitOps", exact: true }).click()
  await expect(page).toHaveURL(/#\/p\/gitops_argocd$/)
  await expect(page.getByRole("heading", { name: "GitOps", exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Tree" }).first().click()
  await expect(page.getByText("HTTPRoute", { exact: true })).toBeVisible()
  await page.keyboard.press("Escape")

  await page.getByRole("button", { name: "Diff" }).first().click()
  await expect(page.getByTestId("code-diff-viewer")).toBeVisible()
  await page.keyboard.press("Escape")
}

async function verifyObsEdgeStorageAudit(page: Page) {
  await page.getByRole("link", { name: "Observability", exact: true }).click()
  await expect(page).toHaveURL(/#\/p\/observability$/)
  await expect(page.getByRole("heading", { name: "Observability", exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Metrics" }).click()
  await expect(page.getByText("P95 Latency", { exact: true })).toBeVisible()

  await page.getByRole("button", { name: "Service Map" }).click()
  const flowPanel = page.getByTestId("service-flow-map-panel")
  await expect(flowPanel).toBeVisible()
  await expect(flowPanel.getByTestId("flow-source-badge")).toHaveText("Cilium Hubble eBPF")
  await expect(flowPanel.getByTestId("flow-node-platform/ingress-gateway")).toBeVisible()
  await expect(flowPanel.getByTestId("flow-node-payments/payments-api")).toBeVisible()
  await expect(flowPanel.getByTestId("flow-node-checkout/checkout-worker")).toBeVisible()
  await expect(flowPanel.getByTestId("flow-node-payments/postgres-proxy")).toBeVisible()
  await assertNoHorizontalOverflow(page)

  await flowPanel.getByTestId("flow-anomalies-pill").click()
  await expect(flowPanel.getByTestId("flow-node-payments/payments-api")).toHaveCount(0)
  await expect(flowPanel.getByTestId("flow-records-table")).toContainText("POLICY_DENIED")
  await flowPanel.getByTestId("flow-anomalies-pill").click()
  await expect(flowPanel.getByTestId("flow-node-payments/payments-api")).toBeVisible()

  await flowPanel.getByTestId("flow-edge-pill-edge-checkout-pg").click()
  const flowSummary = flowPanel.getByTestId("flow-inspector-summary")
  await expect(flowSummary).toContainText("TCP :5432")
  await expect(flowSummary).toContainText("DROPPED (POLICY_DENIED)")
  await expect(flowSummary).toContainText("4.0 req/s")
  await expect(flowSummary).toContainText("118.4 ms")

  await flowPanel.getByTestId("flow-node-checkout/checkout-worker").click()
  await flowPanel.getByTestId("flow-jump-logs-btn").click()
  await expect(page.getByTestId("log-active-filters")).toContainText("app=checkout-worker")
  await expect(page.getByTestId("logs-count")).toContainText("3 / 12")

  await page.getByRole("button", { name: "Service Map" }).click()
  await page.getByTestId("flow-node-payments/payments-api").click()
  await page.getByTestId("flow-jump-traces-btn").click()
  await expect(page.getByLabel("Filter trace service")).toHaveValue("payments-api")
  await expect(page.getByTestId("traces-table")).toContainText("POST /v1/charges")

  await page.getByRole("button", { name: "Alerts" }).click()
  await expect(page.getByText("NodeDiskMaintenance", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Triage" }).click()
  await expect(page.getByText(/Incident Correlation/)).toBeVisible()
  await page.keyboard.press("Escape")

  await page.getByRole("link", { name: "Edge Health", exact: true }).click()
  await expect(page).toHaveURL(/#\/p\/edge_health$/)
  await expect(page.getByRole("heading", { name: "Edge Health", exact: true })).toBeVisible()
  await page.getByRole("button", { name: "TLS Certificates" }).click()
  await expect(page.getByText("api.example.com", { exact: true })).toBeVisible()

  await page.getByRole("link", { name: "Storage", exact: true }).click()
  await expect(page).toHaveURL(/#\/p\/storage_backup$/)
  await expect(page.getByRole("heading", { name: "Storage & Backup", exact: true })).toBeVisible()
  await page.getByRole("button", { name: "Backup SLA" }).click()
  await expect(page.getByTestId("data-table").getByText("offsite-restic-media", { exact: true })).toBeVisible()

  await page.getByRole("link", { name: "Audit", exact: true }).click()
  await expect(page).toHaveURL(/#\/p\/ops_audit$/)
  await expect(page.getByRole("heading", { name: "Operations Audit", exact: true })).toBeVisible()
  await expect(page.getByText("k8s.rollout_restart", { exact: true })).toBeVisible()
}

async function verifySchemaRunbooks(page: Page) {
  await page.getByRole("link", { name: "Runbooks", exact: true }).click()
  await expect(page).toHaveURL(/#\/p\/ops_runbooks$/)
  await expect(page.getByRole("heading", { name: "Python Operations Runbooks" })).toBeVisible()

  await page.getByRole("button", { name: "Run Action" }).click()
  const outputPanel = page.getByTestId("runbook-output-panel")
  await expect(outputPanel).toBeVisible()
  await expect(outputPanel).toContainText("All core services returned 200 OK")
  await expect(outputPanel).toContainText('"p95_latency_ms": 21')

  await page.getByRole("button", { name: /Purge Edge Cache Namespace/ }).click()
  await page.getByRole("button", { name: "Preview & Run" }).click()
  const dialog = page.getByRole("dialog")
  await expect(dialog).toBeVisible()
  await dialog.getByRole("button", { name: "Confirm" }).click()
  await expect(dialog).toHaveCount(0)

  await expect(outputPanel).toContainText("Evicted 384 keys")
  await expect(outputPanel).toContainText('"evicted_keys": 384')
  await assertNoHorizontalOverflow(page)
}

async function verifyCatalogAndRunbookDetail(page: Page) {
  await page.getByRole("link", { name: "Plugins", exact: true }).click()
  await expect(page).toHaveURL(/#\/plugins$/)
  await expect(page.getByTestId("plugin-card")).toHaveCount(12)
  const runbookCard = page.getByTestId("plugin-card").filter({ hasText: "Runbook Preview" })
  await runbookCard.getByRole("link", { name: "Inspect Runbook Preview" }).click()

  await expect(page).toHaveURL(/#\/plugins\/runbook$/)
  await expect(page.getByText("demo", { exact: true })).toBeVisible()
  await expect(page.getByText("^1.0.0", { exact: true })).toBeVisible()
  await expect(page.getByText("runbook.preview", { exact: true })).toBeVisible()
  const settingsTable = page.getByTestId("settings-schema-table")
  await expect(settingsTable).toBeVisible()
  await expect(settingsTable).toContainText("RELIAFORGE_RUNBOOK_STEPS")
  await page.getByTestId("raw-schema-toggle").click()
  await expect(page.getByText('"maxItems": 10', { exact: false })).toBeVisible()
  await expect(page.getByRole("button", { name: /^(Start|Stop|Restart)$/ })).toHaveCount(0)

  await page.getByRole("button", { name: "Refresh" }).click()
  await expect(page.getByText("healthy", { exact: true })).toBeVisible()
  await page.reload()
  await expect(page).toHaveURL(/#\/plugins\/runbook$/)
  await expect(page.getByRole("heading", { name: "Runbook Preview" })).toBeVisible()
  await expect(page.getByTestId("demo-notice")).toBeVisible()
}

test("read-only demo explores all official workspaces and runbooks without API traffic or lifecycle controls", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "demo-chromium", "Desktop demo journey")
  const apiRequests = observeApiRequests(page)

  await page.goto("./#/")
  await expect(page).toHaveURL(/#\/$/)
  await verifyOverviewAndPalette(page)
  await verifyProxmoxWorkspace(page)
  await verifyKubernetesWorkspace(page)
  await verifyDockerAndGitOps(page)
  await verifyObsEdgeStorageAudit(page)
  await verifySchemaRunbooks(page)
  await verifyCatalogAndRunbookDetail(page)

  await page.emulateMedia({ colorScheme: "dark" })
  await page.goto("./#/")
  await expect(page.getByRole("heading", { name: "Overview", exact: true })).toBeVisible()
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(11, 12, 14)")
  await assertBrandMark(page, "aside", "dark")
  await assertNoHorizontalOverflow(page)
  expect(apiRequests).toEqual([])
})

test("demo applies ?lang query override cleanly without /zh route prefix", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "demo-chromium", "Desktop bilingual journey")
  const apiRequests = observeApiRequests(page)

  await page.goto("./#/plugins/runbook?tab=contract&lang=zh")

  await expect(page).toHaveURL(/#\/plugins\/runbook\?tab=contract&lang=zh$/)
  await expect(page.getByRole("heading", { name: "运行手册预览" })).toBeVisible()
  await expect(page.getByText("runbook · API v1", { exact: true })).toBeVisible()
  await expect(page.getByText("runbook.preview", { exact: true })).toBeVisible()
  const settingsTable = page.getByTestId("settings-schema-table")
  await expect(settingsTable).toBeVisible()
  await expect(settingsTable).toContainText("RELIAFORGE_RUNBOOK_STEPS")
  await page.getByTestId("raw-schema-toggle").click()
  await expect(page.getByText('"maxItems": 10', { exact: false })).toBeVisible()
  await expect(page.getByRole("button", { name: /^(启动|停止|重启)$/ })).toHaveCount(0)
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN")
  await expect(page).toHaveTitle("ReliaForge · 插件详情")
  await expect(page.locator('meta[name="description"]')).toHaveAttribute(
    "content",
    "查看和管理 ReliaForge 运维平台中的服务插件",
  )
  await expect(page.getByRole("link", { name: "在本地运行并启停插件" })).toHaveAttribute(
    "href",
    "https://docs.reliaforge.dev/zh/guide/getting-started.html",
  )

  // Persisted in localStorage['rf.locale'] across clean navigations without ?lang
  await page.goto("./#/plugins/runbook?tab=contract")
  await expect(page.getByTestId("demo-notice")).toContainText("只读演示")
  await expect(page.getByRole("heading", { name: "运行手册预览" })).toBeVisible()

  await page.goto("./#/plugins/runbook?tab=contract&lang=en")
  await expect(page.getByRole("heading", { name: "Runbook Preview" })).toBeVisible()
  await expect(page).toHaveTitle("ReliaForge · Plugin")

  // Bilingual & Dark theme verification for Hubble eBPF Service Flow Map (服务链路)
  await page.goto("./#/p/observability?tab=service_map&lang=zh")
  await expect(page.getByRole("heading", { name: "可观测性", exact: true })).toBeVisible()
  const zhFlowPanel = page.getByTestId("service-flow-map-panel")
  await expect(zhFlowPanel).toBeVisible()
  await expect(zhFlowPanel.getByTestId("flow-source-badge")).toHaveText("Cilium Hubble eBPF")
  await expect(zhFlowPanel.getByTestId("flow-anomalies-pill")).toContainText("仅看异常")
  await zhFlowPanel.getByTestId("flow-edge-pill-edge-checkout-pg").click()
  await expect(zhFlowPanel.getByTestId("flow-jump-logs-btn")).toContainText("查看日志")
  await expect(zhFlowPanel.getByTestId("flow-jump-traces-btn")).toContainText("查看链路")
  await page.getByTestId("theme-toggle").click()
  await expect(page.locator("html")).toHaveClass(/\bdark\b/)
  await assertNoHorizontalOverflow(page)
  await page.getByTestId("theme-toggle").click()

  expect(apiRequests).toEqual([])
})

test.describe("browser locale auto-detection", () => {
  test.use({ locale: "zh-CN" })

  test("follows browser zh-CN locale automatically without /zh prefix", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "demo-chromium", "Desktop browser-locale journey")
    const apiRequests = observeApiRequests(page)

    await page.goto("./#/")

    await expect(page).toHaveURL(/#\/$/)
    await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN")
    await expect(page).toHaveTitle("ReliaForge · 总览")
    await expect(page.getByRole("heading", { name: "总览", exact: true })).toBeVisible()
    expect(apiRequests).toEqual([])
  })
})

test("read-only demo redirects legacy /zh routes and keeps mobile navigation usable", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "demo-mobile-chromium", "Mobile demo journey")
  const apiRequests = observeApiRequests(page)

  await page.goto("./#/zh/about?lang=zh")
  await expect(page).toHaveURL(/#\/about\?lang=zh$/)
  await expect(page.getByTestId("demo-notice")).toBeVisible()
  await assertBrandMark(page, "header", "light")
  await assertNoHorizontalOverflow(page)
  await page.getByRole("button", { name: "打开导航" }).click()
  await expect(page.getByRole("button", { name: "关闭导航" })).toBeFocused()
  await page.getByRole("link", { name: "插件", exact: true }).click()
  await expect(page).toHaveURL(/#\/plugins$/)
  await expect(page.getByTestId("plugin-card")).toHaveCount(12)
  await expect(page.getByRole("link", { name: "查看 运行手册预览" })).toBeVisible()
  await assertNoHorizontalOverflow(page)

  await page.emulateMedia({ colorScheme: "dark" })
  await page.goto("./#/p/observability?tab=service_map&lang=zh")
  await expect(page.getByTestId("service-flow-map-panel")).toBeVisible()
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(11, 12, 14)")
  await assertBrandMark(page, "header", "dark")
  await assertNoHorizontalOverflow(page)

  await page.goto("./#/p/ops_runbooks?lang=zh")
  await expect(page.getByRole("heading", { name: "Python 运维手册" })).toBeVisible()
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(11, 12, 14)")
  await assertNoHorizontalOverflow(page)
  expect(apiRequests).toEqual([])
})
