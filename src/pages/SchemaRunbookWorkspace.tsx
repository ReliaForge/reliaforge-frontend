import { Check, Copy, Play, RefreshCw, ShieldCheck } from "lucide-react"
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react"
import type { ConfirmActionRequest, DataTableColumn, LogLine } from "@reliaforge/plugin-sdk"
import { apiErrorMessage } from "@/api/errors"
import { PageHeader } from "@/components/common/PageHeader"
import { StatePanel } from "@/components/common/StatePanel"
import { ConfirmActionDialog } from "@/components/ops/ConfirmActionDialog"
import { DataTable } from "@/components/ops/DataTable"
import { LogViewer } from "@/components/ops/LogViewer"
import { RelativeTime } from "@/components/ops/RelativeTime"
import { Status } from "@/components/ops/Status"
import { Badge, type BadgeProps } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { useAsyncResource } from "@/hooks/useAsyncResource"
import type { Locale } from "@/i18n/messages"
import type { Translator } from "@/i18n/types"
import { useLocale } from "@/i18n/useLocale"
import { cn } from "@/lib/utils"
import type { JsonObject, JsonValue, PluginView } from "@/types/plugin"
import {
  createHttpRunbookTransport,
  type RunbookActionSpec,
  type RunbookLogEntry,
  type RunbookPreviewResponse,
  type RunbookRecentRun,
  type RunbookRisk,
  type RunbookRunStatus,
  type RunbookSpecResponse,
  type SchemaRunbookTransport,
} from "@/types/runbook"

type FormFieldValue = string | boolean
type FormValues = Record<string, FormFieldValue>
type FieldErrors = Record<string, string>
type SchemaFieldKind = "string" | "integer" | "number" | "boolean" | "enum" | "array"
type EnumPrimitive = string | number | boolean

interface ParsedSchemaField {
  name: string
  label: string
  description?: string
  placeholder?: string
  kind: SchemaFieldKind
  required: boolean
  nullable: boolean
  defaultValue?: JsonValue
  enumValues: EnumPrimitive[]
  minimum?: number
  maximum?: number
  minLength?: number
  maxLength?: number
}

interface DisplayedRun {
  run_id: string
  audit_id: string | null
  action_id: string
  actor?: string
  target?: string
  risk?: RunbookRisk
  status: RunbookRunStatus
  started_at?: string
  finished_at?: string | null
  summary: string
  logs: RunbookLogEntry[]
  result: JsonValue
}

interface PendingConfirmation {
  action: RunbookActionSpec
  preview: RunbookPreviewResponse
}

interface CopyBundle {
  loadingTitle: string
  loadErrorTitle: string
  previewFailed: string
  executeFailed: string
  inspectFailed: string
  actionsHeading: string
  actionCount: (count: number) => string
  noActionsTitle: string
  noActionsDescription: string
  confirmBadge: string
  parametersHeading: string
  noParameters: string
  selectPlaceholder: string
  arrayHint: string
  previewAndRun: string
  runAction: string
  submitting: string
  outputHeading: string
  logsTitle: string
  noLogs: string
  resultTitle: string
  copyJson: string
  copiedJson: string
  auditLabel: (id: string) => string
  inspectingRun: string
  recentRunsHeading: string
  noRecentRuns: string
  colRunId: string
  colAction: string
  colActor: string
  colStatus: string
  colSummary: string
  colStarted: string
  detailActionId: string
  detailTarget: string
  detailMinimumRole: string
  detailExpiresAt: string
  fieldRequired: (label: string) => string
  fieldInvalidInteger: (label: string) => string
  fieldInvalidNumber: (label: string) => string
  fieldMinimum: (label: string, min: number) => string
  fieldMaximum: (label: string, max: number) => string
  fieldMinLength: (label: string, min: number) => string
  fieldMaxLength: (label: string, max: number) => string
}

const EN_COPY: CopyBundle = {
  loadingTitle: "Loading runbook specification",
  loadErrorTitle: "Could not load runbook specification",
  previewFailed: "Action preview failed.",
  executeFailed: "Action execution failed.",
  inspectFailed: "Could not load run details.",
  actionsHeading: "Runbook actions",
  actionCount: (count) => `${count} ${count === 1 ? "action" : "actions"}`,
  noActionsTitle: "No actions declared",
  noActionsDescription: "This schema runbook plugin did not expose any executable actions.",
  confirmBadge: "Confirm",
  parametersHeading: "Parameters",
  noParameters: "No parameters required.",
  selectPlaceholder: "-- Select an option --",
  arrayHint: "Comma or newline separated values",
  previewAndRun: "Preview & Run",
  runAction: "Run Action",
  submitting: "Running...",
  outputHeading: "Execution output",
  logsTitle: "Execution logs",
  noLogs: "No log lines recorded for this run.",
  resultTitle: "Structured result",
  copyJson: "Copy JSON",
  copiedJson: "Copied",
  auditLabel: (id) => `audit: ${id}`,
  inspectingRun: "Loading run...",
  recentRunsHeading: "Recent runs",
  noRecentRuns: "No runs recorded yet.",
  colRunId: "Run ID",
  colAction: "Action",
  colActor: "Actor",
  colStatus: "Status",
  colSummary: "Summary",
  colStarted: "Started",
  detailActionId: "Action ID",
  detailTarget: "Target",
  detailMinimumRole: "Minimum role",
  detailExpiresAt: "Expires at",
  fieldRequired: (label) => `${label} is required.`,
  fieldInvalidInteger: (label) => `${label} must be an integer.`,
  fieldInvalidNumber: (label) => `${label} must be a valid number.`,
  fieldMinimum: (label, min) => `${label} must be at least ${min}.`,
  fieldMaximum: (label, max) => `${label} must be at most ${max}.`,
  fieldMinLength: (label, min) => `${label} must be at least ${min} characters.`,
  fieldMaxLength: (label, max) => `${label} must be at most ${max} characters.`,
}

