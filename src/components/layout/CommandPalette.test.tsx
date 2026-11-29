import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useState } from "react"
import { MemoryRouter, useLocation } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { listPlugins } from "@/api/plugins"
import { CommandPalette } from "@/components/layout/CommandPalette"
import {
  clearPaletteAssetCache,
  fetchPaletteAssets,
  localizeCatalogCategory,
} from "@/components/layout/commandPaletteAssets"
import { LocaleProvider } from "@/i18n/LocaleProvider"
import { PluginRuntimeProvider, type PluginRuntimeProviderProps } from "@/runtime/PluginRuntimeProvider"
import { ThemeProvider } from "@/theme/ThemeProvider"
import { THEME_STORAGE_KEY } from "@/theme/theme"
import type { PluginView } from "@/types/plugin"

vi.mock("@/api/plugins", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/plugins")>()
  return { ...actual, listPlugins: vi.fn() }
})

const SAMPLE_PLUGINS: PluginView[] = [
  {
    id: "infra_overview",
    name: "Infra Overview",
    version: "1.0.0",
    description: "Unified infrastructure overview",
    api_version: "v1",
    state: "running",
    available_actions: [],
    dependencies: [],
    capabilities: ["overview.summary"],
    settings_schema: {},
    frontend: {
      category: "Infrastructure",
      ui_mode: "esm",
      nav: [{ label: "Overview", label_zh: "基础设施总览", path: "", icon: "layers", order: 10, section: "workspace" }],
      provides_themes: [],
      entry_url: "/api/v1/plugins/infra_overview/ui/entry.js?v=1",
      style_url: null,
    },
    health: { status: "healthy", details: null },
  },
  {
    id: "kubernetes",
    name: "Kubernetes",
    version: "1.0.0",
    description: "Cluster workloads and pods",
    api_version: "v1",
    state: "running",
    available_actions: [],
    dependencies: [],
    capabilities: ["k8s.pods.read", "k8s.logs.stream"],
    settings_schema: {},
    frontend: {
      category: "Infrastructure",
      ui_mode: "esm",
      nav: [
        { label: "Kubernetes", label_zh: "Kubernetes 集群", path: "", icon: "boxes", order: 20, section: "workspace" },
        { label: "Pods", label_zh: "容器组", path: "pods", icon: "cpu", order: 21, section: "workspace" },
      ],
      provides_themes: [],
      entry_url: "/api/v1/plugins/kubernetes/ui/entry.js?v=1",
      style_url: null,
    },
    health: { status: "degraded", details: null },
  },
  {
    id: "ops_audit",
    name: "Ops Audit",
    version: "1.0.0",
    description: "Operation audit log history",
    api_version: "v1",
    state: "stopped",
    available_actions: [],
    dependencies: [],
    capabilities: ["ops.audit.write"],
    settings_schema: {},
    frontend: {
      category: "Operations",
      ui_mode: "esm",
      nav: [{ label: "Audit Trail", label_zh: "操作审计", path: "", icon: "scroll-text", order: 50, section: "operations" }],
      provides_themes: [],
      entry_url: null,
      style_url: null,
    },
    health: { status: "stopped", details: null },
  },
  {
    id: "runbook",
    name: "Runbook Runner",
    version: "1.0.0",
    description: "Deterministic, read-only runbook operations",
    api_version: "v1",
    state: "running",
    available_actions: [],
    dependencies: [],
    capabilities: ["runbook.execute"],
    settings_schema: {},
    frontend: {
      category: "Operations",
      ui_mode: "esm",
      nav: [],
      provides_themes: [],
      entry_url: "/api/v1/plugins/runbook/ui/entry.js?v=1",
      style_url: null,
    },
    health: { status: "healthy", details: null },
  },
  {
    id: "broken_exporter",
    name: "Broken Exporter",
    version: "1.0.0",
    description: "Telemetry collector",
    api_version: "v1",
    state: "error",
    available_actions: [],
    dependencies: [],
    capabilities: [],
    settings_schema: {},
    frontend: {
      category: "Telemetry",
      ui_mode: "none",
      nav: [{ label: "Exporter", label_zh: "指标导出器", path: "", icon: "activity", order: 60, section: "operations" }],
      provides_themes: [],
      entry_url: null,
      style_url: null,
    },
    health: { status: "error", details: null },
  },
]

