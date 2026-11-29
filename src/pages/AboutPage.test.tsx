import { cleanup, render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, describe, expect, it, vi } from "vitest"
import { getOperatorIdentity, getPlatformStatus, listPlugins } from "@/api/plugins"
import { LocaleProvider } from "@/i18n/LocaleProvider"
import { AboutPage } from "@/pages/AboutPage"
import type { PluginView } from "@/types/plugin"

vi.mock("@/api/plugins", () => ({
  listPlugins: vi.fn(),
  getPlatformStatus: vi.fn(),
  getPlugin: vi.fn(),
  runPluginAction: vi.fn(),
  getOperatorIdentity: vi.fn(),
}))

const samplePlugin: PluginView = {
  id: "proxmox",
  name: "Proxmox VE",
  version: "1.0.0",
  description: "Virtualization",
  api_version: "v1",
  state: "running",
  available_actions: [],
  dependencies: [],
  capabilities: ["proxmox.inventory"],
  settings_schema: {},
  frontend: {
    category: "Infrastructure",
    ui_mode: "esm",
    nav: [],
    provides_themes: [],
    entry_url: null,
    style_url: null,
  },
  health: { status: "degraded", details: { configured: false } },
}

function renderAbout(initialEntry = "/about") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <LocaleProvider>
        <AboutPage />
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

describe("AboutPage", () => {
  it("renders gracefully when runtime and identity endpoints are unavailable and sets target=_blank on doc links", async () => {
    vi.mocked(getPlatformStatus).mockRejectedValue(new Error("Offline"))
    vi.mocked(listPlugins).mockRejectedValue(new Error("Offline"))
    vi.mocked(getOperatorIdentity).mockRejectedValue(new Error("Unauthorized"))

    renderAbout()

    expect(screen.getByRole("heading", { name: "About ReliaForge" })).toBeInTheDocument()
    expect(screen.queryByTestId("about-runtime-summary")).not.toBeInTheDocument()

    const quickStartLink = screen.getByRole("link", { name: "Run ReliaForge locally" })
    const pluginGuideLink = screen.getByRole("link", { name: "Build your first plugin" })
    expect(quickStartLink).toHaveAttribute("target", "_blank")
    expect(quickStartLink).toHaveAttribute("rel", "noreferrer")
    expect(pluginGuideLink).toHaveAttribute("target", "_blank")
    expect(pluginGuideLink).toHaveAttribute("rel", "noreferrer")
  })

  it("displays runtime version, backend status, effective plugin counts, and operator identity in English and Chinese", async () => {
    vi.mocked(getPlatformStatus).mockResolvedValue({
      status: "healthy",
      version: "0.2.0",
      plugins: { total: 4, running: 3, degraded: 1, stopped: 1, error: 0 },
    })
    vi.mocked(listPlugins).mockResolvedValue({ plugins: [samplePlugin] })
    vi.mocked(getOperatorIdentity).mockResolvedValue({
      identity: "sre-lead@example.com",
      source: "proxy",
      role: "operator",
      groups: ["sre"],
    })

    const enView = renderAbout("/about")
    const summary = await screen.findByTestId("about-runtime-summary")
    expect(summary).toHaveTextContent("v0.2.0")
    expect(summary).toHaveTextContent("Healthy")
    expect(summary).toHaveTextContent("Total4")
    expect(summary).toHaveTextContent("Running3")
    expect(summary).toHaveTextContent("Needs attention0")

    const operatorSummary = await screen.findByTestId("about-operator-summary")
    expect(operatorSummary).toHaveTextContent("sre-lead@example.com")
    expect(operatorSummary).toHaveTextContent("Operator")
    enView.unmount()

    renderAbout("/about?lang=zh")
    const zhSummary = await screen.findByTestId("about-runtime-summary")
    expect(zhSummary).toHaveTextContent("运行与控制台摘要")
    expect(zhSummary).toHaveTextContent("健康")
    expect(await screen.findByTestId("about-operator-summary")).toHaveTextContent("运维")
    expect(screen.getByRole("link", { name: "在本地运行 ReliaForge" })).toHaveAttribute(
      "href",
      "https://docs.reliaforge.dev/zh/guide/getting-started.html",
    )
  })
})