const ZH_COPY: CopyBundle = {
  loadingTitle: "正在加载运维手册定义",
  loadErrorTitle: "无法加载运维手册定义",
  previewFailed: "操作预检失败。",
  executeFailed: "操作执行失败。",
  inspectFailed: "无法读取运行详情。",
  actionsHeading: "可用操作",
  actionCount: (count) => `${count} 项操作`,
  noActionsTitle: "未声明操作",
  noActionsDescription: "该 Schema 运维插件未公开任何可执行操作。",
  confirmBadge: "需确认",
  parametersHeading: "参数配置",
  noParameters: "无需参数。",
  selectPlaceholder: "-- 请选择 --",
  arrayHint: "使用逗号或换行分隔多项",
  previewAndRun: "预览并执行",
  runAction: "执行操作",
  submitting: "执行中...",
  outputHeading: "执行输出",
  logsTitle: "执行日志",
  noLogs: "此次运行暂无日志。",
  resultTitle: "结构化结果",
  copyJson: "复制 JSON",
  copiedJson: "已复制",
  auditLabel: (id) => `审计: ${id}`,
  inspectingRun: "加载运行中...",
  recentRunsHeading: "最近运行记录",
  noRecentRuns: "暂无运行记录。",
  colRunId: "运行 ID",
  colAction: "操作",
  colActor: "执行者",
  colStatus: "状态",
  colSummary: "摘要",
  colStarted: "开始时间",
  detailActionId: "操作 ID",
  detailTarget: "目标",
  detailMinimumRole: "最低权限角色",
  detailExpiresAt: "令牌过期时间",
  fieldRequired: (label) => `请填写 ${label}。`,
  fieldInvalidInteger: (label) => `${label} 必须是整数。`,
  fieldInvalidNumber: (label) => `${label} 必须是有效数字。`,
  fieldMinimum: (label, min) => `${label} 不能小于 ${min}。`,
  fieldMaximum: (label, max) => `${label} 不能大于 ${max}。`,
  fieldMinLength: (label, min) => `${label} 长度不能少于 ${min} 个字符。`,
  fieldMaxLength: (label, max) => `${label} 长度不能超过 ${max} 个字符。`,
}

const COPY_BY_LOCALE: Record<Locale, CopyBundle> = {
  en: EN_COPY,
  zh: ZH_COPY,
}

const EMPTY_VALUES: FormValues = {}
const EMPTY_ERRORS: FieldErrors = {}

const RISK_TONES: Record<RunbookRisk, NonNullable<BadgeProps["tone"]>> = {
  safe: "success",
  reversible: "warning",
  sensitive: "danger",
  destructive: "danger",
}

const DEFAULT_TRANSPORT = createHttpRunbookTransport()

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function readString(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key]
  return typeof value === "string" ? value : undefined
}

function readNumber(record: Record<string, unknown>, key: string): number | undefined {
  const value = record[key]
  return typeof value === "number" && Number.isFinite(value) ? value : undefined
}

function lookupRefTarget(ref: string, root: JsonObject): Record<string, unknown> | null {
  const match = ref.match(/^#\/(\$defs|definitions)\/(.+)$/)
  if (!match) return null
  const container = root[match[1]]
  if (!isRecord(container)) return null
  const target = container[match[2]]
  return isRecord(target) ? target : null
}

function mergeDefined(
  base: Record<string, unknown>,
  override: Record<string, unknown>,
): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...base }
  for (const [key, value] of Object.entries(override)) {
    if (value !== undefined) {
      merged[key] = value
    }
  }
  return merged
}

function resolveJsonRef(raw: Record<string, unknown>, root: JsonObject): Record<string, unknown> {
  const ref = readString(raw, "$ref")
  if (!ref) return raw
  const target = lookupRefTarget(ref, root)
  return target ? mergeDefined(target, raw) : raw
}

function pickUnionVariants(resolved: Record<string, unknown>): unknown[] | null {
  if (Array.isArray(resolved.anyOf)) return resolved.anyOf
  if (Array.isArray(resolved.oneOf)) return resolved.oneOf
  return null
}

function unwrapNullableSchema(
  raw: Record<string, unknown>,
  root: JsonObject,
): { schema: Record<string, unknown>; nullable: boolean } {
  const resolved = resolveJsonRef(raw, root)
  const variants = pickUnionVariants(resolved)
  if (!variants) {
    return { schema: resolved, nullable: resolved.type === "null" }
  }
  const nonNull = variants.filter((item): item is Record<string, unknown> => isRecord(item) && item.type !== "null")
  const nullable = nonNull.length < variants.length
  const firstBranch = nonNull[0]
  if (!firstBranch) {
    return { schema: resolved, nullable }
  }
  const inner = resolveJsonRef(firstBranch, root)
  return { schema: mergeDefined(inner, resolved), nullable }
}

function isEnumPrimitive(value: unknown): value is EnumPrimitive {
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean"
}

function extractEnumValues(schema: Record<string, unknown>): EnumPrimitive[] {
  return Array.isArray(schema.enum) ? schema.enum.filter(isEnumPrimitive) : []
}

const PRIMITIVE_KIND_MAP: Record<string, SchemaFieldKind> = {
  boolean: "boolean",
  integer: "integer",
  number: "number",
  array: "array",
}

function inferFieldKind(schema: Record<string, unknown>, enumValues: EnumPrimitive[]): SchemaFieldKind {
  if (enumValues.length > 0) return "enum"
  const rawType = readString(schema, "type") ?? ""
  return PRIMITIVE_KIND_MAP[rawType] ?? "string"
}

function readLocalizedSchemaString(
  schema: Record<string, unknown>,
  key: string,
  locale: Locale,
): string | undefined {
  const base = readString(schema, key)?.trim() || undefined
  if (locale !== "zh") return base
  return readString(schema, `${key}_zh`)?.trim() || base
}

