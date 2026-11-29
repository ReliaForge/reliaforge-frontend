import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ReactElement } from "react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { DemoDockerComposeWorkspace } from "@/demo/demoDockerCompose"
import { DemoEdgeHealthWorkspace } from "@/demo/demoEdgeHealth"
import { createDemoRunbookTransport } from "@/demo/demoRunbookTransport"
import { DemoStorageBackupWorkspace } from "@/demo/demoStorageBackup"
import { LocaleProvider } from "@/i18n/LocaleProvider"
import { SchemaRunbookWorkspace } from "@/pages/SchemaRunbookWorkspace"
import type { PluginView } from "@/types/plugin"

const RUNBOOK_PLUGIN: PluginView = {
  id: "ops_runbooks",
  name: "Python Runbooks",
  version: "1.0.0",
  description: "Zero-frontend schema-driven Python runbooks running natively in the console.",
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
  health: { status: "healthy", details: { actions_registered: 3 } },
}

let fetchSpy: ReturnType<typeof vi.fn>

beforeEach(() => {
  fetchSpy = vi.fn(() => Promise.reject(new Error("Unexpected network request in demo mode")))
  vi.stubGlobal("fetch", fetchSpy)
})

afterEach(() => {
  cleanup()
  expect(fetchSpy).not.toHaveBeenCalled()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  window.localStorage.clear()
})

function renderWithLocale(element: ReactElement, initialEntry = "/") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <LocaleProvider>{element}</LocaleProvider>
    </MemoryRouter>,
  )
}

describe("DemoDockerComposeWorkspace", () => {
  it("renders stacks, opens CodeDiffViewer sheet, and inspects container logs and simulated exec shell", async () => {
    const user = userEvent.setup()
    renderWithLocale(<DemoDockerComposeWorkspace />)

    expect(screen.getByRole("heading", { name: "Docker Compose" })).toBeInTheDocument()
    expect(screen.getByText("unix:///var/run/docker.sock · 3 stacks · 8 containers")).toBeInTheDocument()
    expect(screen.getByText("7 / 8")).toBeInTheDocument()
    expect(screen.getByText("edge-proxy")).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "media-pipeline" })).toBeInTheDocument()
    expect(screen.getByText("telemetry-agent")).toBeInTheDocument()

    await user.click(screen.getAllByRole("button", { name: "Diff" })[1])
    const diffDialog = await screen.findByRole("dialog")
    expect(within(diffDialog).getByTestId("code-diff-viewer")).toBeInTheDocument()
    expect(within(diffDialog).getByText(/MEDIA_SIGNING_SECRET, REDIS_PASSWORD/)).toBeInTheDocument()
    expect(within(diffDialog).getByText(/ghcr\.io\/example\/transcoder:2\.4\.1/)).toBeInTheDocument()
    await user.click(within(diffDialog).getByRole("button", { name: "Close" }))

    await user.click(screen.getByRole("button", { name: "Containers" }))
    const containerTable = screen.getByTestId("data-table")
    for (const containerName of [
      "caddy-edge",
      "authelia-proxy",
      "cloudflared",
      "transcoder",
      "queue-worker",
      "redis-media",
      "vector-agent",
      "node-exporter",
    ]) {
      expect(within(containerTable).getByText(containerName)).toBeInTheDocument()
    }
    expect(within(containerTable).getByText("Restarting")).toBeInTheDocument()
    expect(within(containerTable).getByText("restarting (4)")).toBeInTheDocument()

    await user.click(screen.getAllByRole("button", { name: "Logs" })[3])
    const logDialog = await screen.findByRole("dialog")
    expect(within(logDialog).getByTestId("log-viewer")).toBeInTheDocument()
    expect(within(logDialog).getByText(/OOMKilled/)).toBeInTheDocument()

    const tsToggle = within(logDialog).getByRole("button", { name: "Timestamps" })
    expect(tsToggle).toHaveAttribute("aria-pressed", "true")
    expect(logDialog.querySelector('[title="2026-11-28T17:32:10Z"]')).not.toBeNull()
    await user.click(tsToggle)
    expect(tsToggle).toHaveAttribute("aria-pressed", "false")
    expect(logDialog.querySelector('[title="2026-11-28T17:32:10Z"]')).toBeNull()
    await user.click(tsToggle)
    expect(tsToggle).toHaveAttribute("aria-pressed", "true")

    await user.click(within(logDialog).getByRole("button", { name: "Close" }))

    await user.click(screen.getAllByRole("button", { name: "Exec" })[0])
    const execDialog = await screen.findByRole("dialog")
    const shellInput = within(execDialog).getByLabelText("Simulated container shell command")
    const shellForm = shellInput.closest("form")!

    for (const cmd of ["help", "ps", "env", "uptime", "unknown", ""]) {
      fireEvent.change(shellInput, { target: { value: cmd } })
      fireEvent.submit(shellForm)
    }
    expect(within(execDialog).getByText(/caddy-edge --foreground/)).toBeInTheDocument()
    expect(within(execDialog).getByText(/COMPOSE_PROJECT=edge-proxy/)).toBeInTheDocument()

    fireEvent.change(shellInput, { target: { value: "clear" } })
    fireEvent.submit(shellForm)
    expect(within(execDialog).queryByText(/caddy-edge --foreground/)).not.toBeInTheDocument()
    await user.click(within(execDialog).getByRole("button", { name: "Close" }))
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())

    const containerSearch = screen.getByPlaceholderText("Search containers, projects, images...")
    await user.type(containerSearch, "zzz-no-match")
    expect(screen.getByText("0 / 8")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Clear filter" }))
    expect(screen.getByText("8")).toBeInTheDocument()
  })

  it("renders Chinese locale copy cleanly", async () => {
    const user = userEvent.setup()
    renderWithLocale(<DemoDockerComposeWorkspace />, "/?lang=zh")

    expect(screen.getByText("2 个正常 · 1 个降级")).toBeInTheDocument()
    expect(screen.getByText("1 个重启中")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "编排栈" })).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "容器列表" }))
    expect(screen.getByText("重启中")).toBeInTheDocument()
    expect(screen.getByText("重启中 (4 次)")).toBeInTheDocument()

    await user.click(screen.getAllByRole("button", { name: "终端" })[3])
    const execDialog = await screen.findByRole("dialog")
    const shellInput = within(execDialog).getByLabelText("模拟容器终端命令")
    fireEvent.change(shellInput, { target: { value: "uptime" } })
    fireEvent.submit(shellInput.closest("form")!)
    expect(within(execDialog).getByText(/up 重启中 \(4 次\)/)).toBeInTheDocument()
  })
})

