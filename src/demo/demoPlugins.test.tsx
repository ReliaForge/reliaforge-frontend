import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router-dom"
import { afterEach, describe, expect, it } from "vitest"
import { DEMO_FRONTEND_PLUGINS } from "@/demo/demoPlugins"
import { LocaleProvider } from "@/i18n/LocaleProvider"

afterEach(() => {
  cleanup()
  window.localStorage.clear()
})

function renderDemoPlugin(pluginId: keyof typeof DEMO_FRONTEND_PLUGINS, initialEntry = "/") {
  const mod = DEMO_FRONTEND_PLUGINS[pluginId]
  const RouteElement = mod.routes![0].element
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <LocaleProvider>
        <RouteElement pluginId={pluginId} />
      </LocaleProvider>
    </MemoryRouter>,
  )
}

async function confirmDialogWithTarget(dialogTitle: string, targetText: string | null, buttonLabel: string) {
  const dialog = await screen.findByRole("dialog", { name: dialogTitle })
  if (targetText) {
    fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: targetText } })
  }
  fireEvent.click(within(dialog).getByRole("button", { name: buttonLabel }))
  await waitFor(() => expect(screen.queryByRole("dialog", { name: dialogTitle })).not.toBeInTheDocument())
}

describe("DEMO_FRONTEND_PLUGINS", () => {
  it("registers all 9 official ESM demo workspaces with apiVersion v1 and localized meta", () => {
    const expectedIds = [
      "infra_overview",
      "proxmox",
      "kubernetes",
      "docker_compose",
      "gitops_argocd",
      "observability",
      "edge_health",
      "storage_backup",
      "ops_audit",
    ]
    expect(Object.keys(DEMO_FRONTEND_PLUGINS)).toEqual(expectedIds)

    for (const id of expectedIds) {
      const entry = DEMO_FRONTEND_PLUGINS[id]
      expect(entry.apiVersion).toBe("v1")
      expect(entry.id).toBe(id)
      expect(entry.meta?.name).toBeTruthy()
      expect(entry.meta?.nameZh).toBeTruthy()
      expect(entry.meta?.description).toBeTruthy()
      expect(entry.meta?.descriptionZh).toBeTruthy()
      expect(entry.routes?.length).toBeGreaterThan(0)
    }

    const dockerView = renderDemoPlugin("docker_compose")
    expect(screen.getByRole("heading", { name: "Docker Compose" })).toBeInTheDocument()
    dockerView.unmount()

    const edgeView = renderDemoPlugin("edge_health")
    expect(screen.getByRole("heading", { name: "Edge Health" })).toBeInTheDocument()
    edgeView.unmount()

    renderDemoPlugin("storage_backup")
    expect(screen.getByRole("heading", { name: "Storage & Backup" })).toBeInTheDocument()
  })

  it("renders infra_overview with interactive service catalog filtering, refresh, attention strip, and domain cards", () => {
    const view = renderDemoPlugin("infra_overview")
    expect(screen.getByRole("heading", { name: "Overview" })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "pve-prod-01" })).toBeInTheDocument()
    expect(screen.getByText("Payments API")).toBeInTheDocument()

    expect(screen.getByText("Attention Strip")).toBeInTheDocument()
    const links = screen.getAllByRole("link")
    const hrefs = links.map((link) => link.getAttribute("href"))
    expect(hrefs).toEqual(
      expect.arrayContaining([
        "/p/kubernetes",
        "/p/gitops_argocd",
        "/p/edge_health",
        "/p/storage_backup",
        "/p/docker_compose",
      ]),
    )
    expect(screen.getByText("Docker Compose")).toBeInTheDocument()
    expect(screen.getByText("Edge Health")).toBeInTheDocument()
    expect(screen.getByText("Storage & Backup")).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Refresh" }))
    expect(screen.getByText("Updated just now")).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Observability" }))
    expect(screen.getByText("Grafana")).toBeInTheDocument()
    expect(screen.queryByText("Payments API")).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "All" }))
    fireEvent.change(screen.getByLabelText("Search services"), { target: { value: "Ledger" } })
    expect(screen.getByText("Ledger Sync")).toBeInTheDocument()
    view.unmount()

    renderDemoPlugin("infra_overview", "/?lang=zh")
    expect(screen.getByRole("heading", { name: "总览" })).toBeInTheDocument()
    expect(screen.getByText("关注事项")).toBeInTheDocument()
  })

  it("renders proxmox with range switching, filtering, and interactive simulated LXC terminal", () => {
    renderDemoPlugin("proxmox")
    expect(screen.getByRole("heading", { name: "Proxmox" })).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "24h" }))
    fireEvent.click(screen.getByRole("button", { name: "7d" }))
    fireEvent.click(screen.getByRole("button", { name: "LXC" }))
    expect(screen.getByText("artifact-cache")).toBeInTheDocument()
    expect(screen.queryByText("ingress-gw-01")).not.toBeInTheDocument()

    fireEvent.click(screen.getAllByRole("button", { name: "Shell" })[0])
    const cmdInput = screen.getByLabelText("Mock terminal command")
    for (const cmd of ["help", "uptime", "df -h", "free -h", "ps", "ls", "uname -a", "unknown-cmd", "clear"]) {
      fireEvent.change(cmdInput, { target: { value: cmd } })
      fireEvent.submit(cmdInput.closest("form")!)
    }
    expect(screen.queryByText(/load average/)).not.toBeInTheDocument()
  })

  it("supports proxmox v2 snapshots lifecycle, backups health, and SMART/ZFS tabs", async () => {
    renderDemoPlugin("proxmox")

    fireEvent.click(screen.getAllByRole("button", { name: "Snapshots" })[0])
    const snapSheet = await screen.findByRole("dialog")
    const snapInput = within(snapSheet).getByLabelText("Snapshot name (e.g. pre-patch)")
    fireEvent.change(snapInput, { target: { value: "pre-patch" } })
    fireEvent.click(within(snapSheet).getByRole("button", { name: "Create Snapshot" }))
    expect(within(snapSheet).getByText("pre-patch")).toBeInTheDocument()

    fireEvent.click(within(snapSheet).getAllByRole("button", { name: "Rollback" })[0])
    await confirmDialogWithTarget("Roll back guest snapshot", "pre-patch", "Rollback")
    expect(screen.getByRole("status")).toHaveTextContent("Simulated rollback applied to: pre-patch")

    fireEvent.click(within(snapSheet).getAllByRole("button", { name: "Delete" })[0])
    await confirmDialogWithTarget("Delete guest snapshot", "pre-patch", "Delete")
    expect(screen.queryByText("pre-patch")).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Close" }))
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())

    fireEvent.click(screen.getByRole("button", { name: "Backups" }))
    expect(screen.getByText("Stale · 54h")).toBeInTheDocument()
    expect(screen.getAllByText("pbs-offsite").length).toBeGreaterThanOrEqual(1)

    fireEvent.click(screen.getByRole("button", { name: "Disks & SMART" }))
    expect(screen.getByText("/dev/nvme0n1")).toBeInTheDocument()
    expect(screen.getByText(/rpool · mirror-0/)).toBeInTheDocument()
  })

  it("renders kubernetes with namespace filtering and live pod log sheet", () => {
    renderDemoPlugin("kubernetes")
    expect(screen.getByRole("heading", { name: "Kubernetes" })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText("Filter namespace"), { target: { value: "payments" } })
    expect(screen.getByText("payments-api")).toBeInTheDocument()
    expect(screen.queryByText("grafana")).not.toBeInTheDocument()

    fireEvent.click(screen.getAllByRole("button", { name: "Logs" })[0])
    expect(screen.getByText(/listening=0\.0\.0\.0:8080/)).toBeInTheDocument()
  })

  it("supports kubernetes v2 target switching, crash diagnostics, and node cordon/storage", async () => {
    const user = userEvent.setup()
    renderDemoPlugin("kubernetes")

    // Diagnostics crash inspector sheet
    await user.click(screen.getByRole("button", { name: "Diagnostics" }))
    const crashDialog = await screen.findByRole("dialog")
    expect(within(crashDialog).getByText("OOMKilled · 137")).toBeInTheDocument()
    expect(within(crashDialog).getByText(/container terminated reason=OOMKilled exitCode=137/)).toBeInTheDocument()

    await user.click(within(crashDialog).getByRole("button", { name: "--previous" }))
    expect(within(crashDialog).getByText("Showing current container logs")).toBeInTheDocument()
    expect(within(crashDialog).getByText(/warming_cache=true/)).toBeInTheDocument()

    await user.click(within(crashDialog).getByRole("button", { name: "Close" }))
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())

    // TargetSwitcher switching to staging-eu
    const switcher = screen.getByTestId("target-switcher")
    await user.click(within(switcher).getByRole("button"))
    await user.click(await screen.findByRole("option", { name: /staging-eu/ }))
    expect(screen.getByText("staging-eu · v1.31.6 · 1/2 nodes degraded")).toBeInTheDocument()
    expect(screen.getByText("eu-node-01")).toBeInTheDocument()

    // Nodes & Storage tab with Cordon / Uncordon confirmation
    await user.click(screen.getByRole("button", { name: "Nodes & Storage" }))
    expect(screen.getByText("pg-data-staging-0")).toBeInTheDocument()
    await user.click(screen.getAllByRole("button", { name: "Cordon" })[0])
    await confirmDialogWithTarget("Cordon Kubernetes node", null, "Cordon")
    expect(screen.getByText("Ready,SchedulingDisabled")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Uncordon" }))
    await confirmDialogWithTarget("Uncordon Kubernetes node", null, "Uncordon")
    expect(screen.queryByText("Ready,SchedulingDisabled")).not.toBeInTheDocument()
  })

  it("renders gitops_argocd with resource tree, CodeDiffViewer, and Sync History auto-sync warning", async () => {
    const user = userEvent.setup()
    renderDemoPlugin("gitops_argocd")
    expect(screen.getByRole("heading", { name: "GitOps" })).toBeInTheDocument()

    await user.click(screen.getAllByRole("button", { name: "Tree" })[0])
    expect(screen.getByText("HTTPRoute")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Close" }))
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())

    await user.click(screen.getAllByRole("button", { name: "Diff" })[1])
    const diffDialog = await screen.findByRole("dialog")
    expect(within(diffDialog).getByTestId("code-diff-viewer")).toBeInTheDocument()
    expect(within(diffDialog).getByText(/replicas: 3/)).toBeInTheDocument()

    await user.click(within(diffDialog).getByRole("button", { name: "Sync History" }))
    expect(within(diffDialog).getByRole("note")).toHaveTextContent(/Auto-Sync & Self-Heal are enabled/)
    expect(within(diffDialog).getAllByRole("button", { name: "Rollback" })[0]).toBeDisabled()
  })

  it("renders observability tabs and ops_audit table in both English and Chinese", () => {
    const view = renderDemoPlugin("observability", "/?lang=zh")
    expect(screen.getByRole("heading", { name: "可观测性" })).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "指标趋势" }))
    expect(screen.getByText("P95 Latency")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "告警与静默" }))
    expect(screen.getByText("NodeDiskMaintenance")).toBeInTheDocument()
    view.unmount()

    renderDemoPlugin("ops_audit", "/?lang=en")
    expect(screen.getByRole("heading", { name: "Operations Audit" })).toBeInTheDocument()
    expect(screen.getByText("k8s.rollout_restart")).toBeInTheDocument()
  })

  it("supports observability v2 diagnostic PromQL, triage correlation sheet, and ops_audit detail telemetry", async () => {
    const user = userEvent.setup()
    const obsView = renderDemoPlugin("observability", "/?lang=en")

    await user.click(screen.getByRole("button", { name: "Metrics" }))
    expect(screen.getByText("Curated Diagnostic PromQL")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "CPU Throttling" }))
    expect(screen.getByText(/container_cpu_cfs_throttled_periods_total/)).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "24h" }))
    expect(screen.getByText("1.5%")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Alerts" }))
    await user.click(screen.getByRole("button", { name: "Triage" }))
    const triageDialog = await screen.findByRole("dialog")
    const triageHrefs = within(triageDialog)
      .getAllByRole("link")
      .map((link) => link.getAttribute("href"))
    expect(triageHrefs).toEqual(["/p/kubernetes", "/p/gitops_argocd", "/p/proxmox"])
    obsView.unmount()

    renderDemoPlugin("ops_audit", "/?lang=en")
    expect(screen.getByText("Webhook active (Slack)")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "1h" }))
    expect(screen.queryByText("docker.stack_inspect")).not.toBeInTheDocument()
    expect(screen.getByText("proxmox.lxc_terminal")).toBeInTheDocument()

    await user.click(screen.getByText("proxmox.lxc_terminal"))
    const auditDialog = await screen.findByRole("dialog")
    expect(within(auditDialog).getByText("Terminal Session Telemetry")).toBeInTheDocument()
    expect(within(auditDialog).getByText("4m 18s")).toBeInTheDocument()
    expect(within(auditDialog).getByText("1.4 KiB")).toBeInTheDocument()
    expect(within(auditDialog).getByText("18.6 KiB")).toBeInTheDocument()
  })
})
