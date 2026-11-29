import { cleanup, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { afterEach, describe, expect, it, vi } from "vitest"
import { getPlatformStatus, getPlugin, listPlugins } from "@/api/plugins"
import { LocaleProvider } from "@/i18n/LocaleProvider"
import { HomePage, PluginWorkspacePage } from "@/pages/PluginWorkspacePage"
import { PluginRuntimeProvider } from "@/runtime/PluginRuntimeProvider"
import type { PluginView } from "@/types/plugin"

const demoMockState = vi.hoisted(() => ({
  isDemo: false,
  failTransport: false,
}))

vi.mock("@/config/buildMode", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/config/buildMode")>()
  return {
    ...actual,
    get isDemo() {
      return demoMockState.isDemo
    },
  }
})

vi.mock("@/demo/demoRunbookTransport", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/demo/demoRunbookTransport")>()
  return {
    ...actual,
    createDemoRunbookTransport: () => {
      if (demoMockState.failTransport) {
        throw new Error("Demo transport chunk failed")
      }
      return actual.createDemoRunbookTransport()
    },
  }
})

vi.mock("@/api/plugins", () => ({
  listPlugins: vi.fn(),
  getPlatformStatus: vi.fn(),
  getPlugin: vi.fn(),
  runPluginAction: vi.fn(),
}))

const proxmoxPlugin: PluginView = {
  id: "proxmox",
  name: "Proxmox VE",
  version: "1.0.0",
  description: "Proxmox host overview",
  api_version: "v1",
  state: "running",
  available_actions: [],
  dependencies: [],
  capabilities: ["proxmox.inventory"],
  settings_schema: {},
  frontend: {
    category: "Infrastructure",
    ui_mode: "esm",
    nav: [{ label: "Proxmox", label_zh: "Proxmox", path: "", icon: "server", order: 20, section: "workspace" }],
    provides_themes: [],
    entry_url: "/api/v1/plugins/proxmox/ui/entry.js?v=1234567890ab",
    style_url: null,
  },
  health: { status: "healthy", details: null },
}

const infraOverviewPlugin: PluginView = {
  ...proxmoxPlugin,
  id: "infra_overview",
  name: "Infra Overview",
  frontend: {
    ...proxmoxPlugin.frontend,
    nav: [{ label: "Overview", label_zh: "总览", path: "", icon: "layers", order: 10, section: "workspace" }],
    entry_url: "/api/v1/plugins/infra_overview/ui/entry.js?v=1234567890ab",
  },
}

const schemaRunbookPlugin: PluginView = {
  ...proxmoxPlugin,
  id: "runbook",
  name: "Runbook Preview",
  frontend: {
    category: "Examples",
    ui_mode: "schema",
    nav: [{ label: "Runbooks", label_zh: "运维手册", path: "", icon: "terminal", order: 30, section: "operations" }],
    provides_themes: [],
    entry_url: null,
    style_url: null,
  },
}

const demoOpsRunbooksPlugin: PluginView = {
  ...schemaRunbookPlugin,
  id: "ops_runbooks",
  name: "Python Runbooks",
  frontend: {
    ...schemaRunbookPlugin.frontend,
    category: "Operations",
  },
}

const demoNonePlugin: PluginView = {
  ...proxmoxPlugin,
  id: "demo",
  name: "Demo",
  frontend: {
    category: "Examples",
    ui_mode: "none",
    nav: [],
    provides_themes: [],
    entry_url: null,
    style_url: null,
  },
}

afterEach(() => {
  cleanup()
  demoMockState.isDemo = false
  demoMockState.failTransport = false
  vi.unstubAllGlobals()
  vi.resetAllMocks()
  window.localStorage.clear()
})