function parseSchemaField(
  name: string,
  rawProp: unknown,
  requiredSet: Set<string>,
  rootSchema: JsonObject,
  locale: Locale,
): ParsedSchemaField | null {
  if (!isRecord(rawProp)) return null
  const { schema, nullable } = unwrapNullableSchema(rawProp, rootSchema)
  const enumValues = extractEnumValues(schema)
  const label = readLocalizedSchemaString(schema, "title", locale) || name
  return {
    name,
    label,
    description: readLocalizedSchemaString(schema, "description", locale),
    placeholder: readLocalizedSchemaString(schema, "placeholder", locale),
    kind: inferFieldKind(schema, enumValues),
    required: requiredSet.has(name),
    nullable,
    defaultValue: schema.default as JsonValue | undefined,
    enumValues,
    minimum: readNumber(schema, "minimum"),
    maximum: readNumber(schema, "maximum"),
    minLength: readNumber(schema, "minLength"),
    maxLength: readNumber(schema, "maxLength"),
  }
}

function parseSchemaFields(parametersSchema: JsonObject, locale: Locale): ParsedSchemaField[] {
  const properties = parametersSchema.properties
  if (!isRecord(properties)) return []
  const requiredRaw = Array.isArray(parametersSchema.required) ? parametersSchema.required : []
  const requiredSet = new Set(requiredRaw.filter((item): item is string => typeof item === "string"))
  const fields: ParsedSchemaField[] = []
  for (const [name, propSchema] of Object.entries(properties)) {
    const parsed = parseSchemaField(name, propSchema, requiredSet, parametersSchema, locale)
    if (parsed) fields.push(parsed)
  }
  return fields
}

function initialEnumValue(field: ParsedSchemaField): string {
  if (field.defaultValue !== undefined && field.defaultValue !== null) {
    return String(field.defaultValue)
  }
  if (field.required && field.enumValues.length > 0) {
    return String(field.enumValues[0])
  }
  return ""
}

function initialNumericValue(defaultValue: JsonValue | undefined): string {
  return typeof defaultValue === "number" ? String(defaultValue) : ""
}

function initialFieldValue(field: ParsedSchemaField): FormFieldValue {
  switch (field.kind) {
    case "boolean":
      return typeof field.defaultValue === "boolean" ? field.defaultValue : false
    case "enum":
      return initialEnumValue(field)
    case "array":
      return Array.isArray(field.defaultValue) ? field.defaultValue.map(String).join(", ") : ""
    case "integer":
    case "number":
      return initialNumericValue(field.defaultValue)
    case "string":
      return typeof field.defaultValue === "string" ? field.defaultValue : ""
  }
}

function emptyFieldOutcome(field: ParsedSchemaField, copy: CopyBundle): { value?: JsonValue; error?: string } {
  if (field.required && !field.nullable) return { error: copy.fieldRequired(field.label) }
  return field.nullable ? { value: null } : {}
}

function validateEnumField(
  field: ParsedSchemaField,
  raw: FormFieldValue,
  copy: CopyBundle,
): { value?: JsonValue; error?: string } {
  const text = String(raw)
  if (text === "") return emptyFieldOutcome(field, copy)
  const matched = field.enumValues.find((candidate) => String(candidate) === text)
  return { value: matched !== undefined ? matched : text }
}

function validateNumericBounds(field: ParsedSchemaField, num: number, copy: CopyBundle): string | undefined {
  if (field.minimum !== undefined && num < field.minimum) return copy.fieldMinimum(field.label, field.minimum)
  if (field.maximum !== undefined && num > field.maximum) return copy.fieldMaximum(field.label, field.maximum)
  return undefined
}

function validateNumericField(
  field: ParsedSchemaField,
  raw: FormFieldValue,
  copy: CopyBundle,
): { value?: JsonValue; error?: string } {
  const trimmed = String(raw).trim()
  if (trimmed === "") return emptyFieldOutcome(field, copy)
  const parsed = Number(trimmed)
  if (!Number.isFinite(parsed)) return { error: copy.fieldInvalidNumber(field.label) }
  if (field.kind === "integer" && !Number.isInteger(parsed)) {
    return { error: copy.fieldInvalidInteger(field.label) }
  }
  const boundError = validateNumericBounds(field, parsed, copy)
  return boundError ? { error: boundError } : { value: parsed }
}

function validateStringField(
  field: ParsedSchemaField,
  raw: FormFieldValue,
  copy: CopyBundle,
): { value?: JsonValue; error?: string } {
  const text = String(raw)
  if (text.trim() === "") return emptyFieldOutcome(field, copy)
  if (field.minLength !== undefined && text.length < field.minLength) {
    return { error: copy.fieldMinLength(field.label, field.minLength) }
  }
  if (field.maxLength !== undefined && text.length > field.maxLength) {
    return { error: copy.fieldMaxLength(field.label, field.maxLength) }
  }
  return { value: text }
}

function validateArrayField(
  field: ParsedSchemaField,
  raw: FormFieldValue,
  copy: CopyBundle,
): { value?: JsonValue; error?: string } {
  const items = String(raw)
    .split(/[\n,]+/)
    .map((item) => item.trim())
    .filter(Boolean)
  if (items.length > 0) return { value: items }
  if (field.required && !field.nullable) return { error: copy.fieldRequired(field.label) }
  return field.nullable ? { value: null } : { value: [] }
}

function validateSingleField(
  field: ParsedSchemaField,
  raw: FormFieldValue,
  copy: CopyBundle,
): { value?: JsonValue; error?: string } {
  switch (field.kind) {
    case "boolean":
      return { value: Boolean(raw) }
    case "enum":
      return validateEnumField(field, raw, copy)
    case "integer":
    case "number":
      return validateNumericField(field, raw, copy)
    case "array":
      return validateArrayField(field, raw, copy)
    case "string":
      return validateStringField(field, raw, copy)
  }
}

function validateAndSerializeFields(
  fields: ParsedSchemaField[],
  values: FormValues,
  copy: CopyBundle,
): { params: JsonObject; errors: FieldErrors } {
  const params: JsonObject = {}
  const errors: FieldErrors = {}
  for (const field of fields) {
    const raw = values[field.name] ?? initialFieldValue(field)
    const outcome = validateSingleField(field, raw, copy)
    if (outcome.error) {
      errors[field.name] = outcome.error
    } else if (outcome.value !== undefined) {
      params[field.name] = outcome.value
    }
  }
  return { params, errors }
}

