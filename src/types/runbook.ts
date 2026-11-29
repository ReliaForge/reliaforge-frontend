import type { ActionRiskLevel } from "@reliaforge/plugin-sdk"
import { apiFetch } from "@/runtime/sdkTransport"
import type { JsonObject, JsonValue, OperatorRole } from "@/types/plugin"

export type RunbookRisk = ActionRiskLevel
export type RunbookLogLevel = "DEBUG" | "INFO" | "WARNING" | "ERROR"
export type RunbookRunStatus = "running" | "succeeded" | "failed"

export interface RunbookLogEntry {
  timestamp: string
  level: RunbookLogLevel
  message: string
}

export interface RunbookActionSpec {
  id: string
  title: string
  title_zh?: string
  description?: string
  description_zh?: string
  risk: RunbookRisk
  minimum_role: OperatorRole
  confirm: boolean
  parameters_schema: JsonObject
}

export interface RunbookRecentRun {
  run_id: string
  action_id: string
  actor: string
  status: RunbookRunStatus
  started_at: string
  finished_at: string | null
  summary: string
}

export interface RunbookSpecResponse {
  plugin_id: string
  title: string
  title_zh?: string
  description?: string
  description_zh?: string
  actions: RunbookActionSpec[]
  recent_runs: RunbookRecentRun[]
}

export interface RunbookPreviewResponse {
  token: string
  action_id: string
  target: string
  risk: RunbookRisk
  summary: string
  warnings: string[]
  expires_at: string
}

export interface RunbookExecuteResponse {
  run_id: string
  audit_id: string | null
  action_id: string
  status: RunbookRunStatus
  summary: string
  logs: RunbookLogEntry[]
  result: JsonValue
}

export interface RunbookRunDetailResponse {
  run_id: string
  audit_id: string | null
  action_id: string
  actor: string
  target: string
  risk: RunbookRisk
  status: RunbookRunStatus
  started_at: string
  finished_at: string | null
  summary: string
  logs: RunbookLogEntry[]
  result: JsonValue
}

export interface SchemaRunbookTransport {
  getSpec: (pluginId: string, signal?: AbortSignal) => Promise<RunbookSpecResponse>
  previewAction: (
    pluginId: string,
    actionId: string,
    params: JsonObject,
    signal?: AbortSignal,
  ) => Promise<RunbookPreviewResponse>
  executeAction: (
    pluginId: string,
    actionId: string,
    token: string,
    signal?: AbortSignal,
  ) => Promise<RunbookExecuteResponse>
  getRun?: (pluginId: string, runId: string, signal?: AbortSignal) => Promise<RunbookRunDetailResponse>
  streamUrl?: (pluginId: string, runId: string) => string | undefined
}

export function createHttpRunbookTransport(): SchemaRunbookTransport {
  return {
    getSpec: (pluginId, signal) =>
      apiFetch<RunbookSpecResponse>(`/plugins/${encodeURIComponent(pluginId)}/spec`, { signal }),
    previewAction: (pluginId, actionId, params, signal) =>
      apiFetch<RunbookPreviewResponse>(
        `/plugins/${encodeURIComponent(pluginId)}/actions/${encodeURIComponent(actionId)}/preview`,
        { method: "POST", body: { params }, signal },
      ),
    executeAction: (pluginId, actionId, token, signal) =>
      apiFetch<RunbookExecuteResponse>(
        `/plugins/${encodeURIComponent(pluginId)}/actions/${encodeURIComponent(actionId)}/execute`,
        { method: "POST", body: { token }, signal },
      ),
    getRun: (pluginId, runId, signal) =>
      apiFetch<RunbookRunDetailResponse>(
        `/plugins/${encodeURIComponent(pluginId)}/runs/${encodeURIComponent(runId)}`,
        { signal },
      ),
    streamUrl: (pluginId, runId) =>
      `/plugins/${encodeURIComponent(pluginId)}/runs/${encodeURIComponent(runId)}/stream`,
  }
}
