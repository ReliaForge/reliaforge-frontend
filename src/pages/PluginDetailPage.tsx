import { ArrowLeft, ArrowUpRight, Play, RefreshCw, Square, type LucideIcon } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { Link, useParams } from "react-router-dom"
import type { ConfirmActionRequest } from "@reliaforge/plugin-sdk"
import { PageHeader } from "@/components/common/PageHeader"
import { StatePanel } from "@/components/common/StatePanel"
import { ConfirmActionDialog } from "@/components/ops/ConfirmActionDialog"
import { RelativeTime } from "@/components/ops/RelativeTime"
import { Status } from "@/components/ops/Status"
import { PluginStateBadge } from "@/components/plugins/PluginStateBadge"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { usePlugin, type UsePluginReturn } from "@/hooks/usePlugins"
import {
  canOpenPluginWorkspace,
  pluginPresentation,
  resolvePluginWorkspaceRoute,
} from "@/i18n/pluginPresentation"
import type { Translator } from "@/i18n/types"
import { useLocale } from "@/i18n/useLocale"
import { usePluginRuntime } from "@/runtime/PluginRuntimeProvider"
import type { JsonObject, JsonValue, PluginAction, PluginView } from "@/types/plugin"

interface ActionDefinition {
  icon: LucideIcon
  variant: "primary" | "secondary" | "danger"
}

interface SettingsFieldRow {
  key: string
  envVar: string
  typeLabel: string
  defaultLabel: string
  constraints: string[]
  description: string | null
  isSecret: boolean
  isRequired: boolean
}

const actionDefinitions: Record<PluginAction, ActionDefinition> = {
  start: { icon: Play, variant: "primary" },
  stop: { icon: Square, variant: "danger" },
  restart: { icon: RefreshCw, variant: "secondary" },
}

const NUMERIC_CONSTRAINT_KEYS: ReadonlyArray<readonly [string, string]> = [
  ["minLength", "minLength"],
  ["maxLength", "maxLength"],
  ["minimum", "min"],
  ["maximum", "max"],
  ["exclusiveMinimum", ">"],
  ["exclusiveMaximum", "<"],
  ["minItems", "minItems"],
  ["maxItems", "maxItems"],
]

function isJsonObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function normalizeEnvSegment(value: string): string {
  return value.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").toUpperCase()
}

function resolveRefTarget(schema: JsonObject, defs: JsonObject | null): JsonObject {
  const ref = schema.$ref
  if (typeof ref !== "string" || !defs) return schema
  const defName = ref.split("/").at(-1)
  const target = defName ? defs[defName] : undefined
  return isJsonObject(target) ? { ...target, ...schema } : schema
}

function resolveAnyOfNode(schema: JsonObject, defs: JsonObject | null): { resolved: JsonObject; nullable: boolean } {
  const branches = schema.anyOf
  if (!Array.isArray(branches)) {
    return { resolved: resolveRefTarget(schema, defs), nullable: false }
  }
  const objectBranches = branches.filter(isJsonObject)
  const nullable = objectBranches.some((branch) => branch.type === "null")
  const primary = objectBranches.find((branch) => branch.type !== "null")
  if (!primary) return { resolved: schema, nullable }
  return { resolved: { ...resolveRefTarget(primary, defs), ...schema }, nullable }
}

function formatSchemaType(schema: JsonObject, nullable: boolean): string {
  let baseType = typeof schema.type === "string"
    ? schema.type
    : Array.isArray(schema.enum)
      ? "enum"
      : "any"
  if (baseType === "array" && isJsonObject(schema.items) && typeof schema.items.type === "string") {
    baseType = `array<${schema.items.type}>`
  }
  return nullable ? `${baseType} | null` : baseType
}

function formatDefaultValue(schema: JsonObject, isSecret: boolean): string {
  if (!Object.prototype.hasOwnProperty.call(schema, "default") || schema.default === undefined) {
    return "—"
  }
  const val = schema.default
  if (val === null) return "null"
  if (isSecret) return "••••••"
  if (typeof val === "string") return val === "" ? '""' : val
  if (typeof val === "number" || typeof val === "boolean") return String(val)
  return JSON.stringify(val)
}