function localizedText(
  locale: Locale,
  enText: string | undefined,
  zhText: string | undefined,
  fallback = "",
): string {
  if (locale === "zh" && zhText) return zhText
  return enText || fallback
}

function mapLogLines(runId: string, logs: RunbookLogEntry[]): LogLine[] {
  return logs.map((entry, index) => ({
    id: `${runId}-${index}`,
    timestamp: entry.timestamp,
    level: entry.level,
    message: entry.message,
  }))
}

function buildConfirmRequest(
  action: RunbookActionSpec,
  preview: RunbookPreviewResponse,
  locale: Locale,
  copy: CopyBundle,
  t: Translator,
): ConfirmActionRequest {
  return {
    title: localizedText(locale, action.title, action.title_zh, action.id),
    description: preview.summary,
    risk: preview.risk,
    targetLabel: action.id,
    targetValue: preview.target,
    warningBanner: preview.warnings.length > 0 ? preview.warnings.join(" ") : undefined,
    details: [
      { label: copy.detailActionId, value: action.id },
      { label: copy.detailTarget, value: preview.target },
      { label: copy.detailMinimumRole, value: t(`rbac.role.${action.minimum_role}`) },
      { label: copy.detailExpiresAt, value: preview.expires_at },
    ],
  }
}

function joinIds(...ids: Array<string | false | undefined>): string | undefined {
  const joined = ids.filter(Boolean).join(" ")
  return joined || undefined
}

