import { cleanup, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom"
import { afterEach, describe, expect, it, vi } from "vitest"
import { createDemoRunbookTransport } from "@/demo/demoRunbookTransport"
import { LocaleProvider } from "@/i18n/LocaleProvider"
import { SchemaRunbookWorkspace } from "@/pages/SchemaRunbookWorkspace"
import type { PluginView } from "@/types/plugin"
import {
  createHttpRunbookTransport,
  type RunbookExecuteResponse,
  type RunbookPreviewResponse,
  type RunbookRunDetailResponse,
  type RunbookSpecResponse,
  type SchemaRunbookTransport,
} from "@/types/runbook"

const basePlugin: PluginView = {
  id: "runbook",
  name: "Runbook Ops",
  version: "1.0.0",
  description: "Schema-driven operational runbooks",
  api_version: "v1",
  state: "running",
  available_actions: ["stop", "restart"],
  dependencies: [],
  capabilities: ["runbook.preview"],
  settings_schema: {},
  frontend: {
    category: "Operations",
    ui_mode: "schema",
    nav: [{ label: "Runbooks", label_zh: "运维手册", path: "", icon: "terminal", order: 30, section: "operations" }],
    provides_themes: [],
    entry_url: null,
    style_url: null,
  },
  health: { status: "healthy", details: null },
}

const fullSpec: RunbookSpecResponse = {
  plugin_id: "runbook",
  title: "Operations Runbooks",
  title_zh: "运维操作手册",
  description: "Execute safe, reversible, and destructive runbooks.",
  description_zh: "执行安全、可逆与高危运维操作。",
  actions: [
    {
      id: "service.health_check",
      title: "Health Snapshot",
      title_zh: "服务健康巡检",
      description: "Inspect service health without side effects.",
      description_zh: "只读检查服务健康状态。",
      risk: "safe",
      minimum_role: "viewer",
      confirm: false,
      parameters_schema: { type: "object", properties: {} },
    },
    {
      id: "cache.purge",
      title: "Purge Cache Namespace",
      title_zh: "清理缓存命名空间",
      description: "Evict keys across edge cache pools.",
      description_zh: "清理边缘缓存池中的键。",
      risk: "reversible",
      minimum_role: "operator",
      confirm: true,
      parameters_schema: {
        type: "object",
        required: ["namespace", "threshold"],
        properties: {
          namespace: {
            title: "Namespace",
            type: "string",
            enum: ["edge-api", "static-assets", "session-index"],
            description: "Target cache namespace",
          },
          dry_run: {
            title: "Dry Run",
            type: "boolean",
            default: false,
            description: "Preview keys without deleting",
          },
          max_keys: {
            title: "Max Keys",
            type: "integer",
            default: 500,
            minimum: 1,
            maximum: 5000,
          },
          threshold: {
            title: "Hit Rate Threshold",
            type: "number",
            minimum: 0,
            maximum: 1,
          },
          note: {
            title: "Operator Note",
            anyOf: [{ type: "string", minLength: 3, maxLength: 80 }, { type: "null" }],
            default: null,
            description: "Optional audit note",
          },
          tags: {
            title: "Tags",
            type: "array",
            items: { type: "string" },
            default: ["edge"],
          },
        },
      },
    },
    {
      id: "traffic.drain_region",
      title: "Drain Regional Traffic",
      title_zh: "摘除区域流量",
      description: "Shift live traffic away from a region.",
      description_zh: "将线上流量从指定区域切走。",
      risk: "destructive",
      minimum_role: "admin",
      confirm: true,
      parameters_schema: {
        type: "object",
        required: ["region", "reason"],
        properties: {
          region: {
            title: "Region",
            type: "string",
            enum: ["us-east", "eu-central"],
          },
          reason: {
            title: "Reason",
            type: "string",
            minLength: 3,
          },
        },
      },
    },
  ],
  recent_runs: [
    {
      run_id: "run-001",
      action_id: "service.health_check",
      actor: "alice@example.com",
      status: "succeeded",
      started_at: "2026-11-28T10:00:00Z",
      finished_at: "2026-11-28T10:00:02Z",
      summary: "All upstream probes healthy",
    },
  ],
}

class MockEventSource {
  static instances: MockEventSource[] = []
  onmessage: ((event: MessageEvent<string>) => void) | null = null
  onerror: (() => void) | null = null
  onopen: (() => void) | null = null
  constructor(public url: string) {
    MockEventSource.instances.push(this)
  }
  addEventListener() {}
  removeEventListener() {}
  close() {}
}

function renderWorkspace(
  transport: SchemaRunbookTransport,
  initialEntry = "/p/runbook",
  plugin = basePlugin,
) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <LocaleProvider>
        <SchemaRunbookWorkspace plugin={plugin} transport={transport} />
      </LocaleProvider>
    </MemoryRouter>,
  )
}

