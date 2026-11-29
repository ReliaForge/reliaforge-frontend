import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { DemoAuditWorkspace, DemoObservabilityWorkspace } from "@/demo/demoObservability"
import { LocaleProvider } from "@/i18n/LocaleProvider"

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

function renderObservability(initialEntry = "/") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <LocaleProvider>
        <DemoObservabilityWorkspace />
      </LocaleProvider>
    </MemoryRouter>,
  )
}

function renderAudit(initialEntry = "/") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <LocaleProvider>
        <DemoAuditWorkspace />
      </LocaleProvider>
    </MemoryRouter>,
  )
}

describe("DemoObservabilityWorkspace v3 (4-pillar)", () => {
  it("renders all 4 healthy connectors and Metrics as the default tab with Top Consumers and Diagnostic PromQL", async () => {
    const user = userEvent.setup()
    renderObservability()

    const connectors = screen.getByTestId("observability-connectors")
    for (const name of ["Prometheus", "Loki", "Tempo", "Hubble", "Alertmanager"]) {
      expect(within(connectors).getByText(name)).toBeInTheDocument()
    }

    // Default tab is Metrics without needing to click
    expect(screen.getByText("Cluster CPU")).toBeInTheDocument()
    expect(screen.getByText("Cluster Memory")).toBeInTheDocument()
    expect(screen.getByText("P95 Latency")).toBeInTheDocument()
    expect(screen.getByText("Error Rate")).toBeInTheDocument()

    // Top Consumers 2x2 Grid with aligned rows and K8s Pod links
    const topGrid = screen.getByTestId("top-consumers-grid")
    expect(within(topGrid).getByText("Top Memory Pods")).toBeInTheDocument()
    expect(within(topGrid).getByText("Top CPU Pods")).toBeInTheDocument()
    expect(within(topGrid).getByText("Pod Restarts (24h)")).toBeInTheDocument()
    expect(within(topGrid).getByText("Filesystem Usage")).toBeInTheDocument()
    expect(within(topGrid).getByText("482.0 MiB")).toBeInTheDocument()
    expect(within(topGrid).getByText("412m")).toBeInTheDocument()
    expect(within(topGrid).getByText("74.2%")).toBeInTheDocument()

    const podLinks = within(screen.getByTestId("top-consumers-memory")).getAllByRole("link")
    expect(podLinks.length).toBe(4)
    expect(podLinks[0]).toHaveAttribute("href", "/p/kubernetes")

    // Curated Diagnostic PromQL keeps single "24h" button compatibility
    expect(screen.getAllByRole("button", { name: "24h" })).toHaveLength(1)
    await user.click(screen.getByRole("button", { name: "CPU Throttling" }))
    expect(screen.getByText(/container_cpu_cfs_throttled_periods_total/)).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "24h" }))
    expect(screen.getByText("1.5%")).toBeInTheDocument()
  })

  it("supports PromQL Explorer presets, range select, Range/Instant toggle, custom queries, and Scrape Targets filtering", async () => {
    const user = userEvent.setup()
    renderObservability()

    const explorer = screen.getByTestId("promql-explorer-panel")
    expect(within(explorer).getByTestId("promql-range-chart")).toBeInTheDocument()
    expect(within(explorer).getByTestId("promql-series-table")).toBeInTheDocument()

    await user.click(within(explorer).getByRole("button", { name: "Pod Memory" }))
    expect(within(explorer).getByTestId("promql-query-input")).toHaveValue(
      'sum by (pod) (container_memory_working_set_bytes{namespace="checkout"})',
    )
    expect(within(explorer).getByTestId("promql-series-table")).toHaveTextContent("482.0 MiB")

    await user.selectOptions(within(explorer).getByTestId("promql-range-select"), "24h")
    expect(within(explorer).getByTestId("promql-range-chart")).toHaveTextContent("07:15 -1d")

    await user.click(within(explorer).getByRole("button", { name: "Instant" }))
    expect(within(explorer).getByTestId("promql-instant-table")).toBeInTheDocument()
    expect(within(explorer).queryByTestId("promql-range-chart")).not.toBeInTheDocument()

    await user.click(within(explorer).getByRole("button", { name: "Range" }))
    const queryInput = within(explorer).getByTestId("promql-query-input")
    await user.clear(queryInput)
    await user.type(queryInput, "rate(custom_worker_jobs_total[5m])")
    await user.click(within(explorer).getByRole("button", { name: "Run" }))
    expect(within(explorer).getByTestId("promql-series-table")).toHaveTextContent('instance="k8s-node-01"')

    await user.clear(queryInput)
    await user.click(within(explorer).getByRole("button", { name: "Run" }))
    expect(within(explorer).getByText("Enter a PromQL query")).toBeInTheDocument()

    // Scrape Targets Health
    const targetsPanel = screen.getByTestId("scrape-targets-panel")
    const targetsTable = within(targetsPanel).getByTestId("scrape-targets-table")
    expect(within(targetsTable).getByText("metrics-relay")).toBeInTheDocument()
    expect(within(targetsTable).getByText("kube-state-metrics")).toBeInTheDocument()

    await user.click(within(targetsPanel).getByRole("button", { name: "Down" }))
    expect(within(targetsTable).getByText("metrics-relay")).toBeInTheDocument()
    expect(within(targetsTable).queryByText("kube-state-metrics")).not.toBeInTheDocument()

    await user.click(within(targetsPanel).getByRole("button", { name: "Up" }))
    expect(within(targetsTable).queryByText("metrics-relay")).not.toBeInTheDocument()
    expect(within(targetsTable).getByText("kube-state-metrics")).toBeInTheDocument()

    await user.click(within(targetsPanel).getByRole("button", { name: "All" }))
    expect(within(targetsTable).getByText("metrics-relay")).toBeInTheDocument()
  })

  it("renders Log Volume Histogram, structured log inspection with + Filter chips, and trace_id jump to TraceWaterfallSheet", async () => {
    const user = userEvent.setup()
    renderObservability()

    await user.click(screen.getByRole("button", { name: "Logs" }))
    const histogram = screen.getByTestId("log-volume-histogram")
    expect(within(histogram).getByText(/Total:/)).toBeInTheDocument()

    // Hover and click histogram bucket 07:08
    const bucket0708 = within(histogram).getByTestId("log-bucket-07:08")
    fireEvent.mouseEnter(bucket0708)
    expect(within(histogram).getByTestId("log-histogram-tooltip")).toHaveTextContent("07:08 · E:6 W:14 I:190")
    await user.click(bucket0708)
    expect(screen.getByTestId("logs-count")).toHaveTextContent("2 / 12")
    await user.click(within(histogram).getByRole("button", { name: "Clear bucket" }))
    expect(screen.getByTestId("logs-count")).toHaveTextContent("12 / 12")

    // Expand structured log row and click + Filter chip
    await user.click(screen.getByTestId("log-expand-log-5"))
    const detail = screen.getByTestId("log-detail-log-5")
    expect(within(detail).getByText("Labels")).toBeInTheDocument()
    expect(within(detail).getByText("Parsed Fields")).toBeInTheDocument()
    await user.click(within(detail).getByRole("button", { name: /namespace=checkout/ }))
    expect(screen.getByTestId("log-active-filters")).toHaveTextContent("namespace=checkout")
    expect(screen.getByTestId("logs-count")).toHaveTextContent("3 / 12")

    await user.click(within(screen.getByTestId("log-active-filters")).getByRole("button", { name: "Clear filters" }))
    expect(screen.getByTestId("logs-count")).toHaveTextContent("12 / 12")

    // Click trace_id pill -> jumps straight to Traces tab and opens TraceWaterfallSheet
    await user.click(screen.getByTestId("log-trace-pill-log-5"))
    const sheet = await screen.findByTestId("trace-waterfall-sheet")
    expect(within(sheet).getByText("ingress-gateway · POST /v1/checkout/confirm")).toBeInTheDocument()
    expect(within(sheet).getByTestId("trace-waterfall-gantt")).toBeInTheDocument()
  })

  it("filters Traces, supports direct lookup, inspects OTel span attributes, and jumps to Correlated Logs", async () => {
    const user = userEvent.setup()
    renderObservability()

    await user.click(screen.getByRole("button", { name: "Traces" }))
    const tracesTable = screen.getByTestId("traces-table")
    expect(within(tracesTable).getByText("POST /v1/checkout/confirm")).toBeInTheDocument()
    expect(within(tracesTable).getByText("POST /v1/charges")).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText("Filter trace status"), "error")
    expect(within(tracesTable).getByText("POST /v1/checkout/confirm")).toBeInTheDocument()
    expect(within(tracesTable).queryByText("POST /v1/charges")).not.toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText("Filter trace status"), "all")
    await user.type(screen.getByLabelText("Minimum trace duration ms"), "300")
    expect(within(tracesTable).getByText("jobs.hydrate_cart")).toBeInTheDocument()
    expect(within(tracesTable).queryByText("POST /v1/checkout/confirm")).not.toBeInTheDocument()
    await user.clear(screen.getByLabelText("Minimum trace duration ms"))

    // Direct Trace ID lookup (unknown -> status banner, known -> opens waterfall)
    const lookupInput = screen.getByLabelText("Lookup trace ID")
    await user.type(lookupInput, "deadbeef")
    await user.click(screen.getByRole("button", { name: "Inspect" }))
    expect(screen.getByRole("status")).toHaveTextContent(/No trace matched/)

    await user.clear(lookupInput)
    await user.type(lookupInput, "3a9d1e7f")
    await user.click(screen.getByRole("button", { name: "Inspect" }))
    const chargesSheet = await screen.findByTestId("trace-waterfall-sheet")
    expect(within(chargesSheet).getByText("ingress-gateway · POST /v1/charges")).toBeInTheDocument()
    await user.click(within(chargesSheet).getByRole("button", { name: "Close" }))
    await waitFor(() => expect(screen.queryByTestId("trace-waterfall-sheet")).not.toBeInTheDocument())

    // Click row to open TraceWaterfallSheet, inspect span attributes, and jump to Correlated Logs
    await user.click(within(tracesTable).getByText("POST /v1/checkout/confirm"))
    const sheet = await screen.findByTestId("trace-waterfall-sheet")
    expect(within(sheet).getByText("[REDACTED]")).toBeInTheDocument()

    await user.click(within(sheet).getByTestId("waterfall-span-a100000000000003"))
    const inspector = within(sheet).getByTestId("span-inspector-panel")
    expect(within(inspector).getByText(/OOMKilled exitCode=137/)).toBeInTheDocument()

    await user.click(within(inspector).getByRole("button", { name: "Correlated Logs" }))
    await waitFor(() => expect(screen.queryByTestId("trace-waterfall-sheet")).not.toBeInTheDocument())

    expect(screen.getByTestId("log-active-filters")).toHaveTextContent("trace_id=7b3f9a1c4e2d8051a6c3e91f4b7d2081")
    expect(screen.getByTestId("log-active-filters")).toHaveTextContent("pod=checkout-worker-6d81a-9q2w")
    expect(screen.getByTestId("logs-count")).toHaveTextContent("2 / 12")
  })

  it("supports Alerts Triage sheet and Prometheus Rule Defense Matrix jumping to PromQL Explorer", async () => {
    const user = userEvent.setup()
    renderObservability()

    await user.click(screen.getByRole("button", { name: "Alerts" }))
    expect(screen.getByText("NodeDiskMaintenance")).toBeInTheDocument()
    expect(screen.getAllByText("KubePodCrashLooping").length).toBeGreaterThanOrEqual(1)

    await user.click(screen.getByRole("button", { name: "Triage" }))
    const triageDialog = await screen.findByRole("dialog")
    const hrefs = within(triageDialog).getAllByRole("link").map((el) => el.getAttribute("href"))
    expect(hrefs).toEqual(["/p/kubernetes", "/p/gitops_argocd", "/p/proxmox"])
    await user.click(within(triageDialog).getByRole("button", { name: "Close" }))
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())

    const rulesPanel = screen.getByTestId("rules-matrix-panel")
    const rulesTable = within(rulesPanel).getByTestId("rules-matrix-table")
    await user.click(within(rulesPanel).getByRole("button", { name: "Pending" }))
    expect(within(rulesTable).getByText("CheckoutMemoryPressure")).toBeInTheDocument()
    expect(within(rulesTable).queryByText("HighHttp5xxRatio")).not.toBeInTheDocument()

    await user.click(within(rulesPanel).getByRole("button", { name: "Recording" }))
    expect(within(rulesTable).getByText("namespace:container_cpu:rate5m")).toBeInTheDocument()

    await user.click(within(rulesPanel).getByRole("button", { name: "Healthy" }))
    expect(within(rulesTable).getByText("HighHttp5xxRatio")).toBeInTheDocument()

    const runButtons = within(rulesTable).getAllByRole("button", { name: "Run in PromQL Explorer" })
    await user.click(runButtons[0])

    // Switched to Metrics tab and loaded HighHttp5xxRatio expr into PromQL Explorer
    const explorer = screen.getByTestId("promql-explorer-panel")
    expect(within(explorer).getByTestId("promql-query-input")).toHaveValue(
      'sum by (service) (rate(http_requests_total{status=~"5.."}[5m]))',
    )
    expect(within(explorer).getByTestId("promql-series-table")).toHaveTextContent('service="checkout-worker"')
  })

  it("renders Chinese locale across all 4 pillars and cross-pillar jumps cleanly", async () => {
    const user = userEvent.setup()
    renderObservability("/?lang=zh")

    expect(screen.getByRole("heading", { name: "可观测性" })).toBeInTheDocument()
    expect(screen.getByText("集群 CPU")).toBeInTheDocument()
    expect(screen.getByText("内存消耗 Top Pods")).toBeInTheDocument()
    expect(screen.getByText("PromQL 即席查询")).toBeInTheDocument()
    expect(screen.getByText("抓取目标健康度")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "日志查询" }))
    expect(screen.getByText("日志流量分布")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "链路追踪" }))
    expect(screen.getByText("分布式链路列表")).toBeInTheDocument()
    await user.click(within(screen.getByTestId("traces-table")).getByText("POST /v1/checkout/confirm"))
    const sheet = await screen.findByTestId("trace-waterfall-sheet")
    await user.click(within(sheet).getByRole("button", { name: "查看关联日志" }))
    expect(screen.getByTestId("log-active-filters")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "告警与静默" }))
    expect(screen.getByText("Prometheus 规则防御矩阵")).toBeInTheDocument()
    const runZh = within(screen.getByTestId("rules-matrix-table")).getAllByRole("button", { name: "在指标页运行" })
    await user.click(runZh[0])
    expect(screen.getByTestId("promql-explorer-panel")).toBeInTheDocument()
  })

  it("supports ?tab= query param initialization, responsive PromQL SVG, and steady-height hover readout", async () => {
    const user = userEvent.setup()

    const logsView = renderObservability("/?tab=logs")
    expect(screen.getByTestId("log-volume-histogram")).toBeInTheDocument()
    logsView.unmount()

    const tracesView = renderObservability("/?tab=traces")
    expect(screen.getByTestId("traces-table")).toBeInTheDocument()
    tracesView.unmount()

    const flowView = renderObservability("/?tab=service_map")
    expect(screen.getByTestId("service-flow-map-panel")).toBeInTheDocument()
    flowView.unmount()

    const alertsView = renderObservability("/?tab=alerts")
    expect(screen.getByText("NodeDiskMaintenance")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Metrics" }))
    expect(screen.getByTestId("promql-range-chart")).toBeInTheDocument()
    alertsView.unmount()

    renderObservability("/?tab=invalid")
    const chartCard = screen.getByTestId("promql-range-chart")
    const svg = within(chartCard).getByRole("img", { name: "PromQL range chart" })
    expect(svg).toHaveAttribute("preserveAspectRatio", "none")
    expect(svg.getAttribute("class")).toContain("w-full")

    const readout = within(chartCard).getByTestId("promql-hover-readout")
    expect(readout.className).toContain("min-h-[1.5rem]")
    expect(readout).toHaveTextContent("Hover chart to inspect sample values")

    fireEvent.mouseEnter(within(chartCard).getByTestId("promql-point-2"))
    expect(readout).toHaveTextContent("0.41 cores")
    fireEvent.mouseLeave(svg.parentElement!)
    expect(readout).toHaveTextContent("Hover chart to inspect sample values")
  })

  it("supports Cilium Hubble eBPF Service Flow Map, Dropped & Errors Only filter, node/edge inspector, and Logs/Traces jumps in EN & ZH", async () => {
    const user = userEvent.setup()
    const enView = renderObservability()

    await user.click(screen.getByRole("button", { name: "Service Map" }))
    const flowPanel = screen.getByTestId("service-flow-map-panel")
    expect(within(flowPanel).getByTestId("flow-source-badge")).toHaveTextContent("Cilium Hubble eBPF")
    expect(within(flowPanel).getByTestId("flow-summary-stats")).toHaveTextContent("118.0 /s")
    expect(within(flowPanel).getByTestId("flow-node-platform/ingress-gateway")).toBeInTheDocument()
    expect(within(flowPanel).getByTestId("flow-node-checkout/checkout-worker")).toBeInTheDocument()
    expect(within(flowPanel).getByTestId("flow-node-payments/payments-api")).toBeInTheDocument()
    expect(within(flowPanel).getByTestId("flow-node-payments/ledger-sync")).toBeInTheDocument()
    expect(within(flowPanel).getByTestId("flow-node-payments/postgres-proxy")).toBeInTheDocument()
    expect(within(flowPanel).getByTestId("flow-node-checkout/redis-cache")).toBeInTheDocument()
    expect(within(flowPanel).queryByTestId("flow-node-kube-system/coredns")).not.toBeInTheDocument()

    // Toggle Hide system noise OFF -> reveals coredns & prometheus
    await user.click(within(flowPanel).getByTestId("flow-hide-noise-pill"))
    expect(within(flowPanel).getByTestId("flow-node-kube-system/coredns")).toBeInTheDocument()
    expect(within(flowPanel).getByTestId("flow-node-monitoring/prometheus")).toBeInTheDocument()
    await user.click(within(flowPanel).getByTestId("flow-hide-noise-pill"))
    expect(within(flowPanel).queryByTestId("flow-node-kube-system/coredns")).not.toBeInTheDocument()

    // Switch time window -> scales flow counts
    await user.selectOptions(within(flowPanel).getByTestId("flow-window-select"), "15m")
    expect(within(flowPanel).getByTestId("flow-edge-pill-edge-gw-payments")).toHaveTextContent("1458")
    await user.selectOptions(within(flowPanel).getByTestId("flow-window-select"), "5m")
    expect(within(flowPanel).getByTestId("flow-edge-pill-edge-gw-payments")).toHaveTextContent("486")

    // Namespace filter -> checkout keeps connected cross-namespace edges
    await user.selectOptions(within(flowPanel).getByTestId("flow-namespace-select"), "checkout")
    expect(within(flowPanel).getByTestId("flow-node-checkout/checkout-worker")).toBeInTheDocument()
    expect(within(flowPanel).queryByTestId("flow-node-payments/ledger-sync")).not.toBeInTheDocument()
    await user.selectOptions(within(flowPanel).getByTestId("flow-namespace-select"), "")

    // Toggle Dropped & Errors Only ON -> isolates anomalous paths
    await user.click(within(flowPanel).getByTestId("flow-anomalies-pill"))
    expect(within(flowPanel).queryByTestId("flow-node-payments/payments-api")).not.toBeInTheDocument()
    expect(within(flowPanel).getByTestId("flow-node-checkout/checkout-worker")).toBeInTheDocument()
    expect(within(flowPanel).getByTestId("flow-records-table")).toHaveTextContent("POLICY_DENIED")
    expect(within(flowPanel).getByTestId("flow-records-table")).not.toHaveTextContent("POST /v1/charges")
    await user.click(within(flowPanel).getByTestId("flow-anomalies-pill"))
    expect(within(flowPanel).getByTestId("flow-node-payments/payments-api")).toBeInTheDocument()

    // Click dropped edge -> populates inspector with protocol/port, verdict, policy, RPS, error rate, p99
    await user.click(within(flowPanel).getByTestId("flow-edge-pill-edge-checkout-pg"))
    const summary = within(flowPanel).getByTestId("flow-inspector-summary")
    expect(summary).toHaveTextContent("TCP :5432")
    expect(summary).toHaveTextContent("DROPPED (POLICY_DENIED)")
    expect(summary).toHaveTextContent("4.0 req/s")
    expect(summary).toHaveTextContent("37.5%")
    expect(summary).toHaveTextContent("118.4 ms")
    expect(within(flowPanel).getByTestId("flow-records-table")).toHaveTextContent("cnp/payments-pg-egress-allowlist")

    // Click node -> inspect Pod Logs & Correlated Traces sub-tabs, then jump to Logs tab
    await user.click(within(flowPanel).getByTestId("flow-node-checkout/checkout-worker"))
    await user.click(within(flowPanel).getByTestId("flow-inspector-tab-traces"))
    expect(within(flowPanel).getByTestId("flow-inspector-traces")).toHaveTextContent("POST /v1/checkout/confirm")
    await user.click(within(flowPanel).getByTestId("flow-inspector-tab-logs"))
    expect(within(flowPanel).getByTestId("flow-inspector-logs")).toHaveTextContent("checkout-worker-6d81a-9q2w")

    await user.click(within(flowPanel).getByTestId("flow-jump-logs-btn"))
    expect(screen.getByTestId("log-active-filters")).toHaveTextContent("namespace=checkout")
    expect(screen.getByTestId("log-active-filters")).toHaveTextContent("app=checkout-worker")
    expect(screen.getByTestId("logs-count")).toHaveTextContent("3 / 12")

    // Jump back to Service Map -> select payments-api -> View Traces -> pre-filters Traces tab
    await user.click(screen.getByRole("button", { name: "Service Map" }))
    await user.click(screen.getByTestId("flow-node-payments/payments-api"))
    await user.click(screen.getByTestId("flow-jump-traces-btn"))
    expect(screen.getByLabelText("Filter trace service")).toHaveValue("payments-api")
    expect(within(screen.getByTestId("traces-table")).getByText("POST /v1/charges")).toBeInTheDocument()
    expect(within(screen.getByTestId("traces-table")).queryByText("jobs.hydrate_cart")).not.toBeInTheDocument()
    enView.unmount()

    // Chinese locale coverage for Service Map
    renderObservability("/?lang=zh&tab=service_map")
    const zhPanel = screen.getByTestId("service-flow-map-panel")
    expect(screen.getByRole("button", { name: "服务链路" })).toHaveAttribute("aria-pressed", "true")
    expect(within(zhPanel).getByTestId("flow-source-badge")).toHaveTextContent("Cilium Hubble eBPF")
    expect(within(zhPanel).getByTestId("flow-hide-noise-pill")).toHaveTextContent("隐藏系统采集噪音")
    expect(within(zhPanel).getByTestId("flow-anomalies-pill")).toHaveTextContent("仅看异常")
    await user.click(within(zhPanel).getByTestId("flow-edge-pill-edge-checkout-pg"))
    expect(within(zhPanel).getByTestId("flow-jump-logs-btn")).toHaveTextContent("查看日志")
    expect(within(zhPanel).getByTestId("flow-jump-traces-btn")).toHaveTextContent("查看链路")
    await user.click(within(zhPanel).getByTestId("flow-jump-logs-btn"))
    expect(screen.getByTestId("log-active-filters")).toHaveTextContent("app=postgres-proxy")
  })
})