describe("PluginWorkspacePage and HomePage", () => {
  it("renders dynamic ESM plugin routes inside data-rf-plugin wrapper", async () => {
    vi.mocked(listPlugins).mockResolvedValue({ plugins: [proxmoxPlugin] })
    vi.mocked(getPlugin).mockResolvedValue(proxmoxPlugin)
    const importModule = vi.fn().mockResolvedValue({
      default: {
        apiVersion: "v1",
        id: "proxmox",
        routes: [
          {
            path: "",
            element: ({ pluginId }: { pluginId: string }) => <h1>Workspace for {pluginId}</h1>,
          },
          {
            path: "/nodes",
            element: () => <h2>Nodes subroute</h2>,
          },
        ],
      },
    })

    const { container } = render(
      <MemoryRouter initialEntries={["/p/proxmox/nodes?lang=zh"]}>
        <LocaleProvider>
          <PluginRuntimeProvider apiOrigin="https://ops.example.com" importModule={importModule}>
            <Routes>
              <Route path="/p/:pluginId/*" element={<PluginWorkspacePage />} />
            </Routes>
          </PluginRuntimeProvider>
        </LocaleProvider>
      </MemoryRouter>,
    )

    await waitFor(() => expect(screen.getByRole("heading", { name: "Nodes subroute" })).toBeInTheDocument())
    expect(container.querySelector('[data-rf-plugin="proxmox"]')).not.toBeNull()
  })

  it("renders infra_overview directly on / when active, and falls back to OverviewPage when absent", async () => {
    vi.mocked(listPlugins).mockResolvedValueOnce({ plugins: [infraOverviewPlugin] })
    const importModule = vi.fn().mockResolvedValueOnce({
      default: {
        apiVersion: "v1",
        id: "infra_overview",
        routes: [{ path: "", element: () => <h1>Infrastructure Cockpit</h1> }],
      },
    })

    const view = render(
      <MemoryRouter initialEntries={["/"]}>
        <LocaleProvider>
          <PluginRuntimeProvider apiOrigin="https://ops.example.com" importModule={importModule}>
            <HomePage />
          </PluginRuntimeProvider>
        </LocaleProvider>
      </MemoryRouter>,
    )

    await waitFor(() => expect(screen.getByRole("heading", { name: "Infrastructure Cockpit" })).toBeInTheDocument())
    view.unmount()

    vi.mocked(listPlugins).mockResolvedValue({ plugins: [proxmoxPlugin] })
    vi.mocked(getPlatformStatus).mockResolvedValue({
      status: "healthy",
      version: "0.1.0",
      plugins: { total: 1, running: 1, degraded: 0, stopped: 0, error: 0 },
    })

    render(
      <MemoryRouter initialEntries={["/"]}>
        <LocaleProvider>
          <PluginRuntimeProvider apiOrigin="https://ops.example.com" importModule={vi.fn().mockResolvedValue({ default: { apiVersion: "v1", id: "proxmox", routes: [] } })}>
            <HomePage />
          </PluginRuntimeProvider>
        </LocaleProvider>
      </MemoryRouter>,
    )

    await waitFor(() => expect(screen.getByRole("heading", { name: "Overview" })).toBeInTheDocument())
  })

  it("renders an actionable notice when the plugin is stopped", async () => {
    const stopped = { ...proxmoxPlugin, state: "stopped" as const }
    vi.mocked(listPlugins).mockResolvedValue({ plugins: [stopped] })
    vi.mocked(getPlugin).mockResolvedValue(stopped)

    render(
      <MemoryRouter initialEntries={["/p/proxmox"]}>
        <LocaleProvider>
          <PluginRuntimeProvider apiOrigin="https://ops.example.com" importModule={vi.fn()}>
            <Routes>
              <Route path="/p/:pluginId/*" element={<PluginWorkspacePage />} />
            </Routes>
          </PluginRuntimeProvider>
        </LocaleProvider>
      </MemoryRouter>,
    )

    expect(await screen.findByText("Plugin is not running")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Inspect plugin details" })).toHaveAttribute("href", "/plugins/proxmox")
  })

  it("renders a clear notice when a running ESM plugin exports no routes and surfaces catalogError", async () => {
    const routeLess: PluginView = {
      ...proxmoxPlugin,
      id: "widget_only",
      name: "Widget Only",
      frontend: { ...proxmoxPlugin.frontend, nav: [], entry_url: "/api/v1/plugins/widget_only/ui/entry.js?v=1" },
    }
    vi.mocked(listPlugins).mockResolvedValueOnce({ plugins: [routeLess] })
    vi.mocked(getPlugin).mockResolvedValueOnce(routeLess)
    const importModule = vi.fn().mockResolvedValue({
      default: { apiVersion: "v1", id: "widget_only", routes: [] },
    })

    const view = render(
      <MemoryRouter initialEntries={["/p/widget_only"]}>
        <LocaleProvider>
          <PluginRuntimeProvider apiOrigin="https://ops.example.com" importModule={importModule}>
            <Routes>
              <Route path="/p/:pluginId/*" element={<PluginWorkspacePage />} />
            </Routes>
          </PluginRuntimeProvider>
        </LocaleProvider>
      </MemoryRouter>,
    )

    expect(await screen.findByText("Workspace unavailable")).toBeInTheDocument()
    view.unmount()

    vi.mocked(listPlugins).mockRejectedValueOnce(new Error("Catalog read failed"))
    vi.mocked(getPlugin).mockResolvedValueOnce(proxmoxPlugin)
    render(
      <MemoryRouter initialEntries={["/p/proxmox"]}>
        <LocaleProvider>
          <PluginRuntimeProvider apiOrigin="https://ops.example.com" importModule={vi.fn()}>
            <Routes>
              <Route path="/p/:pluginId/*" element={<PluginWorkspacePage />} />
            </Routes>
          </PluginRuntimeProvider>
        </LocaleProvider>
      </MemoryRouter>,
    )

    expect(await screen.findByText("Could not load workspace")).toBeInTheDocument()
    expect(screen.getByRole("alert")).toHaveTextContent("Catalog read failed")
  })

  it("renders SchemaRunbookWorkspace natively for running ui_mode:schema plugins and shows stopped notice when stopped", async () => {
    vi.mocked(listPlugins).mockResolvedValueOnce({ plugins: [schemaRunbookPlugin] })
    vi.mocked(getPlugin).mockResolvedValueOnce(schemaRunbookPlugin)
    const importModule = vi.fn()
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          plugin_id: "runbook",
          title: "Runbook Operations",
          description: "Schema-rendered ops actions",
          actions: [
            {
              id: "service.health_check",
              title: "Health Snapshot",
              risk: "safe",
              minimum_role: "viewer",
              confirm: false,
              parameters_schema: { type: "object", properties: {} },
            },
          ],
          recent_runs: [],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    )
    vi.stubGlobal("fetch", fetchMock)

    const { container, unmount } = render(
      <MemoryRouter initialEntries={["/p/runbook"]}>
        <LocaleProvider>
          <PluginRuntimeProvider apiOrigin="https://ops.example.com" importModule={importModule}>
            <Routes>
              <Route path="/p/:pluginId/*" element={<PluginWorkspacePage />} />
            </Routes>
          </PluginRuntimeProvider>
        </LocaleProvider>
      </MemoryRouter>,
    )

    expect(await screen.findByRole("heading", { name: "Runbook Operations" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Run Action" })).toBeInTheDocument()
    expect(container.querySelector('[data-rf-plugin="runbook"]')).not.toBeNull()
    expect(importModule).not.toHaveBeenCalled()
    unmount()

    const stoppedSchema = { ...schemaRunbookPlugin, state: "stopped" as const }
    vi.mocked(listPlugins).mockResolvedValueOnce({ plugins: [stoppedSchema] })
    vi.mocked(getPlugin).mockResolvedValueOnce(stoppedSchema)

    render(
      <MemoryRouter initialEntries={["/p/runbook"]}>
        <LocaleProvider>
          <PluginRuntimeProvider apiOrigin="https://ops.example.com" importModule={importModule}>
            <Routes>
              <Route path="/p/:pluginId/*" element={<PluginWorkspacePage />} />
            </Routes>
          </PluginRuntimeProvider>
        </LocaleProvider>
      </MemoryRouter>,
    )

    expect(await screen.findByText("Plugin is not running")).toBeInTheDocument()
    expect(importModule).not.toHaveBeenCalled()
  })

  it("renders DemoSchemaRunbookWorkspace in demo mode without network calls and handles demo fallbacks", async () => {
    const user = userEvent.setup()
    demoMockState.isDemo = true
    const fetchSpy = vi.fn(() => Promise.reject(new Error("Unexpected network request in demo mode")))
    vi.stubGlobal("fetch", fetchSpy)

    vi.mocked(listPlugins).mockResolvedValueOnce({ plugins: [demoOpsRunbooksPlugin, demoNonePlugin] })
    vi.mocked(getPlugin).mockResolvedValueOnce(demoOpsRunbooksPlugin)

    const { container, unmount } = render(
      <MemoryRouter initialEntries={["/p/ops_runbooks"]}>
        <LocaleProvider>
          <PluginRuntimeProvider>
            <Routes>
              <Route path="/p/:pluginId/*" element={<PluginWorkspacePage />} />
            </Routes>
          </PluginRuntimeProvider>
        </LocaleProvider>
      </MemoryRouter>,
    )

    expect(await screen.findByRole("heading", { name: "Python Operations Runbooks" })).toBeInTheDocument()
    expect(container.querySelector('[data-rf-plugin="ops_runbooks"]')).not.toBeNull()

    await user.click(screen.getByRole("button", { name: "Run Action" }))
    const output = await screen.findByTestId("runbook-output-panel")
    expect(within(output).getByText("demo-run-003")).toBeInTheDocument()
    expect(within(output).getByText(/"p95_latency_ms": 21/)).toBeInTheDocument()
    expect(fetchSpy).not.toHaveBeenCalled()
    unmount()

    // Non-schema plugin without built-in demo module shows demo notice
    vi.mocked(listPlugins).mockResolvedValueOnce({ plugins: [demoNonePlugin] })
    vi.mocked(getPlugin).mockResolvedValueOnce(demoNonePlugin)
    const noneView = render(
      <MemoryRouter initialEntries={["/p/demo"]}>
        <LocaleProvider>
          <PluginRuntimeProvider>
            <Routes>
              <Route path="/p/:pluginId/*" element={<PluginWorkspacePage />} />
            </Routes>
          </PluginRuntimeProvider>
        </LocaleProvider>
      </MemoryRouter>,
    )
    expect(await screen.findByText("Live backend required")).toBeInTheDocument()
    noneView.unmount()

    // Failed demo transport chunk surfaces load error cleanly
    demoMockState.failTransport = true
    vi.mocked(listPlugins).mockResolvedValueOnce({ plugins: [demoOpsRunbooksPlugin] })
    vi.mocked(getPlugin).mockResolvedValueOnce(demoOpsRunbooksPlugin)
    render(
      <MemoryRouter initialEntries={["/p/ops_runbooks"]}>
        <LocaleProvider>
          <PluginRuntimeProvider>
            <Routes>
              <Route path="/p/:pluginId/*" element={<PluginWorkspacePage />} />
            </Routes>
          </PluginRuntimeProvider>
        </LocaleProvider>
      </MemoryRouter>,
    )
    expect(await screen.findByText("Could not load workspace")).toBeInTheDocument()
    expect(screen.getByText("Demo transport chunk failed")).toBeInTheDocument()
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})