function ActionCardButton({
  action,
  selected,
  locale,
  copy,
  onSelect,
}: {
  action: RunbookActionSpec
  selected: boolean
  locale: Locale
  copy: CopyBundle
  onSelect: (actionId: string) => void
}) {
  const { t } = useLocale()
  const title = localizedText(locale, action.title, action.title_zh, action.id)
  const description = localizedText(locale, action.description, action.description_zh)
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={() => onSelect(action.id)}
      className={cn(
        "w-full rounded-lg border p-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
        selected
          ? "border-accent bg-accent-soft/35 ring-1 ring-accent"
          : "border-line bg-panel hover:bg-panel-inset",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-sm font-semibold text-ink">{title}</span>
        <Badge tone={RISK_TONES[action.risk]}>{t(`ops.risk.${action.risk}`)}</Badge>
      </div>
      <div className="mt-1 font-mono text-xs text-muted">{action.id}</div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <Badge tone="neutral">{t(`rbac.role.${action.minimum_role}`)}</Badge>
        {action.confirm ? <Badge tone="info">{copy.confirmBadge}</Badge> : null}
      </div>
      {description ? <p className="mt-2 text-xs leading-5 text-muted">{description}</p> : null}
    </button>
  )
}

function ActionListPanel({
  actions,
  selectedId,
  locale,
  copy,
  onSelect,
}: {
  actions: RunbookActionSpec[]
  selectedId: string | null
  locale: Locale
  copy: CopyBundle
  onSelect: (actionId: string) => void
}) {
  return (
    <section aria-label={copy.actionsHeading} className="min-w-0 space-y-2.5">
      <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">{copy.actionsHeading}</h2>
      <div className="space-y-2.5">
        {actions.map((action) => (
          <ActionCardButton
            key={action.id}
            action={action}
            selected={action.id === selectedId}
            locale={locale}
            copy={copy}
            onSelect={onSelect}
          />
        ))}
      </div>
    </section>
  )
}

function FieldLabel({
  htmlFor,
  label,
  required,
}: {
  htmlFor: string
  label: string
  required: boolean
}) {
  return (
    <label htmlFor={htmlFor} className="block text-xs font-medium text-ink">
      <span>{label}</span>
      {required ? <span className="ml-1 text-danger-ink" aria-hidden="true">*</span> : null}
    </label>
  )
}

function FieldHelperAndError({
  description,
  hint,
  error,
  descId,
  errId,
}: {
  description?: string
  hint?: string
  error?: string
  descId: string
  errId: string
}) {
  return (
    <>
      {description || hint ? (
        <div id={descId} className="space-y-0.5 text-xs leading-5 text-muted">
          {description ? <p>{description}</p> : null}
          {hint ? <p>{hint}</p> : null}
        </div>
      ) : null}
      {error ? <p id={errId} className="text-xs font-medium text-danger-ink">{error}</p> : null}
    </>
  )
}

function BooleanFieldControl({
  field,
  inputId,
  checked,
  disabled,
  error,
  onChange,
}: {
  field: ParsedSchemaField
  inputId: string
  checked: boolean
  disabled: boolean
  error?: string
  onChange: (value: boolean) => void
}) {
  const descId = `${inputId}-desc`
  const errId = `${inputId}-err`
  return (
    <div className="space-y-1.5 rounded-md border border-line bg-panel-inset px-3 py-2.5">
      <div className="flex items-start gap-2.5">
        <input
          id={inputId}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          aria-describedby={joinIds(Boolean(field.description) && descId, Boolean(error) && errId)}
          onChange={(event) => onChange(event.target.checked)}
          className="mt-0.5 h-4 w-4 rounded border-line bg-panel text-accent focus:ring-2 focus:ring-accent/30"
        />
        <div className="min-w-0 flex-1 space-y-1">
          <FieldLabel htmlFor={inputId} label={field.label} required={field.required && !field.nullable} />
          <FieldHelperAndError description={field.description} error={error} descId={descId} errId={errId} />
        </div>
      </div>
    </div>
  )
}

function SelectFieldControl({
  field,
  inputId,
  value,
  disabled,
  error,
  copy,
  onChange,
}: {
  field: ParsedSchemaField
  inputId: string
  value: string
  disabled: boolean
  error?: string
  copy: CopyBundle
  onChange: (value: string) => void
}) {
  const descId = `${inputId}-desc`
  const errId = `${inputId}-err`
  const showEmptyOption = !field.required || field.nullable || value === ""
  return (
    <div className="space-y-1.5">
      <FieldLabel htmlFor={inputId} label={field.label} required={field.required && !field.nullable} />
      <select
        id={inputId}
        value={value}
        disabled={disabled}
        aria-invalid={Boolean(error)}
        aria-describedby={joinIds(Boolean(field.description) && descId, Boolean(error) && errId)}
        onChange={(event) => onChange(event.target.value)}
        className={cn(
          "w-full rounded-md border bg-panel-inset px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30",
          error ? "border-danger" : "border-line",
        )}
      >
        {showEmptyOption ? <option value="">{copy.selectPlaceholder}</option> : null}
        {field.enumValues.map((optionValue) => {
          const textValue = String(optionValue)
          return <option key={textValue} value={textValue}>{textValue}</option>
        })}
      </select>
      <FieldHelperAndError description={field.description} error={error} descId={descId} errId={errId} />
    </div>
  )
}

function buildInputAttributes(field: ParsedSchemaField) {
  if (field.kind === "integer" || field.kind === "number") {
    return {
      type: "number" as const,
      min: field.minimum,
      max: field.maximum,
      step: field.kind === "integer" ? 1 : ("any" as const),
    }
  }
  return {
    type: "text" as const,
    minLength: field.minLength,
    maxLength: field.maxLength,
  }
}

function TextOrNumberFieldControl({
  field,
  inputId,
  value,
  disabled,
  error,
  copy,
  onChange,
}: {
  field: ParsedSchemaField
  inputId: string
  value: string
  disabled: boolean
  error?: string
  copy: CopyBundle
  onChange: (value: string) => void
}) {
  const descId = `${inputId}-desc`
  const errId = `${inputId}-err`
  const hint = field.kind === "array" ? copy.arrayHint : undefined
  const hasHelper = Boolean(field.description || hint)
  const inputAttrs = buildInputAttributes(field)
  return (
    <div className="space-y-1.5">
      <FieldLabel htmlFor={inputId} label={field.label} required={field.required && !field.nullable} />
      <input
        id={inputId}
        {...inputAttrs}
        value={value}
        disabled={disabled}
        placeholder={field.placeholder}
        aria-invalid={Boolean(error)}
        aria-describedby={joinIds(hasHelper && descId, Boolean(error) && errId)}
        onChange={(event) => onChange(event.target.value)}
        className={cn(
          "w-full rounded-md border bg-panel-inset px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30",
          error ? "border-danger" : "border-line",
        )}
      />
      <FieldHelperAndError description={field.description} hint={hint} error={error} descId={descId} errId={errId} />
    </div>
  )
}

function SchemaFieldControl({
  field,
  formId,
  value,
  disabled,
  error,
  copy,
  onChange,
}: {
  field: ParsedSchemaField
  formId: string
  value: FormFieldValue
  disabled: boolean
  error?: string
  copy: CopyBundle
  onChange: (name: string, value: FormFieldValue) => void
}) {
  const inputId = `${formId}-${field.name}`
  if (field.kind === "boolean") {
    return (
      <BooleanFieldControl
        field={field}
        inputId={inputId}
        checked={Boolean(value)}
        disabled={disabled}
        error={error}
        onChange={(next) => onChange(field.name, next)}
      />
    )
  }
  if (field.kind === "enum") {
    return (
      <SelectFieldControl
        field={field}
        inputId={inputId}
        value={String(value)}
        disabled={disabled}
        error={error}
        copy={copy}
        onChange={(next) => onChange(field.name, next)}
      />
    )
  }
  return (
    <TextOrNumberFieldControl
      field={field}
      inputId={inputId}
      value={String(value)}
      disabled={disabled}
      error={error}
      copy={copy}
      onChange={(next) => onChange(field.name, next)}
    />
  )
}

function isFullWidthField(field: ParsedSchemaField, totalFields: number): boolean {
  if (totalFields <= 1) return true
  if (field.kind === "boolean" || field.kind === "array") return true
  return (field.description?.length ?? 0) > 80
}

function ActionRunnerHeader({
  action,
  locale,
  copy,
}: {
  action: RunbookActionSpec
  locale: Locale
  copy: CopyBundle
}) {
  const { t } = useLocale()
  const title = localizedText(locale, action.title, action.title_zh, action.id)
  const description = localizedText(locale, action.description, action.description_zh)
  return (
    <CardHeader>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-ink">{title}</h2>
          <p className="mt-0.5 font-mono text-xs text-muted">{action.id}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={RISK_TONES[action.risk]}>{t(`ops.risk.${action.risk}`)}</Badge>
          <Badge tone="neutral">{t(`rbac.role.${action.minimum_role}`)}</Badge>
          {action.confirm ? (
            <Badge tone="info" className="gap-1">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              {copy.confirmBadge}
            </Badge>
          ) : null}
        </div>
      </div>
      {description ? <p className="pt-1 text-xs leading-5 text-muted">{description}</p> : null}
    </CardHeader>
  )
}

function ActionRunnerCard({
  action,
  fields,
  values,
  errors,
  submitting,
  locale,
  copy,
  onFieldChange,
  onErrorsChange,
  onPreviewSubmit,
}: {
  action: RunbookActionSpec
  fields: ParsedSchemaField[]
  values: FormValues
  errors: FieldErrors
  submitting: boolean
  locale: Locale
  copy: CopyBundle
  onFieldChange: (name: string, value: FormFieldValue) => void
  onErrorsChange: (errors: FieldErrors) => void
  onPreviewSubmit: (params: JsonObject) => void
}) {
  const formId = useId()
  const buttonLabel = submitting ? copy.submitting : (action.confirm ? copy.previewAndRun : copy.runAction)

  const handleSubmit = () => {
    const validated = validateAndSerializeFields(fields, values, copy)
    onErrorsChange(validated.errors)
    if (Object.keys(validated.errors).length === 0) {
      onPreviewSubmit(validated.params)
    }
  }

  return (
    <Card>
      <ActionRunnerHeader action={action} locale={locale} copy={copy} />
      <CardContent>
        <form
          noValidate
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            handleSubmit()
          }}
        >
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">{copy.parametersHeading}</h3>
            {fields.length === 0 ? (
              <p className="rounded-md border border-line bg-panel-inset px-3 py-2.5 text-xs text-muted">
                {copy.noParameters}
              </p>
            ) : (
              <div className="grid gap-3.5 sm:grid-cols-2">
                {fields.map((field) => (
                  <div
                    key={field.name}
                    className={cn("min-w-0", isFullWidthField(field, fields.length) && "sm:col-span-2")}
                  >
                    <SchemaFieldControl
                      field={field}
                      formId={formId}
                      value={values[field.name] ?? initialFieldValue(field)}
                      disabled={submitting}
                      error={errors[field.name]}
                      copy={copy}
                      onChange={onFieldChange}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="flex items-center justify-end">
            <Button type="submit" variant="primary" disabled={submitting} aria-busy={submitting}>
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              {buttonLabel}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator === "undefined" || typeof navigator.clipboard?.writeText !== "function") {
    return false
  }
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

function ResultOutputBlock({
  runId,
  result,
  copy,
}: {
  runId: string
  result: JsonValue
  copy: CopyBundle
}) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const copyTimerRef = useRef<number | null>(null)
  const hasResult = result !== null && result !== undefined
  const formattedResult = useMemo(
    () => (hasResult ? JSON.stringify(result, null, 2) : ""),
    [hasResult, result],
  )
  const currentKey = `${runId}:${formattedResult}`
  const copied = copiedKey === currentKey

  useEffect(() => () => {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current)
    }
  }, [])

  if (!hasResult) return null

  const handleCopy = async () => {
    if (!(await copyTextToClipboard(formattedResult))) return
    setCopiedKey(currentKey)
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current)
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedKey(null)
      copyTimerRef.current = null
    }, 1800)
  }

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">{copy.resultTitle}</h3>
        <Button type="button" variant="ghost" size="small" onClick={() => void handleCopy()}>
          {copied ? (
            <Check className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
          ) : (
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {copied ? copy.copiedJson : copy.copyJson}
        </Button>
      </div>
      <pre className="max-w-full overflow-x-auto rounded-md border border-line bg-panel-inset p-3.5 font-mono text-xs leading-6 text-ink">
        {formattedResult}
      </pre>
    </div>
  )
}