afterEach(() => {
  cleanup()
  MockEventSource.instances = []
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  window.localStorage.clear()
})

describe("SchemaRunbookWorkspace", () => {
  it("shows loading state, handles spec load error with retry, and renders localized EN/ZH copy", async () => {
    const user = userEvent.setup()
    const getSpec = vi.fn()
      .mockRejectedValueOnce(new Error("Backend spec endpoint unreachable"))
      .mockResolvedValueOnce(fullSpec)
      .mockResolvedValueOnce(fullSpec)

    const transport: SchemaRunbookTransport = {
      getSpec,
      previewAction: vi.fn(),
      executeAction: vi.fn(),
    }

    const view = renderWorkspace(transport)
    expect(screen.getByTestId("loading-state")).toBeInTheDocument()

    expect(await screen.findByText("Could not load runbook specification")).toBeInTheDocument()
    expect(screen.getByRole("alert")).toHaveTextContent("Backend spec endpoint unreachable")

    await user.click(screen.getByRole("button", { name: "Try again" }))
    expect(await screen.findByRole("heading", { name: "Operations Runbooks" })).toBeInTheDocument()
    expect(screen.queryByText("ui_mode: schema")).not.toBeInTheDocument()
    expect(screen.getByText("3 actions")).toBeInTheDocument()
    expect(screen.getByText("No parameters required.")).toBeInTheDocument()
    expect(screen.getAllByText("Viewer").length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText("Operator")).toBeInTheDocument()
    expect(screen.getByText("Admin")).toBeInTheDocument()
    expect(screen.queryByText("role: operator")).not.toBeInTheDocument()
    view.unmount()

    renderWorkspace(transport, "/p/runbook?lang=zh")
    expect(await screen.findByRole("heading", { name: "运维操作手册" })).toBeInTheDocument()
    expect(screen.queryByText("ui_mode: schema")).not.toBeInTheDocument()
    expect(screen.getByText("执行安全、可逆与高危运维操作。")).toBeInTheDocument()
    expect(screen.getByText("3 项操作")).toBeInTheDocument()
    expect(screen.getAllByText("只读").length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText("运维")).toBeInTheDocument()
    expect(screen.getByText("管理员")).toBeInTheDocument()
    expect(screen.queryByText("角色: operator")).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: /执行操作/ })).toBeInTheDocument()
  })

  it("supports confirm:false direct preview -> execute, refreshes spec, and passes streamUrl only while running", async () => {
    const user = userEvent.setup()
    vi.stubGlobal("EventSource", MockEventSource)

    const previewResponse: RunbookPreviewResponse = {
      token: "example-preview-token",
      action_id: "service.health_check",
      target: "service:all",
      risk: "safe",
      summary: "Check health of dependent services",
      warnings: [],
      expires_at: "2026-11-28T12:05:00Z",
    }
    const runningExec: RunbookExecuteResponse = {
      run_id: "run-002",
      audit_id: "audit-002",
      action_id: "service.health_check",
      status: "running",
      summary: "Health probe started",
      logs: [{ timestamp: "2026-11-28T12:00:00Z", level: "INFO", message: "Starting check" }],
      result: { checked: 3, healthy: 3 },
    }
    const updatedSpec: RunbookSpecResponse = {
      ...fullSpec,
      recent_runs: [
        {
          run_id: "run-002",
          action_id: "service.health_check",
          actor: "ops@example.com",
          status: "running",
          started_at: "2026-11-28T12:00:00Z",
          finished_at: null,
          summary: "Health probe started",
        },
        ...fullSpec.recent_runs,
      ],
    }

    const transport: SchemaRunbookTransport = {
      getSpec: vi.fn().mockResolvedValueOnce(fullSpec).mockResolvedValueOnce(updatedSpec),
      previewAction: vi.fn().mockResolvedValue(previewResponse),
      executeAction: vi.fn().mockResolvedValue(runningExec),
      streamUrl: (pluginId, runId) => `/plugins/${pluginId}/runs/${runId}/stream`,
    }

    renderWorkspace(transport)
    await screen.findByRole("heading", { name: "Operations Runbooks" })

    await user.click(screen.getByRole("button", { name: "Run Action" }))

    expect(transport.previewAction).toHaveBeenCalledWith("runbook", "service.health_check", {})
    expect(transport.executeAction).toHaveBeenCalledWith("runbook", "service.health_check", "example-preview-token")
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()

    const output = await screen.findByTestId("runbook-output-panel")
    expect(within(output).getByText("run-002")).toBeInTheDocument()
    expect(within(output).getByText("audit: audit-002")).toBeInTheDocument()
    expect(within(output).getByText("Starting check")).toBeInTheDocument()
    expect(within(output).getByText(/"healthy": 3/)).toBeInTheDocument()
    expect(MockEventSource.instances).toHaveLength(1)
    expect(MockEventSource.instances[0].url).toBe("/api/v1/plugins/runbook/runs/run-002/stream")

    await waitFor(() => expect(transport.getSpec).toHaveBeenCalledTimes(2))
    const table = screen.getByTestId("runbook-recent-runs")
    expect(within(table).getByText("run-002")).toBeInTheDocument()
  })

  it("renders dynamic JSON schema inputs, validates client-side rules, and submits parsed values via ConfirmActionDialog", async () => {
    const user = userEvent.setup()
    const previewResponse: RunbookPreviewResponse = {
      token: "example-preview-token",
      action_id: "cache.purge",
      target: "static-assets",
      risk: "reversible",
      summary: "Purge up to 250 keys in static-assets.",
      warnings: ["Cache hit ratio may dip briefly."],
      expires_at: "2026-11-28T12:10:00Z",
    }
    const execResponse: RunbookExecuteResponse = {
      run_id: "run-003",
      audit_id: null,
      action_id: "cache.purge",
      status: "succeeded",
      summary: "Purged 250 keys in static-assets",
      logs: [{ timestamp: "2026-11-28T12:01:00Z", level: "INFO", message: "Purge finished" }],
      result: { deleted: 250 },
    }

    const transport: SchemaRunbookTransport = {
      getSpec: vi.fn().mockResolvedValue(fullSpec),
      previewAction: vi.fn().mockResolvedValue(previewResponse),
      executeAction: vi.fn().mockResolvedValue(execResponse),
      streamUrl: (pluginId, runId) => `/plugins/${pluginId}/runs/${runId}/stream`,
    }

    renderWorkspace(transport)
    await screen.findByRole("heading", { name: "Operations Runbooks" })

    await user.click(screen.getByRole("button", { name: /Purge Cache Namespace/ }))

    // Required number field left blank triggers validation error without calling previewAction
    await user.click(screen.getByRole("button", { name: "Preview & Run" }))
    expect(screen.getByText("Hit Rate Threshold is required.")).toBeInTheDocument()
    expect(transport.previewAction).not.toHaveBeenCalled()

    // Integer validation catches decimals
    const maxKeysInput = screen.getByLabelText(/Max Keys/)
    await user.clear(maxKeysInput)
    await user.type(maxKeysInput, "12.5")
    await user.type(screen.getByLabelText(/Hit Rate Threshold/), "0.85")
    await user.click(screen.getByRole("button", { name: "Preview & Run" }))
    expect(screen.getByText("Max Keys must be an integer.")).toBeInTheDocument()
    expect(transport.previewAction).not.toHaveBeenCalled()

    // Fix integer, pick enum, toggle boolean, update array, leave nullable note empty -> null
    await user.clear(maxKeysInput)
    await user.type(maxKeysInput, "250")
    await user.selectOptions(screen.getByLabelText(/Namespace/), "static-assets")
    await user.click(screen.getByLabelText(/Dry Run/))
    const tagsInput = screen.getByLabelText(/Tags/)
    await user.clear(tagsInput)
    await user.type(tagsInput, "edge, cdn")

    await user.click(screen.getByRole("button", { name: "Preview & Run" }))

    expect(transport.previewAction).toHaveBeenCalledWith("runbook", "cache.purge", {
      namespace: "static-assets",
      dry_run: true,
      max_keys: 250,
      threshold: 0.85,
      note: null,
      tags: ["edge", "cdn"],
    })

    const dialog = await screen.findByRole("dialog")
    expect(within(dialog).getByText("Purge up to 250 keys in static-assets.")).toBeInTheDocument()
    expect(within(dialog).getByRole("note")).toHaveTextContent("Cache hit ratio may dip briefly.")
    expect(within(dialog).getByText("static-assets")).toBeInTheDocument()
    expect(within(dialog).getByText("Minimum role")).toBeInTheDocument()
    expect(within(dialog).getByText("Operator")).toBeInTheDocument()

    await user.click(within(dialog).getByRole("button", { name: "Confirm" }))

    expect(transport.executeAction).toHaveBeenCalledWith("runbook", "cache.purge", "example-preview-token")
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
    expect(await screen.findByText("Purged 250 keys in static-assets")).toBeInTheDocument()
    // Completed run must NOT open an EventSource stream
    expect(MockEventSource.instances).toHaveLength(0)
  })

  it("enforces typed confirmation for destructive actions and closes dialog on execute failure surfacing alert", async () => {
    const user = userEvent.setup()
    const previewResponse: RunbookPreviewResponse = {
      token: "example-preview-token",
      action_id: "traffic.drain_region",
      target: "eu-central",
      risk: "destructive",
      summary: "Drain 100% of ingress from eu-central.",
      warnings: ["Active connections will reset."],
      expires_at: "2026-11-28T12:15:00Z",
    }

    const transport: SchemaRunbookTransport = {
      getSpec: vi.fn().mockResolvedValue(fullSpec),
      previewAction: vi.fn().mockResolvedValue(previewResponse),
      executeAction: vi.fn().mockRejectedValue(new Error("Preview token already consumed")),
    }

    renderWorkspace(transport)
    await screen.findByRole("heading", { name: "Operations Runbooks" })

    await user.click(screen.getByRole("button", { name: /Drain Regional Traffic/ }))
    await user.selectOptions(screen.getByLabelText(/Region/), "eu-central")
    await user.type(screen.getByLabelText(/Reason/), "Planned maintenance")
    await user.click(screen.getByRole("button", { name: "Preview & Run" }))

    const dialog = await screen.findByRole("dialog")
    expect(within(dialog).getByText("Destructive")).toBeInTheDocument()
    const confirmButton = within(dialog).getByRole("button", { name: "Confirm" })
    expect(confirmButton).toBeDisabled()

    await user.type(within(dialog).getByRole("textbox"), "eu-central")
    expect(confirmButton).toBeEnabled()
    await user.click(confirmButton)

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
    expect(screen.getByRole("alert")).toHaveTextContent("Preview token already consumed")
  })

  it("inspects historical runs via getRun when clicking a row in recent runs", async () => {
    const user = userEvent.setup()
    const runDetail: RunbookRunDetailResponse = {
      run_id: "run-001",
      audit_id: "audit-001",
      action_id: "service.health_check",
      actor: "alice@example.com",
      target: "service:all",
      risk: "safe",
      status: "succeeded",
      started_at: "2026-11-28T10:00:00Z",
      finished_at: "2026-11-28T10:00:02Z",
      summary: "Historical probe inspected",
      logs: [{ timestamp: "2026-11-28T10:00:01Z", level: "WARNING", message: "Latency slightly elevated" }],
      result: { latency_ms: 42 },
    }

    const transport: SchemaRunbookTransport = {
      getSpec: vi.fn().mockResolvedValue(fullSpec),
      previewAction: vi.fn(),
      executeAction: vi.fn(),
      getRun: vi.fn().mockResolvedValue(runDetail),
    }

    renderWorkspace(transport)
    const table = await screen.findByTestId("runbook-recent-runs")
    await user.click(within(table).getByText("run-001"))

    expect(transport.getRun).toHaveBeenCalledWith("runbook", "run-001", expect.any(AbortSignal))
    const output = await screen.findByTestId("runbook-output-panel")
    expect(within(output).getByText("Historical probe inspected")).toBeInTheDocument()
    expect(within(output).getByText("Latency slightly elevated")).toBeInTheDocument()
    expect(within(output).getByText(/"latency_ms": 42/)).toBeInTheDocument()
  })

  it("keeps execution output visible when silent post-run spec refresh fails and handles empty action list and bounds validation", async () => {
    const user = userEvent.setup()
    const previewResponse: RunbookPreviewResponse = {
      token: "example-preview-token",
      action_id: "service.health_check",
      target: "service:all",
      risk: "safe",
      summary: "Check health",
      warnings: [],
      expires_at: "2026-11-28T12:05:00Z",
    }
    const execResponse: RunbookExecuteResponse = {
      run_id: "run-004",
      audit_id: null,
      action_id: "service.health_check",
      status: "succeeded",
      summary: "Completed even if spec refresh fails",
      logs: [],
      result: null,
    }
    const transport: SchemaRunbookTransport = {
      getSpec: vi.fn()
        .mockResolvedValueOnce(fullSpec)
        .mockRejectedValueOnce(new Error("Transient refresh outage"))
        .mockResolvedValueOnce({ ...fullSpec, actions: [], recent_runs: [] }),
      previewAction: vi.fn().mockResolvedValue(previewResponse),
      executeAction: vi.fn().mockResolvedValue(execResponse),
    }

    const view = renderWorkspace(transport)
    await screen.findByRole("heading", { name: "Operations Runbooks" })

    await user.click(screen.getByRole("button", { name: /Purge Cache Namespace/ }))
    const maxKeysInput = screen.getByLabelText(/Max Keys/)
    await user.clear(maxKeysInput)
    await user.type(maxKeysInput, "0")
    await user.type(screen.getByLabelText(/Hit Rate Threshold/), "0.5")
    await user.click(screen.getByRole("button", { name: "Preview & Run" }))
    expect(screen.getByText("Max Keys must be at least 1.")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: /Health Snapshot/ }))
    await user.click(screen.getByRole("button", { name: "Run Action" }))

    expect(await screen.findByText("Completed even if spec refresh fails")).toBeInTheDocument()
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Refresh" }))
    expect(await screen.findByText("No actions declared")).toBeInTheDocument()
    expect(screen.getByText("No runs recorded yet.")).toBeInTheDocument()
    view.unmount()
  })

  it("createHttpRunbookTransport maps endpoints, HTTP methods, JSON bodies, and streamUrl accurately", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(fullSpec), { status: 200, headers: { "content-type": "application/json" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ token: "example-preview-token", action_id: "service.health_check", target: "all", risk: "safe", summary: "ok", warnings: [], expires_at: "2026-11-28T12:05:00Z" }), { status: 200, headers: { "content-type": "application/json" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ run_id: "run-005", audit_id: null, action_id: "service.health_check", status: "succeeded", summary: "done", logs: [], result: {} }), { status: 200, headers: { "content-type": "application/json" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ run_id: "run-005", audit_id: null, action_id: "service.health_check", actor: "ops@example.com", target: "all", risk: "safe", status: "succeeded", started_at: "2026-11-28T12:00:00Z", finished_at: "2026-11-28T12:00:01Z", summary: "done", logs: [], result: {} }), { status: 200, headers: { "content-type": "application/json" } }))
    vi.stubGlobal("fetch", fetchMock)

    const httpTransport = createHttpRunbookTransport()
    await httpTransport.getSpec("runbook")
    await httpTransport.previewAction("runbook", "service.health_check", { limit: 5 })
    await httpTransport.executeAction("runbook", "service.health_check", "example-preview-token")
    await httpTransport.getRun?.("runbook", "run-005")

    expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/v1/plugins/runbook/spec", expect.objectContaining({ method: "GET" }))
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/v1/plugins/runbook/actions/service.health_check/preview",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ params: { limit: 5 } }) }),
    )
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      "/api/v1/plugins/runbook/actions/service.health_check/execute",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ token: "example-preview-token" }) }),
    )
    expect(fetchMock).toHaveBeenNthCalledWith(4, "/api/v1/plugins/runbook/runs/run-005", expect.objectContaining({ method: "GET" }))
    expect(httpTransport.streamUrl?.("runbook", "run-005")).toBe("/plugins/runbook/runs/run-005/stream")
  })

  it("renders bilingual schema fields including $ref/anyOf, always shows arrayHint, and applies responsive 2-column grid spans", async () => {
    const user = userEvent.setup()
    const longDesc = "Specify an explicit audit ticket identifier that exceeds eighty characters for compliance tracking."
    const bilingualSpec: RunbookSpecResponse = {
      plugin_id: "runbook",
      title: "Bilingual Runbook",
      title_zh: "双语运维手册",
      actions: [
        {
          id: "single.param",
          title: "Single Param Action",
          title_zh: "单参数操作",
          risk: "safe",
          minimum_role: "viewer",
          confirm: false,
          parameters_schema: {
            type: "object",
            properties: {
              target: {
                title: "Target",
                title_zh: "目标服务",
                type: "string",
                description: "Target service name.",
                description_zh: "目标服务名称。",
              },
            },
          },
        },
        {
          id: "complex.bilingual",
          title: "Complex Bilingual Action",
          title_zh: "复杂双语操作",
          risk: "reversible",
          minimum_role: "operator",
          confirm: true,
          parameters_schema: {
            type: "object",
            $defs: {
              NoteString: {
                type: "string",
                title: "Inner Note",
                description: "Inner note description",
              },
            },
            properties: {
              endpoint: {
                title: "Endpoint",
                title_zh: "服务端点",
                type: "string",
                description: "Primary endpoint URL.",
                description_zh: "主服务端点地址。",
                placeholder: "https://api.example.com",
                placeholder_zh: "请输入服务端点地址",
              },
              ticket: {
                title: "Audit Ticket",
                title_zh: "审计单号",
                type: "string",
                description: longDesc,
              },
              nullable_note: {
                title: "Outer Note",
                title_zh: "备注信息",
                description_zh: "外层可空备注说明。",
                placeholder: "Optional note",
                placeholder_zh: "可选填写备注",
                anyOf: [{ $ref: "#/$defs/NoteString" }, { type: "null" }],
              },
              dry_run: {
                title: "Dry Run",
                title_zh: "演练模式",
                type: "boolean",
                default: false,
              },
              hosts: {
                title: "Target Hosts",
                title_zh: "目标主机列表",
                type: "array",
                items: { type: "string" },
                description: "Hosts to target in rollout.",
                description_zh: "需要滚动执行的主机列表。",
                placeholder: "web-01, web-02",
                placeholder_zh: "例如 web-01, web-02",
              },
            },
          },
        },
      ],
      recent_runs: [],
    }

    const transport: SchemaRunbookTransport = {
      getSpec: vi.fn().mockResolvedValue(bilingualSpec),
      previewAction: vi.fn(),
      executeAction: vi.fn(),
    }

    const enView = renderWorkspace(transport, "/p/runbook?lang=en")
    await screen.findByRole("heading", { name: "Bilingual Runbook" })
    expect(screen.getByLabelText("Target").closest(".sm\\:col-span-2")).not.toBeNull()

    await user.click(screen.getByRole("button", { name: /Complex Bilingual Action/ }))
    const endpointInputEn = screen.getByLabelText("Endpoint")
    const gridContainer = endpointInputEn.closest(".grid")
    expect(gridContainer).toHaveClass("sm:grid-cols-2")
    expect(endpointInputEn.closest(".sm\\:col-span-2")).toBeNull()
    expect(endpointInputEn).toHaveAttribute("placeholder", "https://api.example.com")
    expect(screen.getByText("Primary endpoint URL.")).toBeInTheDocument()

    expect(screen.getByLabelText("Audit Ticket").closest(".sm\\:col-span-2")).not.toBeNull()
    expect(screen.getByLabelText("Dry Run").closest(".sm\\:col-span-2")).not.toBeNull()

    const hostsInputEn = screen.getByLabelText("Target Hosts")
    expect(hostsInputEn.closest(".sm\\:col-span-2")).not.toBeNull()
    expect(screen.getByText("Hosts to target in rollout.")).toBeInTheDocument()
    expect(screen.getByText("Comma or newline separated values")).toBeInTheDocument()
    enView.unmount()

    renderWorkspace(transport, "/p/runbook?lang=zh")
    await screen.findByRole("heading", { name: "双语运维手册" })
    await user.click(screen.getByRole("button", { name: /复杂双语操作/ }))

    const endpointInputZh = screen.getByLabelText("服务端点")
    expect(endpointInputZh).toHaveAttribute("placeholder", "请输入服务端点地址")
    expect(screen.getByText("主服务端点地址。")).toBeInTheDocument()

    const noteInputZh = screen.getByLabelText("备注信息")
    expect(noteInputZh).toHaveAttribute("placeholder", "可选填写备注")
    expect(screen.getByText("外层可空备注说明。")).toBeInTheDocument()

    expect(screen.getByLabelText("审计单号")).toBeInTheDocument()
    expect(screen.getByText(longDesc)).toBeInTheDocument()

    const hostsInputZh = screen.getByLabelText("目标主机列表")
    expect(hostsInputZh).toHaveAttribute("placeholder", "例如 web-01, web-02")
    expect(screen.getByText("需要滚动执行的主机列表。")).toBeInTheDocument()
    expect(screen.getByText("使用逗号或换行分隔多项")).toBeInTheDocument()
  })

  it("preserves draft inputs and errors across action switches and live locale toggles", async () => {
    const user = userEvent.setup()
    const bilingualDraftSpec: RunbookSpecResponse = {
      ...fullSpec,
      actions: [
        fullSpec.actions[1],
        {
          ...fullSpec.actions[2],
          parameters_schema: {
            type: "object",
            required: ["region", "reason"],
            properties: {
              region: {
                title: "Region",
                title_zh: "区域",
                type: "string",
                enum: ["us-east", "eu-central"],
              },
              reason: {
                title: "Reason",
                title_zh: "原因",
                type: "string",
                minLength: 3,
              },
            },
          },
        },
      ],
    }

    function LocaleSwitchControl() {
      const navigate = useNavigate()
      const location = useLocation()
      return (
        <button type="button" onClick={() => navigate(`${location.pathname}?lang=zh`)}>
          Switch to ZH
        </button>
      )
    }

    const transport: SchemaRunbookTransport = {
      getSpec: vi.fn().mockResolvedValue(bilingualDraftSpec),
      previewAction: vi.fn(),
      executeAction: vi.fn(),
    }

    render(
      <MemoryRouter initialEntries={["/p/runbook?lang=en"]}>
        <LocaleProvider>
          <LocaleSwitchControl />
          <SchemaRunbookWorkspace plugin={basePlugin} transport={transport} />
        </LocaleProvider>
      </MemoryRouter>,
    )

    await screen.findByRole("heading", { name: "Operations Runbooks" })

    await user.selectOptions(screen.getByLabelText(/Namespace/), "static-assets")
    await user.click(screen.getByLabelText(/Dry Run/))
    const maxKeysInput = screen.getByLabelText(/Max Keys/)
    await user.clear(maxKeysInput)
    await user.type(maxKeysInput, "321")
    const tagsInput = screen.getByLabelText(/Tags/)
    await user.clear(tagsInput)
    await user.type(tagsInput, "canary, prod")
    await user.click(screen.getByRole("button", { name: "Preview & Run" }))
    expect(screen.getByText("Hit Rate Threshold is required.")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: /Drain Regional Traffic/ }))
    await user.selectOptions(screen.getByLabelText(/Region/), "eu-central")
    await user.type(screen.getByLabelText(/Reason/), "Failover drill")

    await user.click(screen.getByRole("button", { name: /Purge Cache Namespace/ }))
    expect(screen.getByLabelText(/Namespace/)).toHaveValue("static-assets")
    expect(screen.getByLabelText(/Dry Run/)).toBeChecked()
    expect(screen.getByLabelText(/Max Keys/)).toHaveValue(321)
    expect(screen.getByLabelText(/Tags/)).toHaveValue("canary, prod")
    expect(screen.getByText("Hit Rate Threshold is required.")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: /Drain Regional Traffic/ }))
    expect(screen.getByLabelText(/Region/)).toHaveValue("eu-central")
    expect(screen.getByLabelText(/Reason/)).toHaveValue("Failover drill")

    await user.click(screen.getByRole("button", { name: "Switch to ZH" }))
    expect(await screen.findByLabelText(/区域/)).toHaveValue("eu-central")
    expect(screen.getByLabelText(/原因/)).toHaveValue("Failover drill")
  })

  it("copies formatted JSON output with temporary feedback and localizes confirm dialog role in ZH mode", async () => {
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } })

    const previewResponse: RunbookPreviewResponse = {
      token: "example-preview-token",
      action_id: "cache.purge",
      target: "edge-api",
      risk: "reversible",
      summary: "Purge edge-api cache.",
      warnings: [],
      expires_at: "2026-11-28T12:10:00Z",
    }
    const execResponse: RunbookExecuteResponse = {
      run_id: "run-copy-1",
      audit_id: null,
      action_id: "cache.purge",
      status: "succeeded",
      summary: "Purged keys",
      logs: [],
      result: { namespace: "edge-api", evicted: 42 },
    }
    const transport: SchemaRunbookTransport = {
      getSpec: vi.fn().mockResolvedValue(fullSpec),
      previewAction: vi.fn().mockResolvedValue(previewResponse),
      executeAction: vi.fn().mockResolvedValue(execResponse),
    }

    const enView = renderWorkspace(transport, "/p/runbook?lang=en")
    await screen.findByRole("heading", { name: "Operations Runbooks" })
    await user.click(screen.getByRole("button", { name: /Health Snapshot/ }))
    await user.click(screen.getByRole("button", { name: "Run Action" }))

    const enOutput = await screen.findByTestId("runbook-output-panel")
    await user.click(within(enOutput).getByRole("button", { name: "Copy JSON" }))
    expect(writeText).toHaveBeenCalledWith(JSON.stringify(execResponse.result, null, 2))
    expect(within(enOutput).getByRole("button", { name: "Copied" })).toBeInTheDocument()
    enView.unmount()

    renderWorkspace(transport, "/p/runbook?lang=zh")
    await screen.findByRole("heading", { name: "运维操作手册" })
    await user.click(screen.getByRole("button", { name: /清理缓存命名空间/ }))
    await user.selectOptions(screen.getByLabelText(/Namespace/), "edge-api")
    await user.type(screen.getByLabelText(/Hit Rate Threshold/), "0.5")
    await user.click(screen.getByRole("button", { name: "预览并执行" }))

    const zhDialog = await screen.findByRole("dialog")
    expect(within(zhDialog).getByText("最低权限角色")).toBeInTheDocument()
    expect(within(zhDialog).getByText("运维")).toBeInTheDocument()
    await user.click(within(zhDialog).getByRole("button", { name: "确认执行" }))

    const zhOutput = await screen.findByTestId("runbook-output-panel")
    await user.click(within(zhOutput).getByRole("button", { name: "复制 JSON" }))
    expect(within(zhOutput).getByRole("button", { name: "已复制" })).toBeInTheDocument()
  })

  it("renders bilingual demo parameter labels and descriptions in ZH mode", async () => {
    const user = userEvent.setup()
    const demoTransport = createDemoRunbookTransport()

    renderWorkspace(demoTransport, "/p/ops_runbooks?lang=zh", { ...basePlugin, id: "ops_runbooks" })
    await screen.findByRole("heading", { name: "Python 运维手册" })

    expect(screen.getByLabelText("包含上游依赖")).toBeInTheDocument()
    expect(screen.getByText("同时检查可选上游依赖服务的健康状态。")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: /清理边缘缓存命名空间/ }))
    expect(screen.getByLabelText(/命名空间/)).toBeInTheDocument()
    expect(screen.getByText("需要清理的目标边缘缓存命名空间。")).toBeInTheDocument()
    expect(screen.getByLabelText("演练模式")).toBeInTheDocument()
    expect(screen.getByLabelText("最大清理键数")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: /摘除区域流量/ }))
    expect(screen.getByLabelText(/区域/)).toBeInTheDocument()
    expect(screen.getByLabelText("宽限秒数")).toBeInTheDocument()
    expect(screen.getByLabelText(/操作原因/)).toBeInTheDocument()
  })
})
