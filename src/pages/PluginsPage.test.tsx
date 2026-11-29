import { cleanup, render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router-dom"
import { afterEach, describe, expect, it, vi } from "vitest"
import { getPlatformStatus, listPlugins } from "@/api/plugins"
import { LocaleProvider } from "@/i18n/LocaleProvider"
import { PluginsPage } from "@/pages/PluginsPage"
import type { PlatformStatusResponse, PluginView } from "@/types/plugin"

vi.mock("@/api/plugins", () => ({
  listPlugins: vi.fn(),
  getPlatformStatus: vi.fn(),
  getPlugin: vi.fn(),
  runPluginAction: vi.fn(),
}))

function makePlugin(overrides: Partial<PluginView> = {}): PluginView {
  return {
    id: "demo",
    name: "Demo",
    version: "1.0.0",
    description: "Neutral greeting",
    api_version: "v1",
    state: "running",
    available_actions: [],
    dependencies: [],
    capabilities: ["demo.greeting"],
    settings_schema: {},
    frontend: {
      category: "Examples",
      ui_mode: "none",
      nav: [],
      provides_themes: [],
      entry_url: null,
      style_url: null,
    },
    health: { status: "healthy", details: null },
    ...overrides,
  }
}

function renderPluginsPage(initialEntry = "/plugins") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <LocaleProvider>
        <PluginsPage />
      </LocaleProvider>
    </MemoryRouter>,
  )
}

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
  window.localStorage.clear()
  document.documentElement.lang = "en"
})

