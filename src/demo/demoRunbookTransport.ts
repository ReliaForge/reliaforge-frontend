import type { JsonObject, JsonValue } from "@/types/plugin"
import type {
  RunbookActionSpec,
  RunbookExecuteResponse,
  RunbookLogEntry,
  RunbookPreviewResponse,
  RunbookRecentRun,
  RunbookRisk,
  RunbookRunDetailResponse,
  RunbookSpecResponse,
  SchemaRunbookTransport,
} from "@/types/runbook"

interface PendingPreviewRecord {
  actionId: string
  params: JsonObject
  target: string
  risk: RunbookRisk
}

interface ActionPlan {
  target: string
  summary: string
  warnings: string[]
}

interface ExecutionArtifacts {
  summary: string
  logs: RunbookLogEntry[]
  result: JsonValue
}

const DEMO_ACTOR = "sre-demo@example.com"

const RUNBOOK_ACTIONS: RunbookActionSpec[] = [
  {
    id: "service.health_check",
    title: "Service Health Snapshot",
    title_zh: "服务健康巡检",
    description: "Collect a read-only readiness and latency snapshot across platform services.",
    description_zh: "采集平台各服务的只读就绪与延迟快照。",
    risk: "safe",
    minimum_role: "viewer",
    confirm: false,
    parameters_schema: {
      type: "object",
      properties: {
        include_dependencies: {
          type: "boolean",
          title: "Include Dependencies",
          title_zh: "包含上游依赖",
          default: true,
          description: "Check optional upstream provider health.",
          description_zh: "同时检查可选上游依赖服务的健康状态。",
        },
      },
    },
  },
  {
    id: "cache.purge_namespace",
    title: "Purge Edge Cache Namespace",
    title_zh: "清理边缘缓存命名空间",
    description: "Evict cached objects in a scoped CDN namespace with optional dry-run preview.",
    description_zh: "按命名空间清理边缘缓存对象，支持演练模式预览。",
    risk: "reversible",
    minimum_role: "operator",
    confirm: true,
    parameters_schema: {
      type: "object",
      required: ["namespace"],
      properties: {
        namespace: {
          type: "string",
          title: "Namespace",
          title_zh: "命名空间",
          enum: ["edge-api", "static-assets", "session-index"],
          default: "edge-api",
          description: "Target edge cache namespace to purge.",
          description_zh: "需要清理的目标边缘缓存命名空间。",
        },
        dry_run: {
          type: "boolean",
          title: "Dry Run",
          title_zh: "演练模式",
          default: false,
          description: "Estimate evicted key count without deleting keys.",
          description_zh: "仅估算将清理的键数量，不实际删除缓存。",
        },
        max_keys: {
          type: "integer",
          title: "Max Keys",
          title_zh: "最大清理键数",
          minimum: 1,
          maximum: 50000,
          default: 1000,
          description: "Maximum keys to purge in a single batch.",
          description_zh: "单次批处理允许清理的最大键数量。",
        },
      },
    },
  },
  {
    id: "traffic.drain_region",
    title: "Drain Regional Traffic",
    title_zh: "摘除区域流量",
    description: "Shift ingress traffic away from a regional edge POP during maintenance or incident response.",
    description_zh: "在维护或故障应急期间将入口流量切离指定区域节点。",
    risk: "destructive",
    minimum_role: "admin",
    confirm: true,
    parameters_schema: {
      type: "object",
      required: ["region", "reason"],
      properties: {
        region: {
          type: "string",
          title: "Region",
          title_zh: "区域",
          enum: ["us-east", "eu-central", "ap-northeast"],
          default: "us-east",
          description: "Target edge region to drain.",
          description_zh: "需要摘除流量的目标边缘区域。",
        },
        grace_seconds: {
          type: "integer",
          title: "Grace Seconds",
          title_zh: "宽限秒数",
          minimum: 5,
          maximum: 300,
          default: 30,
          description: "Drain grace period for active connections.",
          description_zh: "等待存量活跃连接平滑排空的宽限时间（秒）。",
        },
        reason: {
          type: "string",
          title: "Reason",
          title_zh: "操作原因",
          minLength: 3,
          maxLength: 200,
          description: "Change ticket or incident summary.",
          description_zh: "变更单号或故障应急说明。",
        },
      },
    },
  },
]

