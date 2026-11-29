import { cleanup, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { afterEach, describe, expect, it, vi } from "vitest"
import { getPlugin, listPlugins, runPluginAction } from "@/api/plugins"
import { LocaleProvider } from "@/i18n/LocaleProvider"
import { PluginDetailPage } from "@/pages/PluginDetailPage"
import { PluginRuntimeProvider } from "@/runtime/PluginRuntimeProvider"
import type { PluginView } from "@/types/plugin"

vi.mock("@/api/plugins", () => ({
  listPlugins: vi.fn(),
  getPlatformStatus: vi.fn(),
  getPlugin: vi.fn(),
  runPluginAction: vi.fn(),
}))

const plugin: PluginView = {
  id: "runbook",
  name: "Runbook Preview",
  version: "1.0.0",
  description: "Read-only preview",
  api_version: "v1",
  state: "running",
  available_actions: ["stop", "restart"],
  dependencies: [{ id: "demo", version: "^1.0.0", optional: false }],
  capabilities: ["runbook.preview"],
  settings_schema: { type: "object", maxItems: 10 },
  frontend: {
    category: "Examples",
    ui_mode: "none",
    nav: [],
    provides_themes: [],
    entry_url: null,
    style_url: null,
  },
  health: { status: "healthy", details: null },
}

function renderDetail(initialEntry = "/plugins/runbook") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <LocaleProvider>
        <Routes><Route path="/plugins/:pluginId" element={<PluginDetailPage />} /></Routes>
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

describe("PluginDetailPage", () => {
  it("shows diagnostic details returned by an unavailable plugin and formats booleans as badges", async () => {
    vi.mocked(getPlugin).mockResolvedValue({
      ...plugin,
      state: "error",
      available_actions: [],
      health: {
        status: "error",
        details: {
          reason: "dependency_unavailable",
          service_running: false,
          configured: true,
        },
      },
    })
    renderDetail()

    expect(await screen.findByText(/dependency_unavailable/)).toBeInTheDocument()
    expect(screen.getByText("Service running")).toBeInTheDocument()
    expect(screen.getByText("No")).toBeInTheDocument()
    expect(screen.getByText("Yes")).toBeInTheDocument()
    expect(screen.getByText(/Last checked/)).toBeInTheDocument()
  })

  it("renders only lifecycle actions authorized by the backend", async () => {
    vi.mocked(getPlugin).mockResolvedValue(plugin)
    renderDetail()

    expect(await screen.findByRole("button", { name: "Stop" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Restart" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Start" })).not.toBeInTheDocument()
  })

  it("does not invent actions for an error record", async () => {
    vi.mocked(getPlugin).mockResolvedValue({
      ...plugin,
      state: "error",
      available_actions: [],
      health: { status: "error", details: null },
    })
    renderDetail()

    expect(await screen.findByText("Runbook Preview")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Start|Stop|Restart/ })).not.toBeInTheDocument()
  })

  it("shows ConfirmActionDialog and displays backend reason when confirmed action is rejected", async () => {
    const user = userEvent.setup()
    let finishRefresh!: (value: PluginView) => void
    const refresh = new Promise<PluginView>((resolve) => {
      finishRefresh = resolve
    })
    vi.mocked(getPlugin)
      .mockResolvedValueOnce(plugin)
      .mockReturnValueOnce(refresh)
    vi.mocked(runPluginAction).mockRejectedValue({
      isAxiosError: true,
      response: { status: 409, data: { detail: "Active dependents prevent stop." } },
    })
    renderDetail()

    await user.click(await screen.findByRole("button", { name: "Stop" }))
    const dialog = await screen.findByRole("dialog")
    expect(dialog).toHaveTextContent("Sensitive")
    expect(within(dialog).queryByRole("textbox")).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole("button", { name: "Confirm" }))

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
    expect(await screen.findByRole("alert")).toHaveTextContent("Active dependents prevent stop.")

    await user.click(screen.getByRole("button", { name: "Refresh" }))
    expect(screen.getByRole("button", { name: "Refresh" })).toBeDisabled()
    expect(screen.getByRole("button", { name: "Stop" })).toBeDisabled()

    finishRefresh(plugin)
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument())
    expect(screen.getByRole("button", { name: "Stop" })).toBeEnabled()
    expect(getPlugin).toHaveBeenCalledTimes(2)
  })

  it("does not refresh or update action state after unmount", async () => {
    const user = userEvent.setup()
    let finishAction!: (value: PluginView) => void
    const action = new Promise<PluginView>((resolve) => {
      finishAction = resolve
    })
    vi.mocked(getPlugin).mockResolvedValue(plugin)
    vi.mocked(runPluginAction).mockReturnValue(action)
    const view = renderDetail()
    await user.click(await screen.findByRole("button", { name: "Restart" }))
    const dialog = await screen.findByRole("dialog")
    await user.click(within(dialog).getByRole("button", { name: "Confirm" }))
    expect(runPluginAction).toHaveBeenCalledOnce()

    view.unmount()
    finishAction(plugin)
    await action

    expect(getPlugin).toHaveBeenCalledOnce()
  })

  it("does not dispatch a lifecycle action when ConfirmActionDialog is canceled", async () => {
    const user = userEvent.setup()
    vi.mocked(getPlugin).mockResolvedValue(plugin)
    renderDetail()

    await user.click(await screen.findByRole("button", { name: "Stop" }))
    const dialog = await screen.findByRole("dialog")
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }))

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(runPluginAction).not.toHaveBeenCalled()
  })

  it("shows running dependent plugins warning banner inside ConfirmActionDialog", async () => {
    const user = userEvent.setup()
    const targetPlugin: PluginView = { ...plugin, id: "ops_audit", name: "Operations Audit", dependencies: [] }
    const dependentPlugin: PluginView = {
      ...plugin,
      id: "proxmox",
      name: "Proxmox VE",
      state: "running",
      dependencies: [{ id: "ops_audit", version: "^1.0.0", optional: true }],
    }
    const stoppedDependent: PluginView = {
      ...plugin,
      id: "stopped_client",
      name: "Stopped Client",
      state: "stopped",
      dependencies: [{ id: "ops_audit", version: "^1.0.0", optional: false }],
    }
    vi.mocked(listPlugins).mockResolvedValue({ plugins: [targetPlugin, dependentPlugin, stoppedDependent] })
    vi.mocked(getPlugin).mockResolvedValue(targetPlugin)

    render(
      <MemoryRouter initialEntries={["/plugins/ops_audit"]}>
        <LocaleProvider>
          <PluginRuntimeProvider>
            <Routes><Route path="/plugins/:pluginId" element={<PluginDetailPage />} /></Routes>
          </PluginRuntimeProvider>
        </LocaleProvider>
      </MemoryRouter>,
    )

    await user.click(await screen.findByRole("button", { name: "Stop" }))
    const dialog = await screen.findByRole("dialog")
    const warning = within(dialog).getByRole("note")
    expect(warning).toHaveTextContent("Running plugins depend on this plugin: proxmox.")
    expect(warning).not.toHaveTextContent("stopped_client")
  })

  it("renders settings_schema as an environment variables table with secret/nullable support and collapsible raw JSON", async () => {
    const user = userEvent.setup()
    vi.mocked(getPlugin).mockResolvedValue({
      ...plugin,
      id: "proxmox",
      name: "Proxmox VE",
      settings_schema: {
        type: "object",
        required: ["base_url"],
        properties: {
          base_url: {
            type: "string",
            format: "uri",
            description: "Proxmox API endpoint URL",
          },
          api_credential: {
            anyOf: [{ type: "string", format: "password", minLength: 8 }, { type: "null" }],
            default: null,
            writeOnly: true,
            description: "Authentication credential",
          },
          poll_interval: {
            type: "integer",
            default: 30,
            minimum: 5,
            maximum: 300,
          },
          mode: {
            type: "string",
            enum: ["read", "write"],
            default: "read",
          },
        },
      },
    })

    renderDetail("/plugins/proxmox")

    const table = await screen.findByTestId("settings-schema-table")
    expect(within(table).getByText("RELIAFORGE_PROXMOX_BASE_URL")).toBeInTheDocument()
    expect(within(table).getByText("Required")).toBeInTheDocument()
    expect(within(table).getByText("RELIAFORGE_PROXMOX_API_CREDENTIAL")).toBeInTheDocument()
    expect(within(table).getByText("Secret")).toBeInTheDocument()
    expect(within(table).getByText("string | null")).toBeInTheDocument()
    expect(within(table).getByText("RELIAFORGE_PROXMOX_POLL_INTERVAL")).toBeInTheDocument()
    expect(within(table).getByText("min: 5")).toBeInTheDocument()
    expect(within(table).getByText("max: 300")).toBeInTheDocument()
    expect(within(table).getByText("enum: read, write")).toBeInTheDocument()

    const toggle = screen.getByTestId("raw-schema-toggle")
    expect(toggle).toHaveTextContent("View raw JSON Schema")
    const details = toggle.closest("details")
    expect(details).not.toHaveAttribute("open")
    await user.click(toggle)
    expect(details).toHaveAttribute("open")
    expect(details).toHaveTextContent('"api_credential"')
    expect(details).toHaveTextContent('"minLength": 8')
  })

  it("handles empty settings_schema properties gracefully while keeping raw schema toggle available", async () => {
    const user = userEvent.setup()
    vi.mocked(getPlugin).mockResolvedValue(plugin)
    renderDetail()

    expect(await screen.findByText("No configurable fields declared.")).toBeInTheDocument()
    expect(screen.queryByTestId("settings-schema-table")).not.toBeInTheDocument()
    const toggle = screen.getByTestId("raw-schema-toggle")
    await user.click(toggle)
    expect(toggle.closest("details")).toHaveTextContent('"maxItems": 10')
  })

  it("links infra_overview Open workspace directly to / and shows workspace link according to ui_mode", async () => {
    vi.mocked(getPlugin).mockResolvedValueOnce({
      ...plugin,
      id: "infra_overview",
      name: "Infra Overview",
      frontend: {
        ...plugin.frontend,
        category: "Infrastructure",
        ui_mode: "esm",
        nav: [{ label: "Overview", label_zh: "总览", path: "", icon: "layers", order: 10, section: "workspace" }],
        entry_url: "/api/v1/plugins/infra_overview/ui/entry.js?v=abc",
      },
    })
    const homeView = renderDetail("/plugins/infra_overview")
    expect(await screen.findByRole("link", { name: "Open workspace" })).toHaveAttribute("href", "/")
    homeView.unmount()

    vi.mocked(getPlugin).mockResolvedValueOnce({
      ...plugin,
      dependencies: [{ id: "ops_audit", version: "^1.0.0", optional: true }],
      frontend: {
        ...plugin.frontend,
        ui_mode: "esm",
        nav: [{ label: "Runbook", label_zh: null, path: "", icon: null, order: 10, section: "workspace" }],
        entry_url: "/api/v1/plugins/runbook/ui/entry.js?v=abc",
      },
    })
    const esmView = renderDetail()
    expect(await screen.findByText("optional")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Open workspace" })).toHaveAttribute("href", "/p/runbook")
    esmView.unmount()

    vi.mocked(getPlugin).mockResolvedValueOnce({
      ...plugin,
      id: "widget_only",
      frontend: {
        ...plugin.frontend,
        ui_mode: "esm",
        nav: [],
        entry_url: "/api/v1/plugins/widget_only/ui/entry.js?v=abc",
      },
    })
    const widgetView = renderDetail("/plugins/widget_only")
    expect(await screen.findByText("Runbook Preview")).toBeInTheDocument()
    expect(screen.queryByRole("link", { name: "Open workspace" })).not.toBeInTheDocument()
    widgetView.unmount()

    vi.mocked(getPlugin).mockResolvedValueOnce({
      ...plugin,
      frontend: {
        ...plugin.frontend,
        ui_mode: "schema",
        nav: [],
        entry_url: null,
      },
    })
    const schemaView = renderDetail()
    expect(await screen.findByRole("link", { name: "Open workspace" })).toHaveAttribute("href", "/p/runbook")
    schemaView.unmount()

    vi.mocked(getPlugin).mockResolvedValueOnce({
      ...plugin,
      state: "stopped",
      frontend: {
        ...plugin.frontend,
        ui_mode: "schema",
        nav: [],
        entry_url: null,
      },
    })
    renderDetail()
    expect(await screen.findByText("Runbook Preview")).toBeInTheDocument()
    expect(screen.queryByRole("link", { name: "Open workspace" })).not.toBeInTheDocument()
  })
})
