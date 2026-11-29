import { expect, test, type Page } from "@playwright/test"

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

  const paths = mark.locator("path")
  await expect(paths).toHaveCount(2)
  await expect(paths.nth(0)).toHaveAttribute("fill", "currentColor")
  await expect(paths.nth(1)).toHaveAttribute("fill", "currentColor")

  const hardy = mark.locator("rect")
  await expect(hardy).toHaveAttribute("x", "23.2")
  await expect(hardy).toHaveAttribute("y", "7")
  await expect(hardy).toHaveAttribute("width", "6.2")
  await expect(hardy).toHaveAttribute("height", "6.5")
  await expect(hardy).toHaveAttribute("rx", "1.5")
  await expect(hardy).toHaveAttribute("fill", "#10b981")
  await expect(hardy).toHaveCSS("fill", BRAND_EMERALD)
}

async function assertIconLinks(page: Page) {
  const icon = page.locator('head link[rel="icon"]')
  await expect(icon).toHaveAttribute("type", "image/svg+xml")
  await expect(icon).toHaveAttribute("href", "/favicon.svg")
  const appleIcon = page.locator('head link[rel="apple-touch-icon"]')
  await expect(appleIcon).toHaveAttribute("href", "/mark.png")
  const svgResp = await page.request.get("/favicon.svg")
  expect(svgResp.status()).toBe(200)
  expect(await svgResp.text()).toContain('fill="#10b981"')
  const pngResp = await page.request.get("/mark.png")
  expect(pngResp.status()).toBe(200)
}

const plugins = [
  { id: "demo", name: "Demo", version: "1.0.0", description: "Neutral example", api_version: "v1", state: "running", available_actions: [], dependencies: [], capabilities: ["demo.greeting"], settings_schema: { type: "object", properties: { greeting: { type: "string" } } }, frontend: { category: "Examples" }, health: { status: "healthy", details: { service_running: true } } },
  { id: "runbook", name: "Runbook Preview", version: "1.0.0", description: "Read-only preview", api_version: "v1", state: "running", available_actions: ["stop", "restart"], dependencies: [{ id: "demo", version: "^1.0.0" }], capabilities: ["runbook.preview"], settings_schema: { type: "object", properties: { steps: { type: "array", maxItems: 10 } } }, frontend: { category: "Examples" }, health: { status: "healthy", details: { service_running: true } } },
]

test("plugin catalog and generic detail display both manifest-backed plugins", async ({ page }) => {
  await page.route("**/api/v1/status", (route) => route.fulfill({ json: { status: "healthy", version: "0.1.0", plugins: { total: 2, running: 2, degraded: 0, stopped: 0, error: 0 } } }))
  await page.route("**/api/v1/plugins", (route) => route.fulfill({ json: { plugins } }))
  await page.route("**/api/v1/plugins/runbook", (route) => route.fulfill({ json: plugins[1] }))
  await page.goto("/plugins")
  await expect(page.getByTestId("plugin-card")).toHaveCount(2)
  await expect(page.getByTestId("plugin-card").filter({ hasText: "Demo" })).toBeVisible()
  const runbookCard = page.getByTestId("plugin-card").filter({ hasText: "Runbook Preview" })
  await expect(runbookCard).toContainText("runbook.preview")
  await runbookCard.getByRole("link", { name: "Inspect Runbook Preview" }).click()
  await expect(page.getByText("demo", { exact: true })).toBeVisible()
  await expect(page.getByText("^1.0.0", { exact: true })).toBeVisible()
  await expect(page.getByText("runbook.preview", { exact: true })).toBeVisible()
  const settingsTable = page.getByTestId("settings-schema-table")
  await expect(settingsTable).toBeVisible()
  await expect(settingsTable).toContainText("RELIAFORGE_RUNBOOK_STEPS")
  await page.getByTestId("raw-schema-toggle").click()
  await expect(page.getByText('"maxItems": 10', { exact: false })).toBeVisible()
})