const LIVE_SNAPSHOT = {
  attention_items: [
    {
      id: "alert-kube-job",
      source: "observability",
      severity: "danger",
      kind: "KubeJobFailed",
      target: "KubeJobFailed",
      detail: "cronjob/nightly-sync failed",
      route: "/p/observability",
    },
    {
      id: "k8s-pod-crash",
      source: "kubernetes",
      severity: "warning",
      kind: "pod_restarts",
      target: "apps/worker-0",
      detail: "3 restarts",
      route: "/p/kubernetes?tab=pods&ns=apps&q=worker-0",
    },
    {
      id: "edge-cert",
      source: "edge_health",
      severity: "warning",
      kind: "tls_expiring",
      target: "edge.example.com TLS",
      detail: "expires in 9d",
      route: "/p/edge_health",
    },
    {
      id: "backup-rpo",
      source: "storage_backup",
      severity: "warning",
      kind: "backup_stale",
      target: "offsite-media-sync",
      detail: "54h since last backup",
      route: "/p/storage_backup",
    },
  ],
  topology: [
    {
      host: "pve-node-01",
      status: "online",
      cpu_ratio: 0.22,
      mem_ratio: 0.45,
      guests: [
        {
          vmid: 102,
          kind: "qemu",
          name: "k8s-worker-01",
          status: "running",
          k8s_node: "k8s-worker-01",
          k8s_node_detail: {
            name: "k8s-worker-01",
            ready: true,
            pods_running: 14,
            pods_total: 20,
          },
        },
        {
          vmid: 104,
          kind: "qemu",
          name: "qbittorrent",
          status: "running",
        },
        {
          vmid: 105,
          kind: "qemu",
          name: "fnos",
          status: "running",
        },
      ],
    },
  ],
  catalog: [
    {
      id: "mower",
      name: "Mower",
      category: "Automation",
      status: "healthy",
      summary: "1/1 Ready",
      workload_ref: "Deployment/apps/mower",
      proxmox_vmid: null,
      links: [{ label: "Web UI", href: "https://mower.example.com" }],
    },
    {
      id: "ha",
      name: "Home Assistant",
      category: "Home",
      status: "healthy",
      summary: "VM 106 · running",
      workload_ref: null,
      proxmox_vmid: 106,
      links: [{ label: "Dashboard", href: "https://ha.example.com" }],
    },
    {
      id: "bd2-webshop-api",
      name: "Webshop API",
      category: "Core Services",
      status: "healthy",
      summary: "2/2 Ready",
      workload_ref: "Deployment/prod/webshop-api",
      proxmox_vmid: null,
      links: [{ label: "API Docs", href: "https://webshop-api.example.com/docs" }],
    },
    {
      id: "nas-ui",
      name: "NAS Console",
      category: "Storage",
      status: "healthy",
      summary: "LXC 108 · running",
      workload_ref: null,
      proxmox_vmid: 108,
      links: [{ label: "Console", href: "https://nas-ui.example.com" }],
    },
    {
      id: "media-downloader",
      name: "Media Downloader",
      category: "Media",
      status: "healthy",
      summary: "1/1 Ready",
      workload_ref: "Deployment/media/media-downloader",
      proxmox_vmid: null,
      links: [{ label: "Open", href: "https://media-downloader.example.com" }],
    },
  ],
}

function LocationDisplay() {
  const location = useLocation()
  return <output data-testid="current-location">{`${location.pathname}${location.search}`}</output>
}

function ControlledPaletteHarness({
  initialOpen = false,
}: {
  initialOpen?: boolean
}) {
  const [open, setOpen] = useState(initialOpen)
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Open palette
      </button>
      <LocationDisplay />
      <CommandPalette open={open} onOpenChange={setOpen} />
    </div>
  )
}

type ModuleImporter = NonNullable<PluginRuntimeProviderProps["importModule"]>

function defaultImportModule(): ModuleImporter {
  return vi.fn().mockResolvedValue({
    default: {
      apiVersion: "v1",
      id: "infra_overview",
      routes: [{ path: "", element: () => <p>Home</p> }],
    },
  })
}