describe("DemoEdgeHealthWorkspace", () => {
  it("renders endpoints with sparklines, probes on demand, and inspects TLS certs and DNS checks", async () => {
    const user = userEvent.setup()
    renderWithLocale(<DemoEdgeHealthWorkspace />)

    expect(screen.getByRole("heading", { name: "Edge Health" })).toBeInTheDocument()
    expect(screen.getByText("5 / 5")).toBeInTheDocument()
    expect(screen.getByText("https://api.example.com/healthz")).toBeInTheDocument()
    expect(screen.getByText("https://webhook.example.com/ping")).toBeInTheDocument()
    expect(screen.getByText("148ms")).toBeInTheDocument()
    expect(screen.getByRole("img", { name: "https://api.example.com/healthz latency" })).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Probe Now" }))
    expect(screen.getByText("Last probed just now")).toBeInTheDocument()

    await user.type(screen.getByPlaceholderText("Search targets, status..."), "zzz-no-match")
    expect(screen.getByText("0 / 5")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Clear filter" }))

    await user.click(screen.getByRole("button", { name: "TLS Certificates" }))
    await user.type(screen.getByPlaceholderText("Search domains, issuer..."), "zzz-no-match")
    expect(screen.getByText("0 / 4")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Clear filter" }))

    expect(screen.getByText("14d")).toBeInTheDocument()
    await user.click(screen.getByText("api.example.com"))

    const certDialog = await screen.findByRole("dialog")
    expect(within(certDialog).getAllByText("Let's Encrypt R11").length).toBeGreaterThanOrEqual(1)
    expect(within(certDialog).getByText("CN=api.example.com")).toBeInTheDocument()
    expect(within(certDialog).getByText("api-v2.example.com")).toBeInTheDocument()
    expect(within(certDialog).getByText("14 days")).toBeInTheDocument()
    await user.click(within(certDialog).getByRole("button", { name: "Close" }))

    await user.click(screen.getByRole("button", { name: "DNS Checks" }))
    expect(screen.getByText("203.0.113.10")).toBeInTheDocument()
    expect(screen.getByText("edge.example.com")).toBeInTheDocument()
    expect(screen.getByText("203.0.113.20")).toBeInTheDocument()
    await user.type(screen.getByPlaceholderText("Search hostnames, resolvers, answers..."), "zzz-no-match")
    expect(screen.getByText("0 / 3")).toBeInTheDocument()
  })

  it("renders Edge Health in Chinese locale", async () => {
    const user = userEvent.setup()
    renderWithLocale(<DemoEdgeHealthWorkspace />, "/?lang=zh")

    expect(screen.getByRole("heading", { name: "边缘拨测" })).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "立即拨测" }))
    expect(screen.getByText("刚刚完成拨测")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "TLS 证书" }))
    expect(screen.getByText("console.example.com")).toBeInTheDocument()
  })
})

