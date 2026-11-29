import { cleanup, render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router-dom"
import { afterEach, describe, expect, it } from "vitest"
import { DemoInfraOverviewWorkspace } from "@/demo/demoOverview"
import { LocaleProvider } from "@/i18n/LocaleProvider"

afterEach(() => {
  cleanup()
  window.localStorage.clear()
})

function renderOverview(initialEntry = "/") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <LocaleProvider>
        <DemoInfraOverviewWorkspace />
      </LocaleProvider>
    </MemoryRouter>,
  )
}

describe("DemoInfraOverviewWorkspace TopologyCard", () => {
  it("aligns host, guest, and nested k8s rows onto shared left and right tracks", () => {
    const { container } = renderOverview()

    const hostRow = container.querySelector('[data-topology-row="host"]') as HTMLElement | null
    const guestRows = Array.from(container.querySelectorAll('[data-topology-row="guest"]')) as HTMLElement[]
    const k8sRows = Array.from(container.querySelectorAll('[data-topology-row="k8s"]')) as HTMLElement[]
    const allRows = Array.from(container.querySelectorAll("[data-topology-row]")) as HTMLElement[]

    expect(hostRow).not.toBeNull()
    expect(guestRows).toHaveLength(5)
    expect(k8sRows).toHaveLength(2)
    expect(allRows).toHaveLength(8)

    // Unified card body padding and non-wrapping rows across all tiers
    const topologyBody = hostRow!.parentElement!
    expect(topologyBody.className).toContain("p-0")
    for (const row of allRows) {
      expect(row.className).toContain("px-3.5")
      expect(row.className).not.toContain("flex-wrap")
      expect(row.className).not.toContain("pl-9")
    }

    // Host row moves status out of the left group and into the shared right status column
    const hostLink = within(hostRow!).getByRole("link", { name: "pve-prod-01" })
    const hostLeftGroup = hostLink.parentElement!
    expect(within(hostLeftGroup).queryByText("Online")).not.toBeInTheDocument()
    expect(within(hostLeftGroup).getByText("· 5 guests")).toBeInTheDocument()
    const hostStatusCell = hostRow!.querySelector("[data-topology-status]") as HTMLElement | null
    expect(hostStatusCell).not.toBeNull()
    expect(within(hostStatusCell!).getByText("Online")).toBeInTheDocument()

    // Guest and nested K8s rows share the exact 3-column left grid track
    for (const row of [...guestRows, ...k8sRows]) {
      const leftGrid = row.firstElementChild as HTMLElement
      expect(leftGrid.className).toContain("grid-cols-[2.25rem_3.25rem_minmax(0,1fr)]")
      expect(row.querySelector("[data-topology-name]")).not.toBeNull()
    }

    // Guest kind badges (QEMU / LXC) share uniform width
    for (const row of guestRows) {
      const badge = row.querySelector("span.font-mono.justify-center") as HTMLElement | null
      expect(badge).not.toBeNull()
      expect(badge!.className).toContain("w-[3.25rem]")
      expect(["QEMU", "LXC"]).toContain(badge!.textContent)
    }

    // Nested K8s rows render under Col 3 alongside pod summary and Ready status
    expect(within(k8sRows[0]).getByRole("link", { name: "k8s-node-01" })).toBeInTheDocument()
    expect(within(k8sRows[0]).getByText("· 12/12 Pods")).toBeInTheDocument()
    expect(within(k8sRows[0].querySelector("[data-topology-status]") as HTMLElement).getByText("Ready")).toBeInTheDocument()

    // Every topology row exposes shared CPU, Mem, and Status columns with identical slot widths
    for (const row of allRows) {
      const cpuBar = row.querySelector('[data-topology-bar="cpu"]') as HTMLElement | null
      const memBar = row.querySelector('[data-topology-bar="mem"]') as HTMLElement | null
      const statusCol = row.querySelector("[data-topology-status]") as HTMLElement | null

      expect(cpuBar).not.toBeNull()
      expect(memBar).not.toBeNull()
      expect(statusCol).not.toBeNull()

      const cpuSlot = cpuBar!.parentElement!.parentElement!
      const memSlot = memBar!.parentElement!.parentElement!
      expect(cpuSlot.className).toContain("w-[7.75rem]")
      expect(memSlot.className).toContain("w-[8rem]")
      expect(statusCol!.className).toContain("w-[4.5rem]")

      expect(within(cpuSlot).getByText("CPU")).toBeInTheDocument()
      expect(within(memSlot).getByText("Mem")).toBeInTheDocument()
    }

    expect(screen.getByRole("heading", { name: "Topology" })).toBeInTheDocument()
  })

  it("renders localized Chinese topology labels and statuses", () => {
    const { container } = renderOverview("/?lang=zh")

    const hostRow = container.querySelector('[data-topology-row="host"]') as HTMLElement
    const allRows = Array.from(container.querySelectorAll("[data-topology-row]")) as HTMLElement[]

    expect(within(hostRow).getByText("· 5 实例")).toBeInTheDocument()
    expect(within(hostRow.querySelector("[data-topology-status]") as HTMLElement).getByText("在线")).toBeInTheDocument()

    const guestRow = container.querySelector('[data-topology-row="guest"]') as HTMLElement
    expect(within(guestRow.querySelector("[data-topology-status]") as HTMLElement).getByText("运行中")).toBeInTheDocument()

    const k8sRow = container.querySelector('[data-topology-row="k8s"]') as HTMLElement
    expect(within(k8sRow.querySelector("[data-topology-status]") as HTMLElement).getByText("就绪")).toBeInTheDocument()

    for (const row of allRows) {
      const cpuBar = row.querySelector('[data-topology-bar="cpu"]')!
      const memBar = row.querySelector('[data-topology-bar="mem"]')!
      expect(within(cpuBar.parentElement!.parentElement!).getByText("CPU")).toBeInTheDocument()
      expect(within(memBar.parentElement!.parentElement!).getByText("内存")).toBeInTheDocument()
    }
  })

  it("wires deep-link query params, StatGrid 5-tile links, and mobile topology metrics badge", () => {
    const { container } = renderOverview()

    const hrefs = screen.getAllByRole("link").map((link) => link.getAttribute("href"))
    expect(hrefs).toEqual(
      expect.arrayContaining([
        "/p/proxmox",
        "/p/proxmox?vmid=101",
        "/p/proxmox?vmid=102",
        "/p/proxmox?vmid=201",
        "/p/kubernetes?tab=nodes",
        "/p/kubernetes?tab=pods",
        "/p/gitops_argocd",
        "/p/edge_health?tab=certs",
        "/p/storage_backup?tab=backups",
        "/p/kubernetes",
        "/p/observability?tab=alerts",
      ]),
    )

    // StatGrid maintains 5 direct children for the 5-column xl grid
    const pveCpuText = screen.getByText("PVE CPU")
    const statGridEl = pveCpuText.closest('[class*="grid"]')!
    expect(statGridEl.children).toHaveLength(5)

    const mobileMetrics = Array.from(container.querySelectorAll("[data-topology-mobile-metrics]")) as HTMLElement[]
    expect(mobileMetrics).toHaveLength(8)
    expect(mobileMetrics[0].className).toContain("sm:hidden")
    expect(mobileMetrics[0]).toHaveTextContent("CPU 18% · Mem 41%")
  })

  it("localizes Service Catalog categories in ZH while keeping EN labels unchanged", async () => {
    const user = userEvent.setup()
    const enView = renderOverview("/?lang=en")

    expect(screen.getByRole("button", { name: "Core Services" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Observability" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Platform" })).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Observability" }))
    expect(screen.getByText("Grafana")).toBeInTheDocument()
    expect(screen.queryByText("Payments API")).not.toBeInTheDocument()
    enView.unmount()

    const { container } = renderOverview("/?lang=zh")
    expect(screen.getByRole("button", { name: "全部" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "核心服务" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "可观测性" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "平台" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Core Services" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Observability" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Platform" })).not.toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "可观测性" }))
    expect(screen.getByText("Grafana")).toBeInTheDocument()
    expect(screen.queryByText("Payments API")).not.toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "全部" }))
    await user.type(screen.getByLabelText("搜索服务"), "核心")
    expect(screen.getByText("Payments API")).toBeInTheDocument()
    expect(screen.queryByText("Grafana")).not.toBeInTheDocument()

    const mobileHostBadge = container.querySelector('[data-topology-row="host"] [data-topology-mobile-metrics]')!
    expect(mobileHostBadge).toHaveTextContent("CPU 18% · 内存 41%")
  })
})