function renderPalette(
  initialEntry = "/",
  initialOpen = false,
  plugins: PluginView[] = SAMPLE_PLUGINS,
  importModule: ModuleImporter = defaultImportModule(),
) {
  vi.mocked(listPlugins).mockResolvedValue({ plugins })

  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <ThemeProvider>
        <LocaleProvider>
          <PluginRuntimeProvider apiOrigin="https://ops.example.com" importModule={importModule}>
            <ControlledPaletteHarness initialOpen={initialOpen} />
          </PluginRuntimeProvider>
        </LocaleProvider>
      </ThemeProvider>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ attention_items: [], topology: [], catalog: [] }),
    }),
  )
})

afterEach(() => {
  cleanup()
  clearPaletteAssetCache()
  vi.resetAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  window.localStorage.clear()
  document.documentElement.lang = "en"
  document.documentElement.classList.remove("dark")
  document.documentElement.removeAttribute("data-theme")
  document.body.style.overflow = ""
})

describe("CommandPalette", () => {
  it("opens and toggles with Ctrl+K and Cmd+K while ignoring Alt+K and defaultPrevented", async () => {
    renderPalette("/", false, [])

    expect(screen.queryByTestId("command-palette")).not.toBeInTheDocument()

    fireEvent.keyDown(window, { key: "k", ctrlKey: true, altKey: true })
    expect(screen.queryByTestId("command-palette")).not.toBeInTheDocument()

    const preventedEvent = new KeyboardEvent("keydown", {
      key: "k",
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    })
    preventedEvent.preventDefault()
    window.dispatchEvent(preventedEvent)
    expect(screen.queryByTestId("command-palette")).not.toBeInTheDocument()

    fireEvent.keyDown(window, { key: "k", ctrlKey: true })
    expect(await screen.findByTestId("command-palette")).toBeInTheDocument()
    expect(screen.getByRole("combobox")).toHaveFocus()

    fireEvent.keyDown(window, { key: "k", ctrlKey: true })
    expect(screen.queryByTestId("command-palette")).not.toBeInTheDocument()

    fireEvent.keyDown(window, { key: "k", metaKey: true })
    expect(await screen.findByTestId("command-palette")).toBeInTheDocument()

    fireEvent.keyDown(window, { key: "K", metaKey: true })
    expect(screen.queryByTestId("command-palette")).not.toBeInTheDocument()
  })

  it("lists workspaces ahead of pages, sorts by section priority then order, and includes theme commands", async () => {
    const customPlugins: PluginView[] = [
      ...SAMPLE_PLUGINS.slice(0, 2),
      {
        ...SAMPLE_PLUGINS[2],
        frontend: {
          ...SAMPLE_PLUGINS[2].frontend,
          nav: [{ label: "Audit Trail", label_zh: "操作审计", path: "", icon: "scroll-text", order: 5, section: "operations" }],
        },
      },
      ...SAMPLE_PLUGINS.slice(3),
    ]
    renderPalette("/plugins?tab=all", true, customPlugins)

    const dialog = await screen.findByTestId("command-palette")
    expect(dialog).toHaveAttribute("role", "dialog")
    expect(dialog).toHaveAttribute("aria-modal", "true")
    expect(dialog).toHaveAttribute("data-rf-overlay", "true")
    expect(dialog.parentElement?.parentElement).toBe(document.body)

    const listbox = screen.getByRole("listbox")
    const platformOption = await within(listbox).findByRole("option", { name: /^Platform\b/i })
    const overviewWorkspace = within(listbox).getByRole("option", { name: /^Overview\b/i })
    const kubernetesWorkspace = within(listbox).getByRole("option", { name: /^Kubernetes\b/i })
    const auditWorkspace = within(listbox).getByRole("option", { name: /^Audit Trail\b/i })

    expect(
      Boolean(overviewWorkspace.compareDocumentPosition(platformOption) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true)
    expect(
      Boolean(kubernetesWorkspace.compareDocumentPosition(auditWorkspace) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true)

    expect(within(listbox).getByRole("option", { name: /^Plugins\b/i })).toBeInTheDocument()
    expect(within(listbox).getByRole("option", { name: /^About\b/i })).toBeInTheDocument()
    expect(within(listbox).getByRole("option", { name: /^Pods\b/i })).toBeInTheDocument()
    expect(within(listbox).getByRole("option", { name: /^Runbook Runner\b/i })).toBeInTheDocument()
    expect(within(listbox).getByRole("option", { name: /^Inspect Kubernetes\b/i })).toBeInTheDocument()
    expect(within(listbox).getByRole("option", { name: /^Refresh plugins\b/i })).toBeInTheDocument()
    expect(within(listbox).getByRole("option", { name: /^Switch to 中文/i })).toBeInTheDocument()
    expect(within(listbox).getByRole("option", { name: /^Switch to Dark theme/i })).toBeInTheDocument()
    expect(within(listbox).getByRole("option", { name: /^Switch to Light theme/i })).toBeInTheDocument()
    expect(within(listbox).getByRole("option", { name: /^Follow system theme/i })).toBeInTheDocument()

    expect(dialog.querySelector('[data-status="degraded"]')).toBeInTheDocument()
    expect(dialog.querySelector('[data-status="stopped"]')).toBeInTheDocument()
    expect(dialog.querySelector('[data-status="error"]')).toBeInTheDocument()
  })

  it("uses zero-false-positive word/prefix/substring search without scattered subsequence matches", async () => {
    const user = userEvent.setup()
    renderPalette("/", true)

    await screen.findByRole("option", { name: /Inspect Kubernetes/i })
    const input = screen.getByRole("combobox")

    await user.type(input, "k8s.logs.stream")
    expect(screen.getByRole("option", { name: /Inspect Kubernetes/i })).toBeInTheDocument()
    expect(screen.queryByRole("option", { name: /About/i })).not.toBeInTheDocument()

    await user.clear(input)
    await user.type(input, "容器组")
    expect(screen.getByRole("option", { name: /Pods/i })).toBeInTheDocument()

    await user.clear(input)
    await user.type(input, "audit inspect")
    expect(screen.getByRole("option", { name: /Inspect Ops Audit/i })).toBeInTheDocument()

    await user.clear(input)
    await user.type(input, "plugins")
    const rankedPlugins = screen.getAllByRole("option")
    expect(rankedPlugins[0]).toHaveTextContent("Plugins")

    for (const unmatched of ["fnos", "pve", "kbrs", "zzzz_no_match"]) {
      await user.clear(input)
      await user.type(input, unmatched)
      expect(screen.getByTestId("command-palette-empty")).toHaveTextContent("No matching commands")
      expect(screen.queryAllByRole("option")).toHaveLength(0)
    }

    await user.clear(input)
    await user.type(input, "dark")
    const darkMatches = screen.getAllByRole("option")
    expect(darkMatches).toHaveLength(1)
    expect(darkMatches[0]).toHaveTextContent("Switch to Dark theme")
    expect(screen.queryByRole("option", { name: /Runbook Runner/i })).not.toBeInTheDocument()
  })

  it("supports Home/End/hover navigation, stops Escape propagation, and executes routes cleanly", async () => {
    const user = userEvent.setup()
    const windowEscapeListener = vi.fn()
    window.addEventListener("keydown", windowEscapeListener)

    try {
      renderPalette("/", false)

      const opener = screen.getByRole("button", { name: "Open palette" })
      opener.focus()
      await user.click(opener)

      const input = await screen.findByRole("combobox")
      await screen.findByRole("option", { name: /Inspect Kubernetes/i })

      const options = screen.getAllByRole("option")
      expect(options[0]).toHaveAttribute("aria-selected", "true")
      expect(input).toHaveAttribute("aria-activedescendant", options[0].id)

      await user.keyboard("{ArrowUp}")
      expect(options[options.length - 1]).toHaveAttribute("aria-selected", "true")

      await user.keyboard("{Home}")
      expect(options[0]).toHaveAttribute("aria-selected", "true")

      await user.keyboard("{End}")
      expect(options[options.length - 1]).toHaveAttribute("aria-selected", "true")

      await user.keyboard("{ArrowDown}")
      expect(options[0]).toHaveAttribute("aria-selected", "true")

      await user.hover(options[2])
      expect(options[2]).toHaveAttribute("aria-selected", "true")

      await user.keyboard("{ArrowUp}")
      expect(options[1]).toHaveAttribute("aria-selected", "true")

      await user.keyboard("{Enter}")
      expect(screen.queryByTestId("command-palette")).not.toBeInTheDocument()
      expect(screen.getByTestId("current-location")).toHaveTextContent("/p/kubernetes")

      await user.click(opener)
      await screen.findByRole("combobox")
      windowEscapeListener.mockClear()
      await user.keyboard("{Escape}")
      expect(screen.queryByTestId("command-palette")).not.toBeInTheDocument()
      expect(windowEscapeListener).not.toHaveBeenCalled()
      await waitFor(() => expect(opener).toHaveFocus())

      await user.click(opener)
      const backdrop = await screen.findByTestId("command-palette-backdrop")
      await user.click(backdrop)
      expect(screen.queryByTestId("command-palette")).not.toBeInTheDocument()
      await waitFor(() => expect(opener).toHaveFocus())
    } finally {
      window.removeEventListener("keydown", windowEscapeListener)
    }
  })

  it("maps Overview to / when no home workspace plugin is active and navigates nav-less plugins to /p/<id>", async () => {
    const user = userEvent.setup()
    renderPalette("/about", true, SAMPLE_PLUGINS.filter((p) => p.id !== "infra_overview"))

    expect(await screen.findByRole("option", { name: /^Overview\b/i })).toBeInTheDocument()
    const runbookOption = await screen.findByRole("option", { name: /^Runbook Runner\b/i })
    await user.click(runbookOption)
    expect(screen.getByTestId("current-location")).toHaveTextContent("/p/runbook")
  })

  it("invokes runtime.refresh() on Refresh plugins and preserves pathname on locale switch", async () => {
    const user = userEvent.setup()
    renderPalette("/plugins/kubernetes?tab=health", true)

    await screen.findByRole("option", { name: /Refresh plugins/i })
    expect(vi.mocked(listPlugins)).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole("option", { name: /Refresh plugins/i }))
    expect(screen.queryByTestId("command-palette")).not.toBeInTheDocument()
    await waitFor(() => expect(vi.mocked(listPlugins)).toHaveBeenCalledTimes(2))

    fireEvent.keyDown(window, { key: "k", ctrlKey: true })
    const switchOption = await screen.findByRole("option", { name: /Switch to 中文/i })
    await user.click(switchOption)
    expect(screen.getByTestId("current-location")).toHaveTextContent("/plugins/kubernetes?tab=health&lang=zh")
  })

  it("switches theme via Dark, Light, and System commands and updates localStorage and documentElement", async () => {
    const user = userEvent.setup()
    renderPalette("/", false, [])

    const opener = screen.getByRole("button", { name: "Open palette" })

    await user.click(opener)
    await user.type(await screen.findByRole("combobox"), "dark")
    await user.click(screen.getByRole("option", { name: /Switch to Dark theme/i }))
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark")
    expect(document.documentElement).toHaveClass("dark")
    expect(document.documentElement).toHaveAttribute("data-theme", "dark")

    await user.click(opener)
    await user.type(await screen.findByRole("combobox"), "light")
    await user.click(screen.getByRole("option", { name: /Switch to Light theme/i }))
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("light")
    expect(document.documentElement).not.toHaveClass("dark")
    expect(document.documentElement).toHaveAttribute("data-theme", "light")

    await user.click(opener)
    await user.type(await screen.findByRole("combobox"), "system")
    await user.click(screen.getByRole("option", { name: /Follow system theme/i }))
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("system")
    expect(document.documentElement).not.toHaveAttribute("data-theme")
  })

  it("localizes Inspect rows and nav-less workspaces with loadedPlugins[id].meta and marks unconfigured plugins cleanly", async () => {
    const user = userEvent.setup()
    const optionalPlugin: PluginView = {
      id: "edge_health",
      name: "Edge Health",
      version: "1.0.0",
      description: "Monitors HTTP endpoints",
      api_version: "v1",
      state: "running",
      available_actions: [],
      dependencies: [],
      capabilities: ["edge.check"],
      settings_schema: {},
      frontend: {
        category: "Observability",
        ui_mode: "esm",
        nav: [{ label: "Edge Health", label_zh: "边缘拨测", path: "", icon: "globe", order: 30, section: "workspace" }],
        provides_themes: [],
        entry_url: "/api/v1/plugins/edge_health/ui/entry.js?v=1",
        style_url: null,
      },
      health: { status: "degraded", details: { configured: false } },
    }
    const importModule: ModuleImporter = vi.fn(async (url: string) => {
      if (url.includes("/runbook/")) {
        return {
          default: {
            apiVersion: "v1",
            id: "runbook",
            meta: {
              name: "Runbook Runner",
              nameZh: "运维手册执行器",
              description: "Deterministic runbook operations",
              descriptionZh: "确定性运维手册执行器",
            },
            routes: [{ path: "", element: () => <p>Runbook</p> }],
          },
        }
      }
      if (url.includes("/edge_health/")) {
        return {
          default: {
            apiVersion: "v1",
            id: "edge_health",
            meta: {
              name: "Edge Health",
              nameZh: "边缘健康拨测",
            },
            routes: [{ path: "", element: () => <p>Edge</p> }],
          },
        }
      }
      return {
        default: {
          apiVersion: "v1",
          id: "infra_overview",
          meta: { name: "Infra Overview", nameZh: "基础设施总览" },
          routes: [{ path: "", element: () => <p>Home</p> }],
        },
      }
    })

    renderPalette("/?lang=zh", true, [...SAMPLE_PLUGINS, optionalPlugin], importModule)

    const dialog = await screen.findByTestId("command-palette")
    expect(dialog).toHaveAttribute("aria-label", "命令面板")

    expect(await screen.findByRole("option", { name: /^查看 运维手册执行器/i })).toBeInTheDocument()
    expect(screen.getByRole("option", { name: /^查看 边缘健康拨测/i })).toBeInTheDocument()
    expect(screen.getByRole("option", { name: /^查看 基础设施总览/i })).toBeInTheDocument()
    expect(screen.getByRole("option", { name: /^运维手册执行器/i })).toBeInTheDocument()
    expect(screen.getByRole("option", { name: /^基础设施总览/i })).toBeInTheDocument()
    expect(screen.getByRole("option", { name: /^容器组/i })).toBeInTheDocument()
    expect(screen.getByRole("option", { name: /^刷新插件状态/i })).toBeInTheDocument()
    expect(screen.getByRole("option", { name: /^Switch to English/i })).toBeInTheDocument()

    const edgeWorkspace = screen.getByRole("option", { name: /^边缘拨测/i })
    expect(edgeWorkspace.querySelector('[data-status="unconfigured"]')).toBeInTheDocument()
    expect(edgeWorkspace).toHaveTextContent("未配置")

    await user.type(screen.getByRole("combobox"), "不存在的命令")
    expect(screen.getByTestId("command-palette-empty")).toHaveTextContent("没有匹配项")
  })

  it("fetches and caches live infra_overview assets, searches guests/nodes/services/alerts, and routes directly", async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => LIVE_SNAPSHOT,
    })
    vi.stubGlobal("fetch", fetchMock)

    renderPalette("/", false)
    const opener = screen.getByRole("button", { name: "Open palette" })

    await user.click(opener)
    await screen.findByRole("option", { name: /KubeJobFailed/i })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/plugins/infra_overview/snapshot",
      expect.objectContaining({
        credentials: "same-origin",
        headers: { Accept: "application/json" },
      }),
    )

    // Default empty view shows at most 3 attention items and hides topology/catalog until searched
    expect(screen.getByRole("option", { name: /apps\/worker-0/i })).toBeInTheDocument()
    expect(screen.getByRole("option", { name: /edge\.example\.com TLS/i })).toBeInTheDocument()
    expect(screen.queryByRole("option", { name: /offsite-media-sync/i })).not.toBeInTheDocument()
    expect(screen.queryByRole("option", { name: /104 · qbittorrent/i })).not.toBeInTheDocument()

    const input = screen.getByRole("combobox")

    // Reopen within 30s TTL: cache hit, no extra fetch
    await user.keyboard("{Escape}")
    await user.click(opener)
    await screen.findByRole("option", { name: /KubeJobFailed/i })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    const cases: Array<{ query: string; optionName: RegExp; expectedRoute: string }> = [
      { query: "104", optionName: /104 · qbittorrent/i, expectedRoute: "/p/proxmox?vmid=104" },
      { query: "qbittorrent", optionName: /104 · qbittorrent/i, expectedRoute: "/p/proxmox?vmid=104" },
      { query: "fnos", optionName: /105 · fnos/i, expectedRoute: "/p/proxmox?vmid=105" },
      { query: "k8s-worker-01", optionName: /^k8s-worker-01\b/i, expectedRoute: "/p/kubernetes?tab=nodes&q=k8s-worker-01" },
      { query: "mower", optionName: /^Mower\b/i, expectedRoute: "/p/kubernetes?ns=apps&q=mower" },
      { query: "ha.example.com", optionName: /^Home Assistant\b/i, expectedRoute: "/p/proxmox?vmid=106" },
      { query: "KubeJobFailed", optionName: /^KubeJobFailed\b/i, expectedRoute: "/p/observability?tab=alerts" },
      { query: "bd2-webshop-api", optionName: /^Webshop API\b/i, expectedRoute: "/p/kubernetes?ns=prod&q=webshop-api" },
      { query: "nas-ui", optionName: /^NAS Console\b/i, expectedRoute: "/p/proxmox?vmid=108" },
      { query: "media-downloader", optionName: /^Media Downloader\b/i, expectedRoute: "/p/kubernetes?ns=media&q=media-downloader" },
    ]

    for (const testCase of cases) {
      await user.clear(screen.getByRole("combobox"))
      await user.type(screen.getByRole("combobox"), testCase.query)
      const option = await screen.findByRole("option", { name: testCase.optionName })
      await user.click(option)
      expect(screen.getByTestId("current-location")).toHaveTextContent(testCase.expectedRoute)
      await user.click(opener)
    }

    // 4th attention item is hidden in empty view but searchable
    await user.type(screen.getByRole("combobox"), "offsite-media-sync")
    expect(await screen.findByRole("option", { name: /offsite-media-sync/i })).toBeInTheDocument()

    expect(input.isConnected).toBe(false)
  })

  it("skips snapshot fetch when infra_overview is not running, expires cache after 30s, and falls back silently on HTTP/network failures", async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new Error("network down")).mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => ({}),
    })
    vi.stubGlobal("fetch", fetchMock)

    renderPalette("/", true, SAMPLE_PLUGINS.filter((p) => p.id !== "infra_overview"))
    await screen.findByRole("option", { name: /^Overview\b/i })
    expect(fetchMock).not.toHaveBeenCalled()

    cleanup()
    clearPaletteAssetCache()

    renderPalette("/", true, SAMPLE_PLUGINS)
    await screen.findByRole("option", { name: /^Platform\b/i })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    cleanup()
    clearPaletteAssetCache()

    renderPalette("/", true, SAMPLE_PLUGINS)
    await screen.findByRole("option", { name: /^Platform\b/i })
    expect(fetchMock).toHaveBeenCalledTimes(2)

    const nowSpy = vi.spyOn(Date, "now").mockReturnValue(1_000_000)
    fetchMock.mockResolvedValue({ ok: true, json: async () => LIVE_SNAPSHOT })
    await fetchPaletteAssets({ isDemo: false, hasInfraOverview: true })
    expect(fetchMock).toHaveBeenCalledTimes(3)

    nowSpy.mockReturnValue(1_029_999)
    await fetchPaletteAssets({ isDemo: false, hasInfraOverview: true })
    expect(fetchMock).toHaveBeenCalledTimes(3)

    nowSpy.mockReturnValue(1_030_000)
    await fetchPaletteAssets({ isDemo: false, hasInfraOverview: true })
    expect(fetchMock).toHaveBeenCalledTimes(4)
  })

  it("provides demo assets matching demoOverview without network calls when isDemo is true", async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)

    const demoSnapshot = await fetchPaletteAssets({ isDemo: true, hasInfraOverview: false })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(demoSnapshot.topology[0]?.guests.map((g) => g.vmid)).toEqual([101, 102, 103, 201, 202])
    expect(demoSnapshot.topology[0]?.guests.filter((g) => g.k8s_node_detail).map((g) => g.k8s_node)).toEqual([
      "k8s-node-01",
      "k8s-node-02",
    ])
    expect(demoSnapshot.catalog.map((c) => c.name)).toEqual([
      "Payments API",
      "Checkout Worker",
      "Ledger Sync",
      "Ingress Gateway",
      "Grafana",
      "Artifact Cache",
    ])
    expect(demoSnapshot.attention_items.map((a) => a.target)).toEqual([
      "checkout-worker Pod OOMKilled",
      "api.example.com TLS cert expires in 14d",
      "offsite-restic-media backup stale 52h",
      "checkout-worker OutOfSync manifest diff",
    ])
  })

  it("localizes catalog categories in ZH mode while keeping EN and ZH category keywords searchable", async () => {
    expect(localizeCatalogCategory("Infrastructure", "zh")).toBe("基础设施")
    expect(localizeCatalogCategory("infrastructure", "zh-CN")).toBe("基础设施")
    expect(localizeCatalogCategory("Apps", "zh-CN")).toBe("应用")
    expect(localizeCatalogCategory("Automation", "zh")).toBe("自动化")
    expect(localizeCatalogCategory("Home", "zh")).toBe("家居")
    expect(localizeCatalogCategory("Media", "zh")).toBe("媒体")
    expect(localizeCatalogCategory("Observability", "zh")).toBe("可观测性")
    expect(localizeCatalogCategory("Monitoring", "zh")).toBe("监控")
    expect(localizeCatalogCategory("Network", "zh")).toBe("网络")
    expect(localizeCatalogCategory("Storage", "zh")).toBe("存储")
    expect(localizeCatalogCategory("Platform", "zh")).toBe("平台")
    expect(localizeCatalogCategory("CustomGroup", "zh")).toBe("CustomGroup")
    expect(localizeCatalogCategory("Media", "en")).toBe("Media")

    const user = userEvent.setup()
    const snapshotWithInfra = {
      ...LIVE_SNAPSHOT,
      catalog: [
        ...LIVE_SNAPSHOT.catalog,
        {
          id: "fnos-ui",
          name: "FNOS NAS",
          category: "Infrastructure",
          status: "healthy",
          summary: "VM 101 · running",
          workload_ref: null,
          proxmox_vmid: 101,
          links: [],
        },
      ],
    }
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => snapshotWithInfra,
      }),
    )

    renderPalette("/?lang=zh", true)
    const input = await screen.findByRole("combobox")

    await user.type(input, "fnos-ui")
    const fnosOption = await screen.findByRole("option", { name: /^FNOS NAS\b/i })
    expect(fnosOption).toHaveTextContent("基础设施 · VM 101")
    expect(fnosOption).not.toHaveTextContent("Infrastructure · VM 101")

    // Both EN ("Media") and ZH ("媒体") category keywords match in ZH mode
    await user.clear(input)
    await user.type(input, "Media")
    const mediaEnMatch = await screen.findByRole("option", { name: /^Media Downloader\b/i })
    expect(mediaEnMatch).toHaveTextContent("媒体 · Deployment/media/media-downloader")

    await user.clear(input)
    await user.type(input, "媒体")
    expect(await screen.findByRole("option", { name: /^Media Downloader\b/i })).toHaveTextContent(
      "媒体 · Deployment/media/media-downloader",
    )

    await user.clear(input)
    await user.type(input, "自动化")
    expect(await screen.findByRole("option", { name: /^Mower\b/i })).toHaveTextContent(
      "自动化 · Deployment/apps/mower",
    )

    // And ZH category keyword still matches in EN mode
    cleanup()
    clearPaletteAssetCache()
    window.localStorage.clear()
    renderPalette("/?lang=en", true)
    const enInput = await screen.findByRole("combobox")
    await user.type(enInput, "媒体")
    const enMediaOption = await screen.findByRole("option", { name: /^Media Downloader\b/i })
    expect(enMediaOption).toHaveTextContent("Media · Deployment/media/media-downloader")
  })
})