function buildInitialRuns(nowMs: number): RunbookRunDetailResponse[] {
  const isoAt = (offsetMinutes: number) => new Date(nowMs - offsetMinutes * 60_000).toISOString()
  return [
    {
      run_id: "demo-run-002",
      audit_id: "demo-audit-2",
      action_id: "cache.purge_namespace",
      actor: DEMO_ACTOR,
      target: "static-assets",
      risk: "reversible",
      status: "succeeded",
      started_at: isoAt(14),
      finished_at: isoAt(13),
      summary: "Purged 412 keys in static-assets (dry_run=false)",
      logs: [
        { timestamp: isoAt(14), level: "INFO", message: "Connected to edge cache control plane (static-assets)" },
        { timestamp: isoAt(14), level: "INFO", message: "Scanning key prefix static-assets/* limit=1000" },
        { timestamp: isoAt(13), level: "INFO", message: "Evicted 412 keys across 3 edge POPs" },
      ],
      result: {
        namespace: "static-assets",
        dry_run: false,
        evicted_keys: 412,
        edge_pops: ["us-east", "eu-central", "ap-northeast"],
      },
    },
    {
      run_id: "demo-run-001",
      audit_id: "demo-audit-1",
      action_id: "service.health_check",
      actor: DEMO_ACTOR,
      target: "service:all",
      risk: "safe",
      status: "succeeded",
      started_at: isoAt(45),
      finished_at: isoAt(45),
      summary: "Checked 4 services and 2 upstream providers (all healthy)",
      logs: [
        { timestamp: isoAt(45), level: "INFO", message: "Probing core API, auth proxy, and registry endpoints" },
        { timestamp: isoAt(45), level: "INFO", message: "Checking optional upstream dependencies" },
        { timestamp: isoAt(45), level: "INFO", message: "Snapshot complete: 4/4 healthy, p95=24ms" },
      ],
      result: {
        include_dependencies: true,
        services_healthy: 4,
        services_total: 4,
        dependencies_healthy: 2,
        p95_latency_ms: 24,
      },
    },
  ]
}

function toRecentRunSummary(detail: RunbookRunDetailResponse): RunbookRecentRun {
  return {
    run_id: detail.run_id,
    action_id: detail.action_id,
    actor: detail.actor,
    status: detail.status,
    started_at: detail.started_at,
    finished_at: detail.finished_at,
    summary: detail.summary,
  }
}

function buildHealthPreview(params: JsonObject): ActionPlan {
  const includeDeps = params.include_dependencies !== false
  return {
    target: "service:all",
    summary: includeDeps
      ? "Collect read-only health snapshot including optional upstream dependencies."
      : "Collect read-only core service health snapshot (skipping dependencies).",
    warnings: [],
  }
}

function buildCachePurgePreview(params: JsonObject): ActionPlan {
  const namespace = typeof params.namespace === "string" && params.namespace ? params.namespace : "edge-api"
  const dryRun = Boolean(params.dry_run)
  const maxKeys = typeof params.max_keys === "number" ? params.max_keys : 1000
  return {
    target: namespace,
    summary: dryRun
      ? `Simulate purging up to ${maxKeys} keys in ${namespace} (dry-run).`
      : `Purge up to ${maxKeys} keys in edge cache namespace ${namespace}.`,
    warnings: dryRun
      ? []
      : ["Live cache entries will be evicted immediately; origin request volume may briefly increase."],
  }
}

function buildDrainPreview(params: JsonObject): ActionPlan {
  const region = typeof params.region === "string" && params.region ? params.region : "us-east"
  const graceSeconds = typeof params.grace_seconds === "number" ? params.grace_seconds : 30
  const reason = typeof params.reason === "string" ? params.reason : "Scheduled maintenance"
  return {
    target: region,
    summary: `Drain regional traffic from ${region} over ${graceSeconds}s (${reason}).`,
    warnings: ["Active connections in this region will drain and fail over to neighboring POPs."],
  }
}