describe("PluginsPage", () => {
  it("renders a loading state while discovery is pending", () => {
    vi.mocked(listPlugins).mockReturnValue(new Promise(() => undefined))
    render(<MemoryRouter><PluginsPage /></MemoryRouter>)
    expect(screen.getByTestId("loading-state")).toBeInTheDocument()
  })

  it("renders the empty state when no plugins are discovered", async () => {
    vi.mocked(listPlugins).mockResolvedValue({ plugins: [] })
    render(<MemoryRouter><PluginsPage /></MemoryRouter>)
    expect(await screen.findByTestId("empty-state")).toBeInTheDocument()
  })

  it("renders an error state when discovery fails", async () => {
    vi.mocked(listPlugins).mockRejectedValue(new Error("Catalog unavailable"))
    render(<MemoryRouter><PluginsPage /></MemoryRouter>)
    expect(await screen.findByTestId("error-state")).toHaveTextContent("Catalog unavailable")
  })

  it("renders demo and runbook from the API without a static route registry and omits summary bar when status rejects", async () => {
    const demo = makePlugin()
    const runbook = makePlugin({
      id: "runbook",
      name: "Runbook Preview",
      description: "Read-only preview",
      dependencies: [{ id: "demo", version: "^1.0.0", optional: false }],
      capabilities: ["runbook.preview"],
      available_actions: ["stop", "restart"],
    })
    vi.mocked(listPlugins).mockResolvedValue({ plugins: [demo, runbook] })
    vi.mocked(getPlatformStatus).mockRejectedValue(new Error("Status unavailable"))
    render(<MemoryRouter><PluginsPage /></MemoryRouter>)

    expect(await screen.findByText("Demo")).toBeInTheDocument()
    expect(screen.getByText("Runbook Preview")).toBeInTheDocument()
    expect(screen.getByText("runbook.preview")).toBeInTheDocument()
    expect(screen.getByTestId("plugin-list")).toHaveTextContent("Status")
    expect(screen.queryByTestId("platform-runtime-summary")).not.toBeInTheDocument()
    const links = screen.getAllByRole("link", { name: /^Inspect / })
    expect(links[0]).toHaveAttribute("href", "/plugins/demo")
    expect(links[1]).toHaveAttribute("href", "/plugins/runbook")
  })

  it("renders platform runtime summary bar with effective attention count and refreshes status", async () => {
    const user = userEvent.setup()
    const healthy = makePlugin({ id: "core", name: "Core Service" })
    const unconfigured = makePlugin({
      id: "proxmox",
      name: "Proxmox VE",
      health: { status: "degraded", details: { configured: false } },
    })
    const realDegraded = makePlugin({
      id: "edge_health",
      name: "Edge Health",
      health: { status: "degraded", details: { configured: true } },
    })
    const status: PlatformStatusResponse = {
      status: "degraded",
      version: "0.2.0",
      plugins: { total: 4, running: 3, degraded: 2, stopped: 1, error: 0 },
    }
    vi.mocked(listPlugins).mockResolvedValue({ plugins: [healthy, unconfigured, realDegraded] })
    vi.mocked(getPlatformStatus).mockResolvedValue(status)

    renderPluginsPage()

    const summary = await screen.findByTestId("platform-runtime-summary")
    expect(summary).toHaveTextContent("v0.2.0")
    expect(summary).toHaveTextContent("Degraded")
    expect(summary).toHaveTextContent("Total4")
    expect(summary).toHaveTextContent("Running3")
    expect(summary).toHaveTextContent("Stopped1")
    // Unconfigured optional plugin is discounted from Needs attention (2 - 1 = 1)
    expect(summary).toHaveTextContent("Needs attention1")

    await user.click(screen.getByRole("button", { name: "Refresh" }))
    expect(listPlugins).toHaveBeenCalledTimes(2)
    expect(getPlatformStatus).toHaveBeenCalledTimes(2)
  })

  it("filters plugins via search input and status filter pills", async () => {
    const user = userEvent.setup()
    const healthy = makePlugin({
      id: "infra_overview",
      name: "Infra Overview",
      capabilities: ["infra_overview.topology"],
      frontend: {
        category: "Infrastructure",
        ui_mode: "esm",
        nav: [{ label: "Overview", label_zh: "总览", path: "", icon: "layers", order: 10, section: "workspace" }],
        provides_themes: [],
        entry_url: "/api/v1/plugins/infra_overview/ui/entry.js?v=1",
        style_url: null,
      },
    })
    const unconfigured = makePlugin({
      id: "proxmox",
      name: "Proxmox VE",
      capabilities: [],
      health: { status: "degraded", details: { configured: false } },
    })
    const failing = makePlugin({
      id: "broken_probe",
      name: "Broken Probe",
      state: "error",
      capabilities: ["probe.run"],
      health: { status: "error", details: { reason: "timeout" } },
    })
    vi.mocked(listPlugins).mockResolvedValue({ plugins: [healthy, unconfigured, failing] })

    renderPluginsPage()
    await screen.findByText("Infra Overview")

    await user.click(screen.getByRole("button", { name: /Unconfigured/ }))
    expect(screen.getByText("Proxmox VE")).toBeInTheDocument()
    expect(screen.queryByText("Infra Overview")).not.toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: /Needs attention/ }))
    expect(screen.getByText("Broken Probe")).toBeInTheDocument()
    expect(screen.queryByText("Proxmox VE")).not.toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: /Healthy/ }))
    expect(screen.getByText("Infra Overview")).toBeInTheDocument()
    expect(screen.queryByText("Broken Probe")).not.toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: /^All/ }))
    const search = screen.getByRole("textbox", { name: "Search plugins" })
    await user.type(search, "probe.run")
    expect(screen.getByText("Broken Probe")).toBeInTheDocument()
    expect(screen.queryByText("Infra Overview")).not.toBeInTheDocument()

    await user.clear(search)
    await user.type(search, "nonexistent_plugin")
    expect(screen.getByText("No plugins match the current filter")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Reset filters" }))
    expect(screen.getByText("Infra Overview")).toBeInTheDocument()
    expect(screen.getByText("Proxmox VE")).toBeInTheDocument()
  })

  it("renders health status, unconfigured indicator, hidden empty capabilities label, and workspace links cleanly", async () => {
    const infraOverview = makePlugin({
      id: "infra_overview",
      name: "Infra Overview",
      capabilities: [],
      frontend: {
        category: "Infrastructure",
        ui_mode: "esm",
        nav: [{ label: "Overview", label_zh: "总览", path: "", icon: "layers", order: 10, section: "workspace" }],
        provides_themes: [],
        entry_url: "/api/v1/plugins/infra_overview/ui/entry.js?v=1",
        style_url: null,
      },
    })
    const opsRunbooks = makePlugin({
      id: "ops_runbooks",
      name: "Python Runbooks",
      capabilities: ["runbooks.schema"],
      frontend: {
        category: "Operations",
        ui_mode: "schema",
        nav: [{ label: "Runbooks", label_zh: "运维手册", path: "", icon: "terminal", order: 20, section: "operations" }],
        provides_themes: [],
        entry_url: null,
        style_url: null,
      },
      health: { status: "degraded", details: { configured: false } },
    })
    const stoppedPlugin = makePlugin({
      id: "stopped_plugin",
      name: "Stopped Plugin",
      state: "stopped",
      capabilities: [],
      health: { status: "stopped", details: null },
    })
    vi.mocked(listPlugins).mockResolvedValue({ plugins: [infraOverview, opsRunbooks, stoppedPlugin] })

    renderPluginsPage("/plugins?lang=zh")

    const cards = await screen.findAllByTestId("plugin-card")
    expect(cards).toHaveLength(3)

    // infra_overview: Open workspace points to "/", empty capabilities hides mobile label
    expect(within(cards[0]).getByRole("link", { name: "打开工作台" })).toHaveAttribute("href", "/")
    expect(within(cards[0]).getByRole("link", { name: "查看 Infra Overview" })).toHaveAttribute(
      "href",
      "/plugins/infra_overview",
    )
    expect(within(cards[0]).getByText("健康")).toBeInTheDocument()
    expect(within(cards[0]).queryByText("共享服务")).not.toBeInTheDocument()

    // ops_runbooks: Open workspace points to "/p/ops_runbooks" and shows Not configured (未配置)
    expect(within(cards[1]).getByRole("link", { name: "打开工作台" })).toHaveAttribute("href", "/p/ops_runbooks")
    expect(within(cards[1]).getByText("未配置")).toBeInTheDocument()
    expect(within(cards[1]).getByText("共享服务")).toBeInTheDocument()

    // stopped plugin: no Open workspace link and no health indicator when not running
    expect(within(cards[2]).queryByRole("link", { name: "打开工作台" })).not.toBeInTheDocument()
    expect(within(cards[2]).getByText("已停止")).toBeInTheDocument()
  })
})