test("lifecycle controls follow the backend action contract after a transition", async ({ page }) => {
  let current = { ...plugins[1], available_actions: ["stop", "restart"], state: "running" }
  await page.route("**/api/v1/plugins/runbook**", async (route) => {
    if (route.request().method() === "POST") {
      current = { ...current, available_actions: ["start"], state: "stopped" }
    }
    await route.fulfill({ json: current })
  })

  await page.goto("/plugins/runbook")
  await page.getByRole("button", { name: "Stop" }).click()
  const dialog = page.getByRole("dialog")
  await expect(dialog).toBeVisible()
  await dialog.getByRole("button", { name: "Confirm" }).click()
  await expect(dialog).toHaveCount(0)

  await expect(page.getByRole("button", { name: "Start" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Stop" })).toHaveCount(0)
  await expect(page.locator("header").getByText("stopped", { exact: true })).toBeVisible()
})

test("dynamic ESM plugins load routes and overview widgets via window.__RELIAFORGE_HOST__", async ({ page }, testInfo) => {
  const esmPlugins = [
    {
      id: "sample_esm",
      name: "Sample ESM",
      version: "1.0.0",
      description: "Runtime ESM plugin",
      api_version: "v1",
      state: "running",
      available_actions: [],
      dependencies: [],
      capabilities: ["sample.ui"],
      settings_schema: {},
      frontend: {
        category: "Infrastructure",
        ui_mode: "esm",
        nav: [{ label: "Sample Ops", label_zh: "示例运维", path: "", icon: "server", order: 10, section: "workspace" }],
        provides_themes: [],
        entry_url: "/api/v1/plugins/sample_esm/ui/entry.js?v=test01",
        style_url: "/api/v1/plugins/sample_esm/ui/style.css?v=test01",
      },
      health: { status: "healthy", details: null },
    },
  ]

  const sampleBundle = `
    const bridge = window.__RELIAFORGE_HOST__;
    const { createElement, useState } = bridge.modules.react;
    const { Card, CardContent, PageHeader, Button, Sheet, Status } = bridge.modules["@reliaforge/plugin-sdk"];
    function WorkspacePage({ pluginId }) {
      const [open, setOpen] = useState(false);
      return createElement(
        Card,
        null,
        createElement(
          CardContent,
          null,
          createElement(PageHeader, {
            title: "Dynamic ESM Workspace",
            meta: createElement(Status, { value: "healthy" }),
            actions: createElement(Button, { onClick: () => setOpen(true) }, "Inspect Sheet"),
          }),
          createElement(
            Sheet,
            { open, onClose: () => setOpen(false), title: "Plugin Sheet", size: "md" },
            createElement("p", null, "Mounted plugin " + pluginId),
          ),
        ),
      );
    }
    function StatusWidget({ pluginId }) {
      return createElement("p", null, "Widget ready for " + pluginId);
    }
    export default {
      apiVersion: "v1",
      id: "sample_esm",
      routes: [{ path: "", element: WorkspacePage }],
      overviewWidgets: [{ id: "status", title: "Sample Status", span: 2, component: StatusWidget }],
    };
  `

  await page.route("**/api/v1/status", (route) =>
    route.fulfill({ json: { status: "healthy", version: "0.2.0", plugins: { total: 1, running: 1, degraded: 0, stopped: 0, error: 0 } } }),
  )
  await page.route("**/api/v1/plugins", (route) => route.fulfill({ json: { plugins: esmPlugins } }))
  await page.route("**/api/v1/plugins/sample_esm", (route) => route.fulfill({ json: esmPlugins[0] }))
  await page.route("**/api/v1/plugins/sample_esm/ui/entry.js**", (route) =>
    route.fulfill({ status: 200, contentType: "text/javascript; charset=utf-8", body: sampleBundle }),
  )
  await page.route("**/api/v1/plugins/sample_esm/ui/style.css**", (route) =>
    route.fulfill({ status: 200, contentType: "text/css; charset=utf-8", body: '[data-rf-plugin="sample_esm"] { border-radius: 0; }' }),
  )

  await page.goto("/")
  await expect(page.getByTestId("overview-plugin-widgets")).toContainText("Widget ready for sample_esm")
  if (testInfo.project.name === "mobile-chromium") {
    await page.getByRole("button", { name: "Open navigation" }).click()
  }

  await page.getByRole("link", { name: "Sample Ops", exact: true }).click()
  await expect(page.getByRole("heading", { name: "Dynamic ESM Workspace" })).toBeVisible()
  await expect(page.locator('[data-rf-plugin="sample_esm"]')).toBeVisible()

  await page.getByRole("button", { name: "Inspect Sheet" }).click()
  await expect(page.getByTestId("sheet")).toContainText("Mounted plugin sample_esm")
  await page.keyboard.press("Escape")
  await expect(page.getByTestId("sheet")).toHaveCount(0)
})

test("mounts infra_overview directly on / and keeps platform overview on /platform", async ({ page }, testInfo) => {
  const infraPlugins = [
    {
      id: "infra_overview",
      name: "Infra Overview",
      version: "1.0.0",
      description: "Infrastructure cockpit",
      api_version: "v1",
      state: "running",
      available_actions: [],
      dependencies: [],
      capabilities: ["infra_overview.topology"],
      settings_schema: {},
      frontend: {
        category: "Infrastructure",
        ui_mode: "esm",
        nav: [{ label: "Overview", label_zh: "总览", path: "", icon: "layers", order: 10, section: "workspace" }],
        provides_themes: [],
        entry_url: "/api/v1/plugins/infra_overview/ui/entry.js?v=test01",
        style_url: null,
      },
      health: { status: "healthy", details: null },
    },
  ]

  const infraBundle = `
    const { createElement } = window.__RELIAFORGE_HOST__.modules.react;
    const { PageHeader } = window.__RELIAFORGE_HOST__.modules["@reliaforge/plugin-sdk"];
    function CockpitPage() {
      return createElement(PageHeader, { title: "Infra Cockpit" });
    }
    export default {
      apiVersion: "v1",
      id: "infra_overview",
      routes: [{ path: "", element: CockpitPage }],
    };
  `

  await page.route("**/api/v1/status", (route) =>
    route.fulfill({ json: { status: "healthy", version: "0.2.0", plugins: { total: 1, running: 1, degraded: 0, stopped: 0, error: 0 } } }),
  )
  await page.route("**/api/v1/plugins", (route) => route.fulfill({ json: { plugins: infraPlugins } }))
  await page.route("**/api/v1/plugins/infra_overview/ui/entry.js**", (route) =>
    route.fulfill({ status: 200, contentType: "text/javascript; charset=utf-8", body: infraBundle }),
  )

  await page.goto("/")
  await expect(page.getByRole("heading", { name: "Infra Cockpit" })).toBeVisible()

  if (testInfo.project.name === "mobile-chromium") {
    await page.getByRole("button", { name: "Open navigation" }).click()
  }
  await expect(page.locator("aside").getByRole("link", { name: "Platform", exact: true })).toHaveCount(0)

  await page.goto("/platform")
  await expect(page).toHaveURL(/\/platform$/)
  await expect(page.getByRole("heading", { name: "Platform", exact: true })).toBeVisible()

  await page.goto("/plugins")
  await expect(page).toHaveURL(/\/plugins$/)
  const summaryBar = page.getByTestId("platform-runtime-summary")
  await expect(summaryBar).toBeVisible()
  await expect(summaryBar).toContainText("Healthy")
  await expect(summaryBar).toContainText("v0.2.0")
  await expect(summaryBar).toContainText("Running")
})

test("shell toggles dark theme and EN/ZH locale on desktop and mobile", async ({ page }, testInfo) => {
  await page.route("**/api/v1/status", (route) =>
    route.fulfill({ json: { status: "healthy", version: "0.2.0", plugins: { total: 2, running: 2, degraded: 0, stopped: 0, error: 0 } } }),
  )
  await page.route("**/api/v1/plugins", (route) => route.fulfill({ json: { plugins } }))

  await page.goto("/plugins")
  const isMobile = testInfo.project.name === "mobile-chromium"
  const markScope = isMobile ? "header" : "aside"
  const themeToggle = page.getByTestId(isMobile ? "mobile-theme-toggle" : "theme-toggle")
  const localeToggle = page.getByTestId(isMobile ? "mobile-locale-toggle" : "locale-toggle")

  await assertIconLinks(page)
  await expect(page.locator("html")).not.toHaveClass(/\bdark\b/)
  await assertBrandMark(page, markScope, "light")
  await themeToggle.click()
  await expect(page.locator("html")).toHaveClass(/\bdark\b/)
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(11, 12, 14)")
  await assertBrandMark(page, markScope, "dark")
  await themeToggle.click()
  await expect(page.locator("html")).not.toHaveClass(/\bdark\b/)
  await assertBrandMark(page, markScope, "light")

  await expect(page.locator("html")).toHaveAttribute("lang", "en")
  await expect(page.getByRole("heading", { name: "Plugins", exact: true })).toBeVisible()
  await localeToggle.click()
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN")
  await expect(page.getByRole("heading", { name: "插件", exact: true })).toBeVisible()
  await localeToggle.click()
  await expect(page.locator("html")).toHaveAttribute("lang", "en")
  await expect(page.getByRole("heading", { name: "Plugins", exact: true })).toBeVisible()
})

test("renders operator RBAC badge, navigates via CommandPalette, and executes ui_mode:schema runbooks", async ({ page }, testInfo) => {
  const schemaPlugin = {
    id: "ops_runbooks",
    name: "Python Runbooks",
    version: "1.0.0",
    description: "Schema-driven Python operations runbooks",
    api_version: "v1",
    state: "running",
    available_actions: [],
    dependencies: [],
    capabilities: ["runbooks.schema"],
    settings_schema: {},
    frontend: {
      category: "Operations",
      ui_mode: "schema",
      nav: [{ label: "Runbooks", label_zh: "运维手册", path: "", icon: "terminal", order: 20, section: "operations" }],
      provides_themes: [],
      entry_url: null,
      style_url: null,
    },
    health: { status: "healthy", details: null },
  }

  await page.route("**/api/v1/me", (route) =>
    route.fulfill({
      json: { identity: "alice@example.com", source: "proxy", role: "operator", groups: ["sre-ops"] },
    }),
  )
  await page.route("**/api/v1/status", (route) =>
    route.fulfill({ json: { status: "healthy", version: "0.2.0", plugins: { total: 1, running: 1, degraded: 0, stopped: 0, error: 0 } } }),
  )
  await page.route("**/api/v1/plugins", (route) => route.fulfill({ json: { plugins: [schemaPlugin] } }))
  await page.route("**/api/v1/plugins/ops_runbooks", (route) => route.fulfill({ json: schemaPlugin }))
  await page.route("**/api/v1/plugins/ops_runbooks/spec", (route) =>
    route.fulfill({
      json: {
        plugin_id: "ops_runbooks",
        title: "Python Operations Runbooks",
        description: "Live schema-driven runbooks",
        actions: [
          {
            id: "cache.purge",
            title: "Purge Edge Cache",
            risk: "reversible",
            minimum_role: "operator",
            confirm: true,
            parameters_schema: {
              type: "object",
              required: ["namespace"],
              properties: {
                namespace: { type: "string", title: "Namespace", enum: ["edge-api", "static-assets"], default: "edge-api" },
              },
            },
          },
        ],
        recent_runs: [],
      },
    }),
  )
  await page.route("**/api/v1/plugins/ops_runbooks/actions/cache.purge/preview", async (route) => {
    const body = route.request().postDataJSON() as { params?: { namespace?: string } }
    expect(body.params).toEqual({ namespace: "edge-api" })
    await route.fulfill({
      json: {
        token: "example-preview-token",
        action_id: "cache.purge",
        target: "edge-api",
        risk: "reversible",
        summary: "Purge keys in edge-api.",
        warnings: ["Origin traffic may increase briefly."],
        expires_at: "2026-11-29T12:00:00Z",
      },
    })
  })
  await page.route("**/api/v1/plugins/ops_runbooks/actions/cache.purge/execute", async (route) => {
    const body = route.request().postDataJSON() as { token?: string }
    expect(body.token).toBe("example-preview-token")
    await route.fulfill({
      json: {
        run_id: "run-101",
        audit_id: "audit-101",
        action_id: "cache.purge",
        status: "succeeded",
        summary: "Purged 128 keys in edge-api",
        logs: [{ timestamp: "2026-11-29T01:00:00Z", level: "INFO", message: "Evicted 128 keys in edge-api" }],
        result: { namespace: "edge-api", evicted_keys: 128 },
      },
    })
  })

  await page.goto("/plugins")
  if (testInfo.project.name === "mobile-chromium") {
    await page.getByRole("button", { name: "Open navigation" }).click()
  }
  await expect(page.getByTestId("operator-identity-badge")).toContainText("alice@example.com")
  await expect(page.getByTestId("operator-role-badge")).toContainText("Operator")
  if (testInfo.project.name === "mobile-chromium") {
    await page.keyboard.press("Escape")
    await expect(page.getByRole("button", { name: "Open navigation" })).toHaveAttribute("aria-expanded", "false")
  }

  await page.keyboard.press("Control+k")
  const palette = page.getByTestId("command-palette")
  await expect(palette).toBeVisible()
  await palette.getByRole("combobox").fill("Runbooks")
  await palette.getByRole("combobox").press("Enter")

  await expect(page).toHaveURL(/\/p\/ops_runbooks$/)
  await expect(page.getByRole("heading", { name: "Python Operations Runbooks" })).toBeVisible()

  await page.getByRole("button", { name: "Preview & Run" }).click()
  const dialog = page.getByRole("dialog")
  await expect(dialog).toContainText("Purge keys in edge-api.")
  await dialog.getByRole("button", { name: "Confirm" }).click()
  await expect(dialog).toHaveCount(0)

  const output = page.getByTestId("runbook-output-panel")
  await expect(output).toBeVisible()
  await expect(output).toContainText("Evicted 128 keys in edge-api")
  await expect(output).toContainText('"evicted_keys": 128')
})