describe("DemoStorageBackupWorkspace", () => {
  it("renders mountpoints, checks on demand, and inspects pool and backup SLA diagnostics", async () => {
    const user = userEvent.setup()
    renderWithLocale(<DemoStorageBackupWorkspace />)

    expect(screen.getByRole("heading", { name: "Storage & Backup" })).toBeInTheDocument()
    expect(screen.getByText("/mnt/nas-media")).toBeInTheDocument()
    expect(screen.getByText("/mnt/archive-smb")).toBeInTheDocument()
    expect(within(screen.getByTestId("data-table")).getAllByText("sentinel OK")).toHaveLength(4)

    await user.click(screen.getByRole("button", { name: "Check Now" }))
    expect(screen.getByText("Checked just now")).toBeInTheDocument()

    await user.type(screen.getByPlaceholderText("Search mountpoints, filesystems..."), "zzz-no-match")
    expect(screen.getByText("0 / 4")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Clear filter" }))

    await user.click(screen.getByRole("button", { name: "Storage Pools" }))
    expect(screen.getByText("tank-nvme")).toBeInTheDocument()
    await user.click(screen.getByText("archive-hdd"))
    const poolDialog = await screen.findByRole("dialog")
    expect(within(poolDialog).getByText(/2 checksum errors repaired/)).toBeInTheDocument()
    await user.click(within(poolDialog).getByRole("button", { name: "Close" }))

    await user.click(screen.getByText("tank-nvme"))
    const healthyPoolDialog = await screen.findByRole("dialog")
    expect(within(healthyPoolDialog).getByText(/zero checksum or read errors/)).toBeInTheDocument()
    await user.click(within(healthyPoolDialog).getByRole("button", { name: "Close" }))

    await user.click(screen.getByRole("button", { name: "Backup SLA" }))
    const backupTable = screen.getByTestId("data-table")
    expect(within(backupTable).getByText("pve-nightly-pbs")).toBeInTheDocument()
    expect(within(backupTable).getByText("k8s-etcd-snapshot")).toBeInTheDocument()
    await user.click(within(backupTable).getByText("offsite-restic-media"))

    const backupDialog = await screen.findByRole("dialog")
    expect(within(backupDialog).getByText(/\/mnt\/archive-smb\/restic\/media-repo/)).toBeInTheDocument()
    expect(within(backupDialog).getByText("2.7 TiB")).toBeInTheDocument()
    expect(within(backupDialog).getAllByText("52h / 48h max").length).toBeGreaterThanOrEqual(1)
    await user.click(within(backupDialog).getByRole("button", { name: "Close" }))
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())

    await user.type(screen.getByPlaceholderText("Search backup targets, status..."), "zzz-no-match")
    expect(screen.getByText("0 / 3")).toBeInTheDocument()
  })

  it("renders Storage & Backup in Chinese locale", async () => {
    const user = userEvent.setup()
    renderWithLocale(<DemoStorageBackupWorkspace />, "/?lang=zh")

    expect(screen.getByRole("heading", { name: "存储与备份" })).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "立即检查" }))
    expect(screen.getByText("刚刚完成检查")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "存储池" }))
    await user.click(screen.getByText("archive-hdd"))
    expect(await screen.findByRole("dialog")).toHaveTextContent("SMART")
  })
})

