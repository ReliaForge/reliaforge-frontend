import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, useLocation } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { version } from "../../../package.json"
import { getOperatorIdentity, listPlugins } from "@/api/plugins"
import { AppShell } from "@/components/layout/AppShell"
import { LocaleProvider } from "@/i18n/LocaleProvider"
import { PluginRuntimeProvider } from "@/runtime/PluginRuntimeProvider"
import { THEME_STORAGE_KEY } from "@/theme/theme"
import type { OperatorIdentityResponse, OperatorRole, PluginView } from "@/types/plugin"

vi.mock("@/api/plugins", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/plugins")>()
  return {
    ...actual,
    listPlugins: vi.fn(),
    getOperatorIdentity: vi.fn(),
  }
})

function LocationReadout() {
  const location = useLocation()
  return (
    <span data-testid="location-readout">
      {`${location.pathname}${location.search}${location.hash}`}
    </span>
  )
}

beforeEach(() => {
  vi.mocked(getOperatorIdentity).mockRejectedValue(new Error("Identity endpoint unavailable"))
})

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
  window.localStorage.clear()
  document.documentElement.lang = "en"
  document.documentElement.classList.remove("dark")
  document.documentElement.removeAttribute("data-theme")
  document.body.style.overflow = ""
})

describe("AppShell mobile navigation", () => {
  it("does not trap keyboard focus while the sidebar is not modal", () => {
    const { container } = render(
      <MemoryRouter><AppShell><p>Content</p></AppShell></MemoryRouter>,
    )
    const first = container.querySelector<HTMLElement>("aside a[href]")
    first?.focus()
    const event = new KeyboardEvent("keydown", {
      key: "Tab",
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    })

    first?.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(false)
    expect(first).toHaveFocus()
  })

  it("keeps the closed drawer out of focus flow and restores focus after Escape", async () => {
    const user = userEvent.setup()
    const { container } = render(
      <MemoryRouter><AppShell><p>Content</p></AppShell></MemoryRouter>,
    )
    const drawer = container.querySelector("aside")
    const openButton = screen.getByRole("button", { name: "Open navigation" })

    expect(drawer).toHaveClass("invisible")
    expect(openButton).toHaveAttribute("aria-expanded", "false")
    await user.click(openButton)
    const closeButton = screen.getByRole("button", { name: "Close navigation" })
    await waitFor(() => expect(closeButton).toHaveFocus())
    expect(drawer).toHaveClass("visible")
    expect(drawer).toHaveAttribute("role", "dialog")
    expect(drawer).toHaveAttribute("aria-modal", "true")
    expect(openButton).toHaveAttribute("aria-expanded", "true")
    expect(screen.getByTestId("app-shell-content")).toHaveAttribute("inert")

    const focusable = drawer?.querySelectorAll<HTMLElement>(
      "a[href], button:not([disabled]), [tabindex]:not([tabindex='-1'])",
    )
    const first = focusable?.[0]
    const last = focusable?.[focusable.length - 1]
    last?.focus()
    await user.tab()
    expect(first).toHaveFocus()
    await user.tab({ shift: true })
    expect(last).toHaveFocus()

    await user.keyboard("{Escape}")
    await waitFor(() => expect(openButton).toHaveFocus())
    expect(drawer).toHaveClass("invisible")
    expect(screen.getByTestId("app-shell-content")).not.toHaveAttribute("inert")
  })

  it("closes the mobile drawer on Escape even before focus moves inside the drawer", async () => {
    const user = userEvent.setup()
    const { container } = render(
      <MemoryRouter><AppShell><p>Content</p></AppShell></MemoryRouter>,
    )
    const drawer = container.querySelector("aside")
    const openButton = screen.getByRole("button", { name: "Open navigation" })

    await user.click(openButton)
    expect(openButton).toHaveAttribute("aria-expanded", "true")
    expect(drawer).toHaveClass("visible")
    expect(screen.getByTestId("app-shell-content")).toHaveAttribute("inert")

    fireEvent.keyDown(window, { key: "Escape" })
    await waitFor(() => expect(openButton).toHaveAttribute("aria-expanded", "false"))
    expect(drawer).toHaveClass("invisible")
    expect(screen.getByTestId("app-shell-content")).not.toHaveAttribute("inert")
    await waitFor(() => expect(openButton).toHaveFocus())
  })

  it("releases the modal and keeps focus in visible navigation after a desktop resize", async () => {
    const originalWidth = window.innerWidth
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 500 })
    try {
      const user = userEvent.setup()
      const { container } = render(
        <MemoryRouter><AppShell><p>Content</p></AppShell></MemoryRouter>,
      )
      await user.click(screen.getByRole("button", { name: "Open navigation" }))
      const firstLink = container.querySelector<HTMLElement>("aside a[href]")

      Object.defineProperty(window, "innerWidth", { configurable: true, value: 1024 })
      fireEvent(window, new Event("resize"))

      await waitFor(() => expect(firstLink).toHaveFocus())
      expect(container.querySelector("aside")).not.toHaveAttribute("role")
      expect(screen.getByTestId("app-shell-content")).not.toHaveAttribute("inert")
    } finally {
      Object.defineProperty(window, "innerWidth", { configurable: true, value: originalWidth })
    }
  })
})