function collectNumericConstraints(schema: JsonObject): string[] {
  const items: string[] = []
  for (const [key, label] of NUMERIC_CONSTRAINT_KEYS) {
    const val = schema[key]
    if (typeof val === "number") items.push(`${label}: ${val}`)
  }
  return items
}

function collectConstraints(schema: JsonObject): string[] {
  const items: string[] = []
  if (Array.isArray(schema.enum)) {
    items.push(`enum: ${schema.enum.map((entry) => String(entry)).join(", ")}`)
  }
  if (typeof schema.format === "string" && schema.format !== "password") {
    items.push(`format: ${schema.format}`)
  }
  if (typeof schema.pattern === "string") {
    items.push(`pattern: ${schema.pattern}`)
  }
  return [...items, ...collectNumericConstraints(schema)]
}

function parseSettingsField(
  pluginId: string,
  fieldKey: string,
  rawProp: JsonObject,
  requiredSet: Set<string>,
  defs: JsonObject | null,
): SettingsFieldRow {
  const { resolved, nullable } = resolveAnyOfNode(rawProp, defs)
  const isSecret = resolved.format === "password" || resolved.writeOnly === true
  const envPrefix = normalizeEnvSegment(pluginId)
  const envField = normalizeEnvSegment(fieldKey)
  return {
    key: fieldKey,
    envVar: `RELIAFORGE_${envPrefix}_${envField}`,
    typeLabel: formatSchemaType(resolved, nullable),
    defaultLabel: formatDefaultValue(resolved, isSecret),
    constraints: collectConstraints(resolved),
    description: typeof resolved.description === "string" ? resolved.description : null,
    isSecret,
    isRequired: requiredSet.has(fieldKey),
  }
}

function parseSettingsRows(pluginId: string, settingsSchema: JsonObject): SettingsFieldRow[] {
  const properties = isJsonObject(settingsSchema.properties) ? settingsSchema.properties : null
  if (!properties) return []
  const required = Array.isArray(settingsSchema.required)
    ? new Set(settingsSchema.required.filter((item): item is string => typeof item === "string"))
    : new Set<string>()
  const defs = isJsonObject(settingsSchema.$defs) ? settingsSchema.$defs : null
  return Object.entries(properties).flatMap(([fieldKey, rawProp]) =>
    isJsonObject(rawProp) ? [parseSettingsField(pluginId, fieldKey, rawProp, required, defs)] : [],
  )
}

function humanizeDetailKey(key: string): string {
  const spaced = key.replace(/_/g, " ").trim()
  if (!spaced) return key
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

function buildLifecycleConfirmRequest(
  plugin: PluginView,
  pluginName: string,
  action: PluginAction,
  allPlugins: PluginView[],
  t: Translator,
): ConfirmActionRequest {
  const actionLabel = t(`action.${action}`)
  const dependents = allPlugins
    .filter(
      (candidate) =>
        candidate.id !== plugin.id
        && candidate.state === "running"
        && candidate.dependencies.some((dep) => dep.id === plugin.id),
    )
    .map((candidate) => candidate.id)
  const warningBanner = dependents.length > 0
    ? t("action.dependentsWarning", { plugins: dependents.join(", ") })
    : undefined

  return {
    title: t("action.confirmTitle", { action: actionLabel, name: pluginName }),
    description: t("action.confirm", { action: actionLabel }),
    risk: action === "stop" ? "sensitive" : "reversible",
    requireTypedConfirmation: false,
    targetLabel: t("detail.pluginId"),
    targetValue: plugin.id,
    warningBanner,
    details: [
      { label: t("detail.lifecycle"), value: t(`state.${plugin.state}`) },
      { label: t("detail.version"), value: plugin.version },
    ],
  }
}

function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-line pb-2.5 last:border-b-0 last:pb-0">
      <span className="text-xs text-muted">{label}</span>
      <span className="text-sm font-medium text-ink">{children}</span>
    </div>
  )
}