function planPreview(actionId: string, params: JsonObject): ActionPlan {
  if (actionId === "service.health_check") return buildHealthPreview(params)
  if (actionId === "cache.purge_namespace") return buildCachePurgePreview(params)
  return buildDrainPreview(params)
}

function buildHealthExecution(params: JsonObject, nowIso: string): ExecutionArtifacts {
  const includeDeps = params.include_dependencies !== false
  const logs: RunbookLogEntry[] = [
    { timestamp: nowIso, level: "INFO", message: "Starting service.health_check across 4 core endpoints" },
    {
      timestamp: nowIso,
      level: "INFO",
      message: includeDeps ? "Probing upstream providers (object-store, oidc-idp)" : "Skipping optional dependencies",
    },
    { timestamp: nowIso, level: "INFO", message: "All core services returned 200 OK (p95=21ms)" },
  ]
  return {
    summary: includeDeps
      ? "Snapshot complete: 4/4 services and 2/2 upstream providers healthy"
      : "Snapshot complete: 4/4 core services healthy",
    logs,
    result: {
      include_dependencies: includeDeps,
      services: { healthy: 4, degraded: 0 },
      dependencies: includeDeps ? { checked: 2, healthy: 2 } : { checked: 0, healthy: 0 },
      p95_latency_ms: 21,
    },
  }
}

function buildCacheExecution(params: JsonObject, nowIso: string): ExecutionArtifacts {
  const namespace = typeof params.namespace === "string" ? params.namespace : "edge-api"
  const dryRun = Boolean(params.dry_run)
  const maxKeys = typeof params.max_keys === "number" ? params.max_keys : 1000
  const matched = Math.min(maxKeys, 384)
  const evicted = dryRun ? 0 : matched
  return {
    summary: dryRun
      ? `Dry-run matched ${matched} candidate keys in ${namespace}`
      : `Purged ${evicted} keys in ${namespace}`,
    logs: [
      { timestamp: nowIso, level: "INFO", message: `Connecting to edge cache pool for namespace=${namespace}` },
      { timestamp: nowIso, level: "INFO", message: `Scanned ${matched} matching keys (limit=${maxKeys})` },
      {
        timestamp: nowIso,
        level: dryRun ? "INFO" : "WARNING",
        message: dryRun ? `Dry-run complete: ${matched} keys would be evicted` : `Evicted ${evicted} keys from ${namespace}`,
      },
      { timestamp: nowIso, level: "INFO", message: "Edge cache propagation acknowledged by 3 POPs" },
    ],
    result: {
      namespace,
      dry_run: dryRun,
      max_keys: maxKeys,
      matched_keys: matched,
      evicted_keys: evicted,
    },
  }
}

function buildDrainExecution(params: JsonObject, nowIso: string): ExecutionArtifacts {
  const region = typeof params.region === "string" ? params.region : "us-east"
  const graceSeconds = typeof params.grace_seconds === "number" ? params.grace_seconds : 30
  const reason = typeof params.reason === "string" ? params.reason : "Maintenance"
  return {
    summary: `Drained ${region} ingress traffic (${graceSeconds}s grace window)`,
    logs: [
      { timestamp: nowIso, level: "WARNING", message: `Initiating regional drain for ${region} reason="${reason}"` },
      { timestamp: nowIso, level: "INFO", message: `Setting DNS weight=0 with grace_seconds=${graceSeconds}` },
      { timestamp: nowIso, level: "INFO", message: `Active connections shifted out of ${region}; 0 dropped requests` },
    ],
    result: {
      region,
      grace_seconds: graceSeconds,
      reason,
      active_connections_remaining: 0,
      status: "drained",
    },
  }
}

function buildExecutionArtifacts(actionId: string, params: JsonObject, nowIso: string): ExecutionArtifacts {
  if (actionId === "service.health_check") return buildHealthExecution(params, nowIso)
  if (actionId === "cache.purge_namespace") return buildCacheExecution(params, nowIso)
  return buildDrainExecution(params, nowIso)
}