describe("DemoAuditWorkspace", () => {
  it("localizes risk badges in EN/ZH and copies event ID and JSON in detail sheet", async () => {
    const user = userEvent.setup()
    const enView = renderAudit("/?lang=en")

    await user.click(screen.getByText("proxmox.lxc_terminal"))
    const enDialog = await screen.findByRole("dialog")
    expect(within(enDialog).getByText("Sensitive")).toBeInTheDocument()
    expect(within(enDialog).queryByText("sensitive")).not.toBeInTheDocument()

    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } })

    await user.click(within(enDialog).getByRole("button", { name: "Copy ID" }))
    expect(writeText).toHaveBeenCalledWith("4823")
    expect(within(enDialog).getByRole("button", { name: "Copied" })).toBeInTheDocument()

    await user.click(within(enDialog).getByRole("button", { name: "Copy JSON" }))
    expect(writeText).toHaveBeenLastCalledWith(expect.stringContaining('"action": "proxmox.lxc_terminal"'))
    enView.unmount()

    renderAudit("/?lang=zh")
    await user.click(screen.getByText("proxmox.lxc_terminal"))
    const zhDialog = await screen.findByRole("dialog")
    expect(within(zhDialog).getByText("敏感")).toBeInTheDocument()
    expect(within(zhDialog).getByRole("button", { name: "复制 ID" })).toBeInTheDocument()
    expect(within(zhDialog).getByRole("button", { name: "复制 JSON" })).toBeInTheDocument()
  })
})