function HealthDetailValue({ value }: { value: JsonValue }) {
  const { t } = useLocale()
  if (typeof value === "boolean") {
    return (
      <Badge tone={value ? "success" : "neutral"}>
        {value ? t("common.yes") : t("common.no")}
      </Badge>
    )
  }
  if (value === null) {
    return <span className="font-mono text-muted">—</span>
  }
  if (typeof value === "string" || typeof value === "number") {
    return <span className="break-words font-mono text-ink">{String(value)}</span>
  }
  return <span className="break-words font-mono text-muted">{JSON.stringify(value)}</span>
}

function HealthDetailsCard({ details }: { details: PluginView["health"]["details"] }) {
  const { t } = useLocale()
  if (!details || Object.keys(details).length === 0) return null
  return (
    <Card>
      <CardHeader><h2 className="text-sm font-semibold text-ink">{t("detail.healthDetails")}</h2></CardHeader>
      <CardContent>
        <dl className="space-y-2.5 text-xs">
          {Object.entries(details).map(([key, value]) => {
            const label = humanizeDetailKey(key)
            return (
              <div key={key} className="grid gap-1 sm:grid-cols-[14rem_1fr] sm:items-center">
                <dt className="break-words font-medium text-ink" title={key}>
                  <span>{label}</span>
                  {label !== key ? (
                    <span className="block font-mono text-[11px] font-normal text-muted">{key}</span>
                  ) : null}
                </dt>
                <dd><HealthDetailValue value={value} /></dd>
              </div>
            )
          })}
        </dl>
      </CardContent>
    </Card>
  )
}