function RunOutputPanel({
  pluginId,
  run,
  streamUrl,
  inspecting,
  copy,
}: {
  pluginId: string
  run: DisplayedRun
  streamUrl?: string
  inspecting: boolean
  copy: CopyBundle
}) {
  const logLines = useMemo(() => mapLogLines(run.run_id, run.logs), [run.logs, run.run_id])
  return (
    <Card data-testid="runbook-output-panel">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-ink">{copy.outputHeading}</h2>
            <Status value={run.status} />
            <Badge tone="neutral" className="font-mono">{run.run_id}</Badge>
            {run.audit_id ? <Badge tone="info" className="font-mono">{copy.auditLabel(run.audit_id)}</Badge> : null}
            {inspecting ? <span className="text-xs text-muted">{copy.inspectingRun}</span> : null}
          </div>
          <span className="font-mono text-xs text-muted">{run.action_id}</span>
        </div>
        <p className="text-xs leading-5 text-muted">{run.summary}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        <LogViewer
          title={copy.logsTitle}
          lines={logLines}
          streamUrl={streamUrl}
          emptyMessage={copy.noLogs}
          downloadFileName={`${pluginId}-${run.run_id}.log`}
        />
        <ResultOutputBlock runId={run.run_id} result={run.result} copy={copy} />
      </CardContent>
    </Card>
  )
}

function buildRecentRunColumns(copy: CopyBundle): DataTableColumn<RunbookRecentRun>[] {
  return [
    {
      id: "run_id",
      header: copy.colRunId,
      accessor: (row) => row.run_id,
      cell: (row) => <span className="font-mono text-xs">{row.run_id}</span>,
      nowrap: true,
    },
    {
      id: "action_id",
      header: copy.colAction,
      accessor: (row) => row.action_id,
      cell: (row) => <span className="font-mono text-xs">{row.action_id}</span>,
      nowrap: true,
    },
    {
      id: "actor",
      header: copy.colActor,
      accessor: (row) => row.actor,
      cell: (row) => <span className="text-xs">{row.actor}</span>,
      hideBelow: "sm",
    },
    {
      id: "status",
      header: copy.colStatus,
      accessor: (row) => row.status,
      cell: (row) => <Status value={row.status} />,
      nowrap: true,
    },
    {
      id: "summary",
      header: copy.colSummary,
      accessor: (row) => row.summary,
      cell: (row) => <span className="text-xs text-muted">{row.summary}</span>,
      truncate: true,
      hideBelow: "md",
    },
    {
      id: "started_at",
      header: copy.colStarted,
      accessor: (row) => row.started_at,
      cell: (row) => <RelativeTime value={row.started_at} className="text-xs text-muted" />,
      nowrap: true,
      align: "right",
    },
  ]
}

function RecentRunsSection({
  runs,
  copy,
  onSelectRun,
}: {
  runs: RunbookRecentRun[]
  copy: CopyBundle
  onSelectRun?: (runId: string) => void
}) {
  const columns = useMemo(() => buildRecentRunColumns(copy), [copy])
  return (
    <section className="space-y-2.5">
      <h2 className="text-sm font-semibold text-ink">{copy.recentRunsHeading}</h2>
      <DataTable
        columns={columns}
        rows={runs}
        rowKey={(row) => row.run_id}
        emptyTitle={copy.noRecentRuns}
        density="compact"
        onRowClick={onSelectRun ? (row) => onSelectRun(row.run_id) : undefined}
        data-testid="runbook-recent-runs"
      />
    </section>
  )
}