describe("createDemoRunbookTransport + SchemaRunbookWorkspace", () => {
  it("runs safe, reversible, and destructive runbooks, inspects recent runs, and rejects token replay", async () => {
    const user = userEvent.setup()
    const transport = createDemoRunbookTransport()
    expect(transport.streamUrl).toBeUndefined()

    renderWithLocale(<SchemaRunbookWorkspace plugin={RUNBOOK_PLUGIN} transport={transport} />)
    expect(await screen.findByRole("heading", { name: "Python Operations Runbooks" })).toBeInTheDocument()

    // Action 1: confirm:false immediate execution
    await user.click(screen.getByRole("button", { name: "Run Action" }))
    const output1 = await screen.findByTestId("runbook-output-panel")
    expect(within(output1).getByText("demo-run-003")).toBeInTheDocument()
    expect(within(output1).getByText("audit: demo-audit-3")).toBeInTheDocument()
    expect(within(output1).getByText(/"p95_latency_ms": 21/)).toBeInTheDocument()

    // Action 2: confirm:true through ConfirmActionDialog
    await user.click(screen.getByRole("button", { name: /Purge Edge Cache Namespace/ }))
    await user.selectOptions(screen.getByLabelText(/Namespace/), "static-assets")
    await user.click(screen.getByRole("button", { name: "Preview & Run" }))

    const purgeDialog = await screen.findByRole("dialog")
    expect(within(purgeDialog).getByRole("note")).toHaveTextContent(/Live cache entries will be evicted/)
    await user.click(within(purgeDialog).getByRole("button", { name: "Confirm" }))

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
    const output2 = await screen.findByTestId("runbook-output-panel")
    expect(within(output2).getByText("Purged 384 keys in static-assets")).toBeInTheDocument()
    expect(within(screen.getByTestId("runbook-recent-runs")).getByText("demo-run-004")).toBeInTheDocument()

    // Action 3: destructive typed confirmation
    await user.click(screen.getByRole("button", { name: /Drain Regional Traffic/ }))
    await user.type(screen.getByLabelText(/Reason/), "CHG-402 edge POP maintenance")
    await user.click(screen.getByRole("button", { name: "Preview & Run" }))

    const drainDialog = await screen.findByRole("dialog")
    await user.type(within(drainDialog).getByRole("textbox"), "us-east")
    await user.click(within(drainDialog).getByRole("button", { name: "Confirm" }))

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
    const output3 = await screen.findByTestId("runbook-output-panel")
    expect(within(output3).getByText(/Drained us-east ingress traffic/)).toBeInTheDocument()

    // Inspect historical run from initial recent_runs
    const recentTable = screen.getByTestId("runbook-recent-runs")
    await user.click(within(recentTable).getByText("demo-run-001"))
    const outputHist = await screen.findByTestId("runbook-output-panel")
    expect(within(outputHist).getByText(/Checked 4 services and 2 upstream providers/)).toBeInTheDocument()
  })

  it("enforces single-use preview tokens, dry-run mode, error branches, and ZH locale", async () => {
    const transport = createDemoRunbookTransport()

    const preview = await transport.previewAction("ops_runbooks", "cache.purge_namespace", {
      namespace: "edge-api",
      dry_run: true,
      max_keys: 120,
    })
    expect(preview.token).toBe("example-demo-token-1")
    expect(preview.warnings).toEqual([])

    const firstExec = await transport.executeAction("ops_runbooks", "cache.purge_namespace", preview.token)
    expect(firstExec.status).toBe("succeeded")
    expect(firstExec.result).toMatchObject({ dry_run: true, evicted_keys: 0 })

    await expect(
      transport.executeAction("ops_runbooks", "cache.purge_namespace", preview.token),
    ).rejects.toThrow(/already consumed/)
    await expect(
      transport.previewAction("ops_runbooks", "unknown.action", {}),
    ).rejects.toThrow(/Unknown demo runbook action/)
    await expect(
      transport.getRun?.("ops_runbooks", "missing-run"),
    ).rejects.toThrow(/not found/)

    const healthPreview = await transport.previewAction("ops_runbooks", "service.health_check", {
      include_dependencies: false,
    })
    const healthExec = await transport.executeAction("ops_runbooks", "service.health_check", healthPreview.token)
    expect(healthExec.result).toMatchObject({ include_dependencies: false })

    const fallbackCachePreview = await transport.previewAction("ops_runbooks", "cache.purge_namespace", {})
    const fallbackCacheExec = await transport.executeAction(
      "ops_runbooks",
      "cache.purge_namespace",
      fallbackCachePreview.token,
    )
    expect(fallbackCacheExec.result).toMatchObject({ namespace: "edge-api", max_keys: 1000 })

    const fallbackDrainPreview = await transport.previewAction("ops_runbooks", "traffic.drain_region", {})
    const fallbackDrainExec = await transport.executeAction(
      "ops_runbooks",
      "traffic.drain_region",
      fallbackDrainPreview.token,
    )
    expect(fallbackDrainExec.result).toMatchObject({ region: "us-east", grace_seconds: 30, reason: "Maintenance" })

    renderWithLocale(<SchemaRunbookWorkspace plugin={RUNBOOK_PLUGIN} transport={transport} />, "/?lang=zh")
    expect(await screen.findByRole("heading", { name: "Python 运维手册" })).toBeInTheDocument()
  })
})