function SettingsSchemaCard({
  pluginId,
  settingsSchema,
}: {
  pluginId: string
  settingsSchema: JsonObject
}) {
  const { t } = useLocale()
  const rows = parseSettingsRows(pluginId, settingsSchema)

  return (
    <Card>
      <CardHeader><h2 className="text-sm font-semibold text-ink">{t("detail.settingsSchema")}</h2></CardHeader>
      <CardContent className="space-y-4">
        {rows.length === 0 ? (
          <p className="text-xs text-muted">{t("detail.noSettingsFields")}</p>
        ) : (
          <div className="overflow-x-auto rounded-md border border-line">
            <table className="w-full min-w-[38rem] border-collapse text-left text-xs" data-testid="settings-schema-table">
              <thead>
                <tr className="border-b border-line bg-panel-inset text-[11px] font-medium text-muted">
                  <th className="px-3 py-2">{t("detail.envVar")}</th>
                  <th className="px-3 py-2">{t("detail.schemaType")}</th>
                  <th className="px-3 py-2">{t("detail.schemaDefault")}</th>
                  <th className="px-3 py-2">{t("detail.schemaConstraints")}</th>
                  <th className="px-3 py-2">{t("detail.schemaDescription")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((row) => (
                  <tr key={row.key} className="align-top">
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <code className="font-mono text-xs font-medium text-ink">{row.envVar}</code>
                        {row.isSecret ? <Badge tone="warning">{t("detail.schemaSecret")}</Badge> : null}
                        {row.isRequired ? <Badge tone="info">{t("detail.schemaRequired")}</Badge> : null}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono text-muted">{row.typeLabel}</td>
                    <td className="max-w-[14rem] break-words px-3 py-2.5 font-mono text-ink">{row.defaultLabel}</td>
                    <td className="px-3 py-2.5">
                      {row.constraints.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {row.constraints.map((constraint) => (
                            <Badge key={constraint} className="font-mono">{constraint}</Badge>
                          ))}
                        </div>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-muted">{row.description ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <details className="rounded-md border border-line bg-panel-inset">
          <summary
            data-testid="raw-schema-toggle"
            className="cursor-pointer select-none px-3.5 py-2 text-xs font-medium text-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {t("detail.viewRawSchema")}
          </summary>
          <div className="border-t border-line p-3.5">
            <pre className="max-w-full overflow-x-auto font-mono text-xs leading-6 text-ink">
              {JSON.stringify(settingsSchema, null, 2)}
            </pre>
          </div>
        </details>
      </CardContent>
    </Card>
  )
}

function LifecycleActions({
  actions,
  pending,
  disabled,
  onSelectAction,
}: {
  actions: PluginAction[]
  pending: PluginAction | null
  disabled: boolean
  onSelectAction: (action: PluginAction) => void
}) {
  const { t } = useLocale()
  return actions.map((action) => {
    const { icon: Icon, variant } = actionDefinitions[action]
    const label = t(`action.${action}`)
    return (
      <Button
        key={action}
        variant={variant}
        size="small"
        disabled={disabled || pending !== null}
        aria-busy={pending === action}
        onClick={() => onSelectAction(action)}
      >
        <Icon className="h-3.5 w-3.5" aria-hidden="true" /> {label}
      </Button>
    )
  })
}

function PluginDependenciesList({ dependencies }: { dependencies: PluginView["dependencies"] }) {
  const { t } = useLocale()
  return (
    <div>
      <h3 className="text-xs font-medium text-muted">{t("detail.dependencies")}</h3>
      <ul className="mt-2 space-y-1 text-sm">
        {dependencies.length
          ? dependencies.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs">{item.id}</span>
              <span className="font-mono text-xs text-muted">{item.version}</span>
              {item.optional ? <Badge>{t("detail.optional")}</Badge> : null}
            </li>
          ))
          : <li className="text-xs text-muted">{t("detail.noDependencies")}</li>}
      </ul>
    </div>
  )
}

function DetailHeaderActions({
  plugin,
  canOpenWorkspace,
  refreshing,
  actionPending,
  onRefresh,
  onSelectAction,
}: {
  plugin: PluginView
  canOpenWorkspace: boolean
  refreshing: boolean
  actionPending: UsePluginReturn["actionPending"]
  onRefresh: () => Promise<void>
  onSelectAction: (action: PluginAction) => void
}) {
  const { pathFor, t } = useLocale()
  const workspaceRoute = resolvePluginWorkspaceRoute(plugin, pathFor)
  return (
    <>
      {canOpenWorkspace ? (
        <Link
          className="inline-flex h-8 items-center justify-center gap-1.5 rounded-md bg-accent px-3 py-1 text-xs font-medium text-accent-ink transition-colors hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
          to={workspaceRoute}
        >
          {t("detail.openWorkspace")} <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      ) : null}
      <Button variant="secondary" size="small" disabled={refreshing || actionPending !== null} aria-busy={refreshing} onClick={() => void onRefresh()}>
        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> {t("common.refresh")}
      </Button>
      {plugin.available_actions.length ? (
        <LifecycleActions actions={plugin.available_actions} pending={actionPending} disabled={refreshing} onSelectAction={onSelectAction} />
      ) : null}
    </>
  )
}

function PluginDetailContent({
  plugin: data,
  loadedRoutesCount,
  updatedAt,
  refreshing,
  actionPending,
  actionError,
  onRefresh,
  performAction,
}: {
  plugin: PluginView
  loadedRoutesCount: number
  updatedAt: number | null
  refreshing: boolean
  actionPending: UsePluginReturn["actionPending"]
  actionError: UsePluginReturn["actionError"]
  onRefresh: () => Promise<void>
  performAction: UsePluginReturn["performAction"]
}) {
  const { locale, pathFor, t } = useLocale()
  const runtime = usePluginRuntime()
  const [confirmAction, setConfirmAction] = useState<PluginAction | null>(null)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const presentation = pluginPresentation(data, t, {
    locale,
    meta: runtime.loadedPlugins[data.id]?.meta,
  })
  const canOpenWorkspace = canOpenPluginWorkspace(data, loadedRoutesCount)

  const handleSelectAction = (action: PluginAction) => {
    if (action === "stop" || action === "restart") {
      setConfirmAction(action)
      return
    }
    void performAction(action)
  }

  const handleConfirmAction = async () => {
    if (!confirmAction) return
    const action = confirmAction
    try {
      await performAction(action)
    } finally {
      if (mountedRef.current) setConfirmAction(null)
    }
  }

  const confirmRequest = confirmAction
    ? buildLifecycleConfirmRequest(data, presentation.name, confirmAction, runtime.plugins, t)
    : null

  return (
    <div className="space-y-5">
      <Link className="inline-flex items-center gap-1.5 rounded-sm text-xs font-medium text-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2" to={pathFor("/plugins")}>
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> {t("detail.back")}
      </Link>
      <PageHeader
        title={presentation.name}
        meta={
          <>
            <span className="font-mono">{data.id} · API {data.api_version}</span>
            <PluginStateBadge state={data.state} />
            {updatedAt !== null ? (
              <span className="inline-flex items-center gap-1">
                {t("detail.lastChecked")}: <RelativeTime value={updatedAt} />
              </span>
            ) : null}
          </>
        }
        actions={
          <DetailHeaderActions
            plugin={data}
            canOpenWorkspace={canOpenWorkspace}
            refreshing={refreshing}
            actionPending={actionPending}
            onRefresh={onRefresh}
            onSelectAction={handleSelectAction}
          />
        }
      />

      {actionError ? <p className="rounded-md border border-danger/25 bg-danger-soft px-3.5 py-2.5 text-xs text-danger-ink" role="alert">{actionError}</p> : null}

      <section className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><h2 className="text-sm font-semibold text-ink">{t("detail.runtime")}</h2></CardHeader>
          <CardContent className="space-y-3">
            <DetailRow label={t("detail.lifecycle")}><PluginStateBadge state={data.state} /></DetailRow>
            <DetailRow label={t("detail.health")}><Status value={data.health.status} label={t(`health.${data.health.status}`)} /></DetailRow>
            <DetailRow label={t("detail.version")}><span className="font-mono text-xs">{data.version}</span></DetailRow>
            <DetailRow label={t("detail.category")}><span className="text-xs">{presentation.category}</span></DetailRow>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><h2 className="text-sm font-semibold text-ink">{t("detail.contract")}</h2></CardHeader>
          <CardContent className="space-y-4">
            {presentation.description ? <p className="text-xs leading-5 text-muted">{presentation.description}</p> : null}
            <div>
              <h3 className="text-xs font-medium text-muted">{t("detail.capabilities")}</h3>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {data.capabilities.length
                  ? data.capabilities.map((item) => <Badge key={item}>{item}</Badge>)
                  : <span className="text-xs text-muted">{t("detail.noneDeclared")}</span>}
              </div>
            </div>
            <PluginDependenciesList dependencies={data.dependencies} />
          </CardContent>
        </Card>
      </section>

      <HealthDetailsCard details={data.health.details} />

      <SettingsSchemaCard pluginId={data.id} settingsSchema={data.settings_schema} />

      <ConfirmActionDialog
        open={Boolean(confirmRequest)}
        request={confirmRequest}
        pending={actionPending !== null}
        onConfirm={handleConfirmAction}
        onCancel={() => {
          if (actionPending === null) setConfirmAction(null)
        }}
      />
    </div>
  )
}

export function PluginDetailPage() {
  const { t } = useLocale()
  const { pluginId = "" } = useParams<{ pluginId: string }>()
  const { data, error, loading, updatedAt, refresh, actionPending, actionError, performAction } = usePlugin(pluginId)
  const runtime = usePluginRuntime()

  if (loading && !data) return <StatePanel kind="loading" title={t("detail.loadingTitle")} />
  if (error || !data) return <StatePanel kind="error" title={t("detail.errorTitle")} description={[actionError, error || t("detail.notFound")].filter(Boolean).join(" ")} onRetry={refresh} />

  const handleAction = async (action: PluginAction) => {
    try {
      return await performAction(action)
    } finally {
      await runtime.refresh()
    }
  }

  const loadedRoutesCount = runtime.loadedPlugins[data.id]?.routes?.length ?? 0

  return (
    <PluginDetailContent
      plugin={data}
      loadedRoutesCount={loadedRoutesCount}
      updatedAt={updatedAt}
      refreshing={loading}
      actionPending={actionPending}
      actionError={actionError}
      onRefresh={async () => {
        await refresh()
        await runtime.refresh()
      }}
      performAction={handleAction}
    />
  )
}