function cloneJsonObject(source: JsonObject): JsonObject {
  return JSON.parse(JSON.stringify(source)) as JsonObject
}

export function createDemoRunbookTransport(): SchemaRunbookTransport {
  const initialDetails = buildInitialRuns(Date.now())
  const recentRuns: RunbookRecentRun[] = initialDetails.map(toRecentRunSummary)
  const runDetails = new Map<string, RunbookRunDetailResponse>(
    initialDetails.map((detail) => [detail.run_id, detail]),
  )
  const pendingTokens = new Map<string, PendingPreviewRecord>()
  let previewSeq = 0
  let runSeq = 2

  return {
    async getSpec(_pluginId, signal): Promise<RunbookSpecResponse> {
      signal?.throwIfAborted()
      return {
        plugin_id: "ops_runbooks",
        title: "Python Operations Runbooks",
        title_zh: "Python 运维手册",
        description: "Zero-frontend schema-driven Python runbooks running natively in the console.",
        description_zh: "无需前端构建的声明式 Python 运维手册，由控制台原生渲染执行。",
        actions: RUNBOOK_ACTIONS.map((action) => ({
          ...action,
          parameters_schema: cloneJsonObject(action.parameters_schema),
        })),
        recent_runs: recentRuns.map((run) => ({ ...run })),
      }
    },

    async previewAction(_pluginId, actionId, params, signal): Promise<RunbookPreviewResponse> {
      signal?.throwIfAborted()
      const action = RUNBOOK_ACTIONS.find((candidate) => candidate.id === actionId)
      if (!action) {
        throw new Error(`Unknown demo runbook action: ${actionId}`)
      }
      previewSeq += 1
      const token = `example-demo-token-${previewSeq}`
      const plan = planPreview(actionId, params)
      pendingTokens.set(token, {
        actionId,
        params: cloneJsonObject(params),
        target: plan.target,
        risk: action.risk,
      })
      return {
        token,
        action_id: actionId,
        target: plan.target,
        risk: action.risk,
        summary: plan.summary,
        warnings: [...plan.warnings],
        expires_at: new Date(Date.now() + 5 * 60_000).toISOString(),
      }
    },

    async executeAction(_pluginId, actionId, token, signal): Promise<RunbookExecuteResponse> {
      signal?.throwIfAborted()
      const pending = pendingTokens.get(token)
      if (!pending || pending.actionId !== actionId) {
        throw new Error("Preview token is invalid, expired, or already consumed.")
      }
      pendingTokens.delete(token)
      runSeq += 1
      const runId = `demo-run-${String(runSeq).padStart(3, "0")}`
      const auditId = `demo-audit-${runSeq}`
      const nowIso = new Date().toISOString()
      const artifacts = buildExecutionArtifacts(actionId, pending.params, nowIso)
      const detail: RunbookRunDetailResponse = {
        run_id: runId,
        audit_id: auditId,
        action_id: actionId,
        actor: DEMO_ACTOR,
        target: pending.target,
        risk: pending.risk,
        status: "succeeded",
        started_at: nowIso,
        finished_at: nowIso,
        summary: artifacts.summary,
        logs: artifacts.logs,
        result: artifacts.result,
      }
      runDetails.set(runId, detail)
      recentRuns.unshift(toRecentRunSummary(detail))
      return {
        run_id: runId,
        audit_id: auditId,
        action_id: actionId,
        status: "succeeded",
        summary: artifacts.summary,
        logs: artifacts.logs.map((entry) => ({ ...entry })),
        result: JSON.parse(JSON.stringify(artifacts.result)) as JsonValue,
      }
    },

    async getRun(_pluginId, runId, signal): Promise<RunbookRunDetailResponse> {
      signal?.throwIfAborted()
      const detail = runDetails.get(runId)
      if (!detail) {
        throw new Error(`Demo runbook run not found: ${runId}`)
      }
      return {
        ...detail,
        logs: detail.logs.map((entry) => ({ ...entry })),
        result: JSON.parse(JSON.stringify(detail.result)) as JsonValue,
      }
    },
  }
}