function RunbookHeader({
  plugin,
  spec,
  loading,
  locale,
  copy,
  onRefresh,
}: {
  plugin: PluginView
  spec: RunbookSpecResponse
  loading: boolean
  locale: Locale
  copy: CopyBundle
  onRefresh: () => void
}) {
  const { t } = useLocale()
  const title = localizedText(locale, spec.title, spec.title_zh, plugin.name)
  const description = localizedText(locale, spec.description, spec.description_zh, plugin.description)
  return (
    <PageHeader
      title={title}
      description={description}
      meta={
        <>
          <span className="font-mono">{plugin.id}</span>
          <Badge className="tabular-nums">{copy.actionCount(spec.actions.length)}</Badge>
        </>
      }
      actions={
        <Button variant="secondary" size="small" disabled={loading} aria-busy={loading} onClick={onRefresh}>
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> {t("common.refresh")}
        </Button>
      }
    />
  )
}

function useRunbookExecution(
  pluginId: string,
  transport: SchemaRunbookTransport,
  refreshSilently: () => Promise<void>,
  locale: Locale,
  copy: CopyBundle,
) {
  const { t } = useLocale()
  const [submitting, setSubmitting] = useState(false)
  const [executingConfirm, setExecutingConfirm] = useState(false)
  const [pendingConfirmation, setPendingConfirmation] = useState<PendingConfirmation | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [activeRun, setActiveRun] = useState<DisplayedRun | null>(null)
  const [inspectingRun, setInspectingRun] = useState(false)
  const inspectAbortRef = useRef<AbortController | null>(null)

  useEffect(() => () => inspectAbortRef.current?.abort(), [])

  const formatAuthError = useCallback((err: unknown, fallback: string) => (
    apiErrorMessage(err, fallback, {
      authenticationRequired: t("error.authenticationRequired"),
      permissionDenied: t("error.permissionDenied"),
    })
  ), [t])

  const executeToken = useCallback(async (action: RunbookActionSpec, preview: RunbookPreviewResponse) => {
    try {
      const executed = await transport.executeAction(pluginId, action.id, preview.token)
      setActiveRun({
        run_id: executed.run_id,
        audit_id: executed.audit_id,
        action_id: executed.action_id,
        target: preview.target,
        risk: preview.risk,
        status: executed.status,
        summary: executed.summary,
        logs: executed.logs,
        result: executed.result,
      })
      await refreshSilently()
    } catch (err) {
      setActionError(formatAuthError(err, copy.executeFailed))
    }
  }, [copy.executeFailed, formatAuthError, pluginId, refreshSilently, transport])

  const previewAndRun = useCallback(async (action: RunbookActionSpec, params: JsonObject) => {
    setActionError(null)
    setSubmitting(true)
    try {
      const preview = await transport.previewAction(pluginId, action.id, params)
      if (action.confirm) {
        setPendingConfirmation({ action, preview })
      } else {
        await executeToken(action, preview)
      }
    } catch (err) {
      setActionError(formatAuthError(err, copy.previewFailed))
    } finally {
      setSubmitting(false)
    }
  }, [copy.previewFailed, executeToken, formatAuthError, pluginId, transport])

  const confirmExecution = useCallback(async () => {
    if (!pendingConfirmation) return
    const { action, preview } = pendingConfirmation
    setExecutingConfirm(true)
    setActionError(null)
    try {
      await executeToken(action, preview)
    } finally {
      setExecutingConfirm(false)
      setPendingConfirmation(null)
    }
  }, [executeToken, pendingConfirmation])

  const cancelConfirmation = useCallback(() => {
    if (!executingConfirm) setPendingConfirmation(null)
  }, [executingConfirm])

  const inspectRun = useCallback(async (runId: string) => {
    if (!transport.getRun) return
    inspectAbortRef.current?.abort()
    const controller = new AbortController()
    inspectAbortRef.current = controller
    setInspectingRun(true)
    setActionError(null)
    try {
      const detail = await transport.getRun(pluginId, runId, controller.signal)
      if (!controller.signal.aborted) setActiveRun(detail)
    } catch (err) {
      if (!controller.signal.aborted) {
        setActionError(formatAuthError(err, copy.inspectFailed))
      }
    } finally {
      if (!controller.signal.aborted) setInspectingRun(false)
    }
  }, [copy.inspectFailed, formatAuthError, pluginId, transport])

  const confirmRequest = pendingConfirmation
    ? buildConfirmRequest(pendingConfirmation.action, pendingConfirmation.preview, locale, copy, t)
    : null

  return {
    submitting,
    executingConfirm,
    confirmRequest,
    actionError,
    activeRun,
    inspectingRun,
    clearActionError: () => setActionError(null),
    previewAndRun,
    confirmExecution,
    cancelConfirmation,
    inspectRun,
  }
}

function resolveStreamUrl(
  pluginId: string,
  activeRun: DisplayedRun | null,
  transport: SchemaRunbookTransport,
): string | undefined {
  if (!activeRun || activeRun.status !== "running" || !transport.streamUrl) return undefined
  return transport.streamUrl(pluginId, activeRun.run_id)
}

function resolveSelectedAction(
  actions: RunbookActionSpec[],
  selectedActionId: string | null,
): RunbookActionSpec | null {
  if (actions.length === 0) return null
  return actions.find((item) => item.id === selectedActionId) ?? actions[0]
}

function getActionDraft(
  action: RunbookActionSpec | null,
  draftsByAction: Record<string, FormValues>,
  errorsByAction: Record<string, FieldErrors>,
): { values: FormValues; errors: FieldErrors } {
  if (!action) return { values: EMPTY_VALUES, errors: EMPTY_ERRORS }
  return {
    values: draftsByAction[action.id] ?? EMPTY_VALUES,
    errors: errorsByAction[action.id] ?? EMPTY_ERRORS,
  }
}