function makeNavPlugin(
  overrides: Partial<PluginView> & Pick<PluginView, "id" | "name">,
): PluginView {
  return {
    version: "1.0.0",
    description: overrides.name,
    api_version: "v1",
    state: "running",
    available_actions: [],
    dependencies: [],
    capabilities: [],
    settings_schema: {},
    frontend: {
      category: "Infrastructure",
      ui_mode: "esm",
      nav: [],
      provides_themes: [],
      entry_url: null,
      style_url: null,
    },
    health: { status: "healthy", details: null },
    ...overrides,
  }
}

describe("AppShell dynamic plugin navigation and compact footer controls", () => {
  it("omits /platform when infra_overview is active, handles unconfigured plugins cleanly, and toggles theme and locale", async () => {
    const user = userEvent.setup()
    const plugins: PluginView[] = [
      makeNavPlugin({
        id: "infra_overview",
        name: "Infra Overview",
        frontend: {
          category: "Infrastructure",
          ui_mode: "esm",
          nav: [{ label: "Overview", label_zh: "总览", path: "", icon: "layers", order: 10, section: "workspace" }],
          provides_themes: [],
          entry_url: "/api/v1/plugins/infra_overview/ui/entry.js?v=1",
          style_url: null,
        },
      }),
      makeNavPlugin({
        id: "kubernetes",
        name: "Kubernetes",
        frontend: {
          category: "Infrastructure",
          ui_mode: "esm",
          nav: [{ label: "Kubernetes", label_zh: "Kubernetes", path: "", icon: "boxes", order: 20, section: "workspace" }],
          provides_themes: [],
          entry_url: null,
          style_url: null,
        },
        health: { status: "degraded", details: { configured: false } },
      }),
      makeNavPlugin({
        id: "ops_audit",
        name: "Audit",
        state: "stopped",
        frontend: {
          category: "Ops",
          ui_mode: "esm",
          nav: [{ label: "Audit", label_zh: "审计", path: "", icon: "scroll-text", order: 50, section: "operations" }],
          provides_themes: [],
          entry_url: null,
          style_url: null,
        },
        health: { status: "stopped", details: null },
      }),
      makeNavPlugin({
        id: "platform_guide",
        name: "Platform Guide",
        frontend: {
          category: "Platform",
          ui_mode: "esm",
          nav: [{ label: "System Info", label_zh: "系统信息", path: "", icon: "info", order: 10, section: "platform" }],
          provides_themes: [],
          entry_url: null,
          style_url: null,
        },
      }),
    ]
    vi.mocked(listPlugins).mockResolvedValue({ plugins })
    const importModule = vi.fn().mockResolvedValue({
      default: { apiVersion: "v1", id: "infra_overview", routes: [{ path: "", element: () => <p>Home</p> }] },
    })

    const { container } = render(
      <MemoryRouter initialEntries={["/plugins?tab=contract&lang=zh#section"]}>
        <LocaleProvider>
          <PluginRuntimeProvider apiOrigin="https://ops.example.com" importModule={importModule}>
            <AppShell>
              <LocationReadout />
            </AppShell>
          </PluginRuntimeProvider>
        </LocaleProvider>
      </MemoryRouter>,
    )

    expect(await screen.findByRole("link", { name: "Kubernetes" })).toHaveAttribute("href", "/p/kubernetes")
    expect(screen.getByRole("link", { name: "总览" })).toHaveAttribute("href", "/")
    expect(screen.getByRole("link", { name: "审计" })).toHaveAttribute("href", "/p/ops_audit")
    expect(screen.getByRole("link", { name: "系统信息" })).toHaveAttribute("href", "/p/platform_guide")
    expect(screen.getByRole("link", { name: "插件" })).toHaveAttribute("href", "/plugins")
    expect(screen.getByRole("link", { name: "关于" })).toHaveAttribute("href", "/about")
    expect(screen.queryByRole("link", { name: "平台概览" })).not.toBeInTheDocument()
    expect(container.querySelector('aside a[href="/platform"]')).not.toBeInTheDocument()
    expect(container.querySelector('[data-status="stopped"]')).toBeInTheDocument()
    expect(container.querySelector('[data-status="healthy"]')).not.toBeInTheDocument()
    expect(container.querySelector('[data-status="degraded"]')).not.toBeInTheDocument()
    expect(container.querySelector('[data-status="unconfigured"]')).toHaveTextContent("未配置")
    expect(screen.getByText(`v${version}`)).toBeInTheDocument()

    const themeToggle = screen.getByTestId("theme-toggle")
    expect(themeToggle).toBeInTheDocument()
    await user.click(themeToggle)
    expect(document.documentElement).toHaveClass("dark")
    expect(document.documentElement).toHaveAttribute("data-theme", "dark")
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark")

    await user.click(themeToggle)
    expect(document.documentElement).not.toHaveClass("dark")
    expect(document.documentElement).toHaveAttribute("data-theme", "light")
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("light")

    const localeToggle = screen.getByTestId("locale-toggle")
    expect(localeToggle).toHaveTextContent("EN")
    await user.click(localeToggle)
    expect(screen.getByTestId("location-readout")).toHaveTextContent("/plugins?tab=contract&lang=en#section")
    expect(screen.getByRole("link", { name: "Plugins" })).toHaveAttribute("href", "/plugins")
    expect(container.querySelector('[data-status="unconfigured"]')).toHaveTextContent("Off")
    expect(localeToggle).toHaveTextContent("中文")
  })

  it("renders degraded warning dot for truly degraded plugins and keeps / Overview when no home plugin exists", async () => {
    const plugins: PluginView[] = [
      makeNavPlugin({
        id: "k8s_configured",
        name: "K8s Configured",
        frontend: {
          category: "Infrastructure",
          ui_mode: "esm",
          nav: [{ label: "K8s Configured", label_zh: null, path: "", icon: "boxes", order: 10, section: "workspace" }],
          provides_themes: [],
          entry_url: null,
          style_url: null,
        },
        health: { status: "degraded", details: { configured: true } },
      }),
      makeNavPlugin({
        id: "edge_null",
        name: "Edge Null",
        frontend: {
          category: "Infrastructure",
          ui_mode: "esm",
          nav: [{ label: "Edge Null", label_zh: null, path: "", icon: "globe", order: 20, section: "workspace" }],
          provides_themes: [],
          entry_url: null,
          style_url: null,
        },
        health: { status: "degraded", details: null },
      }),
      makeNavPlugin({
        id: "proxmox_optional",
        name: "Proxmox Optional",
        frontend: {
          category: "Infrastructure",
          ui_mode: "esm",
          nav: [{ label: "Proxmox Optional", label_zh: null, path: "", icon: "server", order: 30, section: "workspace" }],
          provides_themes: [],
          entry_url: null,
          style_url: null,
        },
        health: { status: "degraded", details: { configured: false } },
      }),
    ]
    vi.mocked(listPlugins).mockResolvedValue({ plugins })

    const { container } = render(
      <MemoryRouter initialEntries={["/"]}>
        <LocaleProvider>
          <PluginRuntimeProvider apiOrigin="https://ops.example.com">
            <AppShell><p>Body</p></AppShell>
          </PluginRuntimeProvider>
        </LocaleProvider>
      </MemoryRouter>,
    )

    expect(await screen.findByRole("link", { name: "K8s Configured" })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Overview" })).toHaveAttribute("href", "/")
    expect(container.querySelectorAll('[data-status="degraded"]')).toHaveLength(2)
    expect(container.querySelectorAll('[data-status="unconfigured"]')).toHaveLength(1)
  })
})

describe("AppShell operator identity and command palette integration", () => {
  it.each<{ role: OperatorRole; en: string; zh: string; toneClass: string }>([
    { role: "admin", en: "Admin", zh: "管理员", toneClass: "bg-success-soft" },
    { role: "operator", en: "Operator", zh: "运维", toneClass: "bg-info-soft" },
    { role: "viewer", en: "Viewer", zh: "只读", toneClass: "bg-neutral-soft" },
  ])("displays operator identity and localized $role badge in EN and ZH", async ({ role, en, zh, toneClass }) => {
    const identity = `${role}-ops-long-identity@example.com`
    vi.mocked(getOperatorIdentity).mockResolvedValue({
      identity,
      source: "proxy",
      role,
      groups: [`sre-${role}`],
    })

    const { unmount } = render(
      <MemoryRouter initialEntries={["/"]}>
        <LocaleProvider>
          <AppShell><p>Body</p></AppShell>
        </LocaleProvider>
      </MemoryRouter>,
    )

    const footerBlock = await screen.findByTestId("operator-identity-badge")
    expect(footerBlock).toHaveTextContent(identity)
    expect(screen.getByTitle(identity)).toHaveClass("truncate")
    const roleBadge = screen.getByTestId("operator-role-badge")
    expect(roleBadge).toHaveAttribute("data-role", role)
    expect(roleBadge).toHaveTextContent(en)
    expect(roleBadge).toHaveClass(toneClass)
    expect(screen.getByText(`v${version}`)).toBeInTheDocument()

    unmount()

    render(
      <MemoryRouter initialEntries={["/?lang=zh"]}>
        <LocaleProvider>
          <AppShell><p>Body</p></AppShell>
        </LocaleProvider>
      </MemoryRouter>,
    )

    const zhBadge = await screen.findByTestId("operator-role-badge")
    expect(zhBadge).toHaveAttribute("data-role", role)
    expect(zhBadge).toHaveTextContent(zh)
  })

  it("omits the operator identity badge when getOperatorIdentity rejects or returns null", async () => {
    vi.mocked(getOperatorIdentity).mockRejectedValueOnce(new Error("404"))
    const { unmount } = render(
      <MemoryRouter>
        <AppShell><p>Body</p></AppShell>
      </MemoryRouter>,
    )

    await waitFor(() => expect(getOperatorIdentity).toHaveBeenCalledTimes(1))
    await act(async () => Promise.resolve())
    expect(screen.queryByTestId("operator-identity-badge")).not.toBeInTheDocument()
    expect(screen.getByText(`v${version}`)).toBeInTheDocument()

    unmount()

    vi.mocked(getOperatorIdentity).mockResolvedValueOnce(null as unknown as OperatorIdentityResponse)
    render(
      <MemoryRouter>
        <AppShell><p>Body</p></AppShell>
      </MemoryRouter>,
    )

    await waitFor(() => expect(getOperatorIdentity).toHaveBeenCalledTimes(2))
    await act(async () => Promise.resolve())
    expect(screen.queryByTestId("operator-identity-badge")).not.toBeInTheDocument()
    expect(screen.getByText(`v${version}`)).toBeInTheDocument()
  })

  it("opens CommandPalette from sidebar trigger (closing mobile drawer) and mobile header trigger", async () => {
    const user = userEvent.setup()
    const { container } = render(
      <MemoryRouter>
        <AppShell><p>Body</p></AppShell>
      </MemoryRouter>,
    )

    const openNavButton = screen.getByRole("button", { name: "Open navigation" })
    await user.click(openNavButton)
    expect(container.querySelector("aside")).toHaveClass("visible")

    const sidebarTrigger = screen.getByTestId("command-palette-trigger")
    expect(sidebarTrigger).toHaveAttribute("aria-label", "Open command palette")
    expect(sidebarTrigger).toHaveTextContent("Search...")
    await user.click(sidebarTrigger)

    expect(await screen.findByTestId("command-palette")).toBeInTheDocument()
    expect(container.querySelector("aside")).toHaveClass("invisible")
    expect(screen.getByTestId("app-shell-content")).not.toHaveAttribute("inert")

    await user.keyboard("{Escape}")
    expect(screen.queryByTestId("command-palette")).not.toBeInTheDocument()

    const mobileHeader = container.querySelector("header")
    expect(mobileHeader).not.toBeNull()
    const headerButtons = mobileHeader?.querySelectorAll("button") ?? []
    expect(headerButtons[0]).toBe(openNavButton)

    const mobileTrigger = screen.getByTestId("mobile-command-palette-trigger")
    expect(mobileTrigger).toHaveAttribute("aria-label", "Open command palette")
    await user.click(mobileTrigger)

    expect(await screen.findByTestId("command-palette")).toBeInTheDocument()
  })

  it("opens and toggles CommandPalette via Ctrl+K from AppShell", async () => {
    render(
      <MemoryRouter>
        <AppShell><p>Body</p></AppShell>
      </MemoryRouter>,
    )

    expect(screen.queryByTestId("command-palette")).not.toBeInTheDocument()

    fireEvent.keyDown(window, { key: "k", ctrlKey: true })
    expect(await screen.findByTestId("command-palette")).toBeInTheDocument()
    expect(screen.getByRole("combobox")).toHaveFocus()

    fireEvent.keyDown(window, { key: "k", ctrlKey: true })
    expect(screen.queryByTestId("command-palette")).not.toBeInTheDocument()
  })

  it("closes the mobile drawer when opening CommandPalette via Ctrl+K", async () => {
    const user = userEvent.setup()
    const { container } = render(
      <MemoryRouter>
        <AppShell><p>Body</p></AppShell>
      </MemoryRouter>,
    )

    const openNavButton = screen.getByRole("button", { name: "Open navigation" })
    await user.click(openNavButton)
    expect(openNavButton).toHaveAttribute("aria-expanded", "true")
    expect(container.querySelector("aside")).toHaveClass("visible")
    expect(screen.getByTestId("app-shell-content")).toHaveAttribute("inert")

    fireEvent.keyDown(window, { key: "k", ctrlKey: true })

    expect(await screen.findByTestId("command-palette")).toBeInTheDocument()
    expect(screen.getByRole("combobox")).toHaveFocus()
    expect(openNavButton).toHaveAttribute("aria-expanded", "false")
    expect(container.querySelector("aside")).toHaveClass("invisible")
    expect(screen.getByTestId("app-shell-content")).not.toHaveAttribute("inert")
  })

  it("places mobile header theme and locale icon buttons after Open navigation and preserves aside a[href] first", async () => {
    const user = userEvent.setup()
    const { container } = render(
      <MemoryRouter initialEntries={["/about?view=full#top"]}>
        <LocaleProvider>
          <AppShell>
            <LocationReadout />
          </AppShell>
        </LocaleProvider>
      </MemoryRouter>,
    )

    const firstAsideFocusable = container.querySelector<HTMLElement>(
      "aside a[href], aside button:not([disabled])",
    )
    expect(firstAsideFocusable).toBe(container.querySelector("aside a[href]"))

    const headerButtons = Array.from(container.querySelectorAll("header button"))
    expect(headerButtons[0]).toBe(screen.getByRole("button", { name: "Open navigation" }))
    expect(headerButtons[1]).toBe(screen.getByTestId("mobile-command-palette-trigger"))
    expect(headerButtons[2]).toBe(screen.getByTestId("mobile-theme-toggle"))
    expect(headerButtons[3]).toBe(screen.getByTestId("mobile-locale-toggle"))

    await user.click(screen.getByTestId("mobile-theme-toggle"))
    expect(document.documentElement).toHaveClass("dark")
    expect(document.documentElement).toHaveAttribute("data-theme", "dark")

    await user.click(screen.getByTestId("mobile-locale-toggle"))
    expect(screen.getByTestId("location-readout")).toHaveTextContent("/about?view=full&lang=zh#top")
  })

  it("renders inline Concept A1 SVG BrandMark in both sidebar and mobile header without img tags", () => {
    const { container } = render(
      <MemoryRouter>
        <AppShell><p>Body</p></AppShell>
      </MemoryRouter>,
    )

    expect(container.querySelectorAll("img.brand-mark")).toHaveLength(0)
    expect(container.querySelector('img[src*="reliaforge-mark"]')).toBeNull()

    const sidebarMark = container.querySelector("aside svg.brand-mark")
    const headerMark = container.querySelector("header svg.brand-mark")
    for (const mark of [sidebarMark, headerMark]) {
      expect(mark).not.toBeNull()
      expect(mark).toHaveAttribute("viewBox", "0 0 32 32")
      expect(mark).toHaveAttribute("aria-hidden", "true")
      expect(mark?.querySelectorAll('path[fill="currentColor"]')).toHaveLength(2)
      expect(mark?.querySelector('rect[fill="#10b981"]')).not.toBeNull()
    }
  })
})