function RunbookWorkspaceBody({
  plugin,
  spec,
  specError,
  loading,
  locale,
  copy,
  selectedAction,
  selectedFields,
  draftValues,
  draftErrors,
  execution,
  transport,
  onRefresh,
  onSelectAction,
  onFieldChange,
  onErrorsChange,
}: {
  plugin: PluginView
  spec: RunbookSpecResponse
  specError: string | null
  loading: boolean
  locale: Locale
  copy: CopyBundle
  selectedAction: RunbookActionSpec | null
  selectedFields: ParsedSchemaField[]
  draftValues: FormValues
  draftErrors: FieldErrors
  execution: ReturnType<typeof useRunbookExecution>
  transport: SchemaRunbookTransport
  onRefresh: () => void
  onSelectAction: (actionId: string) => void
  onFieldChange: (actionId: string, name: string, value: FormFieldValue) => void
  onErrorsChange: (actionId: string, errors: FieldErrors) => void
}) {
  const topBannerError = execution.actionError ?? specError
  return (
    <div className="space-y-5">
      <RunbookHeader plugin={plugin} spec={spec} loading={loading} locale={locale} copy={copy} onRefresh={onRefresh} />

      {topBannerError ? (
        <p role="alert" className="rounded-md border border-danger/25 bg-danger-soft px-3.5 py-2.5 text-xs text-danger-ink">
          {topBannerError}
        </p>
      ) : null}

      {spec.actions.length === 0 ? (
        <StatePanel kind="empty" title={copy.noActionsTitle} description={copy.noActionsDescription} />
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
          <ActionListPanel
            actions={spec.actions}
            selectedId={selectedAction?.id ?? null}
            locale={locale}
            copy={copy}
            onSelect={onSelectAction}
          />
          <div className="min-w-0 space-y-5">
            {selectedAction ? (
              <ActionRunnerCard
                key={`${plugin.id}:${selectedAction.id}`}
                action={selectedAction}
                fields={selectedFields}
                values={draftValues}
                errors={draftErrors}
                submitting={execution.submitting}
                locale={locale}
                copy={copy}
                onFieldChange={(name, value) => onFieldChange(selectedAction.id, name, value)}
                onErrorsChange={(nextErrors) => onErrorsChange(selectedAction.id, nextErrors)}
                onPreviewSubmit={(params) => void execution.previewAndRun(selectedAction, params)}
              />
            ) : null}
            {execution.activeRun ? (
              <RunOutputPanel
                pluginId={plugin.id}
                run={execution.activeRun}
                streamUrl={resolveStreamUrl(plugin.id, execution.activeRun, transport)}
                inspecting={execution.inspectingRun}
                copy={copy}
              />
            ) : null}
          </div>
        </div>
      )}

      <RecentRunsSection
        runs={spec.recent_runs}
        copy={copy}
        onSelectRun={transport.getRun ? (runId) => void execution.inspectRun(runId) : undefined}
      />

      <ConfirmActionDialog
        open={execution.confirmRequest !== null}
        request={execution.confirmRequest}
        pending={execution.executingConfirm}
        onConfirm={() => void execution.confirmExecution()}
        onCancel={execution.cancelConfirmation}
      />
    </div>
  )
}

function SchemaRunbookWorkspaceInner({
  plugin,
  transport,
}: {
  plugin: PluginView
  transport: SchemaRunbookTransport
}) {
  const { locale } = useLocale()
  const copy = COPY_BY_LOCALE[locale]
  const {
    data: spec,
    error: specError,
    loading,
    refresh,
    replace,
  } = useAsyncResource((signal) => transport.getSpec(plugin.id, signal), plugin.id)

  const [selectedActionId, setSelectedActionId] = useState<string | null>(null)
  const [draftsByAction, setDraftsByAction] = useState<Record<string, FormValues>>({})
  const [errorsByAction, setErrorsByAction] = useState<Record<string, FieldErrors>>({})

  const refreshSilently = useCallback(async () => {
    try {
      const next = await transport.getSpec(plugin.id)
      replace(next)
    } catch {
      // Keep current spec and execution output visible if post-run refresh fails.
    }
  }, [plugin.id, replace, transport])

  const execution = useRunbookExecution(plugin.id, transport, refreshSilently, locale, copy)
  const selectedAction = useMemo(
    () => (spec ? resolveSelectedAction(spec.actions, selectedActionId) : null),
    [selectedActionId, spec],
  )
  const selectedFields = useMemo(
    () => (selectedAction ? parseSchemaFields(selectedAction.parameters_schema, locale) : []),
    [locale, selectedAction],
  )
  const draft = getActionDraft(selectedAction, draftsByAction, errorsByAction)

  const handleFieldChange = useCallback((actionId: string, name: string, value: FormFieldValue) => {
    setDraftsByAction((prev) => ({
      ...prev,
      [actionId]: { ...(prev[actionId] ?? {}), [name]: value },
    }))
    setErrorsByAction((prev) => {
      const current = prev[actionId]
      if (!current || !(name in current)) return prev
      const nextActionErrors = { ...current }
      delete nextActionErrors[name]
      return { ...prev, [actionId]: nextActionErrors }
    })
  }, [])

  const handleErrorsChange = useCallback((actionId: string, nextErrors: FieldErrors) => {
    setErrorsByAction((prev) => ({ ...prev, [actionId]: nextErrors }))
  }, [])

  if (loading && !spec) {
    return <StatePanel kind="loading" title={copy.loadingTitle} />
  }
  if (specError && !spec) {
    return <StatePanel kind="error" title={copy.loadErrorTitle} description={specError} onRetry={refresh} />
  }
  if (!spec) return null

  return (
    <RunbookWorkspaceBody
      plugin={plugin}
      spec={spec}
      specError={specError}
      loading={loading}
      locale={locale}
      copy={copy}
      selectedAction={selectedAction}
      selectedFields={selectedFields}
      draftValues={draft.values}
      draftErrors={draft.errors}
      execution={execution}
      transport={transport}
      onRefresh={() => void refresh()}
      onSelectAction={(id) => {
        setSelectedActionId(id)
        execution.clearActionError()
      }}
      onFieldChange={handleFieldChange}
      onErrorsChange={handleErrorsChange}
    />
  )
}

export function SchemaRunbookWorkspace({
  plugin,
  transport = DEFAULT_TRANSPORT,
}: {
  plugin: PluginView
  transport?: SchemaRunbookTransport
}) {
  return <SchemaRunbookWorkspaceInner key={plugin.id} plugin={plugin} transport={transport} />
}
