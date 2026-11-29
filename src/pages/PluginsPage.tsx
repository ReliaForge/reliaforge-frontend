import { RefreshCw, Search, X } from "lucide-react"
import { useMemo, useState } from "react"
import { PageHeader } from "@/components/common/PageHeader"
import { StatePanel } from "@/components/common/StatePanel"
import { Status } from "@/components/ops/Status"
import { PluginList } from "@/components/plugins/PluginList"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { usePlatformStatus, usePlugins } from "@/hooks/usePlugins"
import type { Locale, MessageKey } from "@/i18n/messages"
import {
  countEffectiveAttention,
  isAttentionPlugin,
  isUnconfigured,
  pluginPresentation,
} from "@/i18n/pluginPresentation"
import type { Translator } from "@/i18n/types"
import { useLocale } from "@/i18n/useLocale"
import { cn } from "@/lib/utils"
import { usePluginRuntime } from "@/runtime/PluginRuntimeProvider"
import type { PlatformStatusResponse, PluginView } from "@/types/plugin"

type PluginStatusFilter = "all" | "healthy" | "attention" | "unconfigured"

interface FilterOption {
  id: PluginStatusFilter
  labelKey: MessageKey
  count: number
}

function isHealthyPlugin(plugin: PluginView): boolean {
  return plugin.state === "running" && plugin.health.status === "healthy" && !isUnconfigured(plugin)
}

function matchesStatusFilter(plugin: PluginView, filter: PluginStatusFilter): boolean {
  if (filter === "all") return true
  if (filter === "healthy") return isHealthyPlugin(plugin)
  if (filter === "attention") return isAttentionPlugin(plugin)
  return isUnconfigured(plugin)
}

function matchesSearchQuery(
  plugin: PluginView,
  query: string,
  locale: Locale,
  t: Translator,
  meta: ReturnType<typeof usePluginRuntime>["loadedPlugins"][string] | undefined,
): boolean {
  if (!query) return true
  const presentation = pluginPresentation(plugin, t, { locale, meta: meta?.meta })
  const fields = [
    plugin.id,
    plugin.name,
    presentation.name,
    plugin.description,
    presentation.description,
    plugin.frontend.category ?? "",
    presentation.category,
    ...plugin.capabilities,
  ]
  return fields.some((field) => field.toLowerCase().includes(query))
}

function hasValidPlatformStatus(
  data: PlatformStatusResponse | null | undefined,
  error: string | null,
): data is PlatformStatusResponse {
  return Boolean(!error && data && typeof data === "object" && data.plugins)
}

function RuntimeSummaryItem({
  label,
  value,
  toneClass,
}: {
  label: string
  value: number
  toneClass?: string
}) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-muted">{label}</span>
      <span className={cn("font-mono font-semibold tabular-nums text-ink", toneClass)}>{value}</span>
    </div>
  )
}

function PlatformRuntimeSummaryBar({
  status,
  plugins,
}: {
  status: PlatformStatusResponse
  plugins: PluginView[]
}) {
  const { t } = useLocale()
  const attention = countEffectiveAttention(status.plugins, plugins)

  return (
    <section
      aria-label={t("plugins.runtimeSummary")}
      data-testid="platform-runtime-summary"
      className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5 rounded-lg border border-line bg-panel px-4 py-2.5 text-xs shadow-panel"
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="font-medium text-muted">{t("overview.metricRuntime")}</span>
        <Status value={status.status} />
        <Badge className="font-mono tabular-nums">v{status.version}</Badge>
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
        <RuntimeSummaryItem label={t("plugins.summaryTotal")} value={status.plugins.total} />
        <RuntimeSummaryItem
          label={t("plugins.summaryRunning")}
          value={status.plugins.running}
          toneClass="text-success-ink"
        />
        <RuntimeSummaryItem label={t("plugins.summaryStopped")} value={status.plugins.stopped} />
        <RuntimeSummaryItem
          label={t("plugins.summaryAttention")}
          value={attention}
          toneClass={attention > 0 ? "text-warning-ink" : undefined}
        />
      </div>
    </section>
  )
}

function PluginFilterToolbar({
  query,
  filter,
  options,
  onQueryChange,
  onFilterChange,
}: {
  query: string
  filter: PluginStatusFilter
  options: FilterOption[]
  onQueryChange: (value: string) => void
  onFilterChange: (value: PluginStatusFilter) => void
}) {
  const { t } = useLocale()

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="relative min-w-0 flex-1 sm:max-w-sm">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
          aria-hidden="true"
        />
        <input
          type="text"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          aria-label={t("plugins.searchLabel")}
          placeholder={t("plugins.searchPlaceholder")}
          className="h-8 w-full rounded-md border border-line bg-panel pl-8 pr-8 text-xs text-ink placeholder:text-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
        />
        {query ? (
          <button
            type="button"
            onClick={() => onQueryChange("")}
            aria-label={t("ops.clearSearch")}
            className="absolute right-1.5 top-1/2 grid h-5 w-5 -translate-y-1/2 place-items-center rounded text-muted hover:bg-neutral-soft hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t("plugins.columnStatus")}>
        {options.map((option) => {
          const active = filter === option.id
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={active}
              onClick={() => onFilterChange(option.id)}
              className={cn(
                "inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
                active
                  ? "border-accent/30 bg-accent-soft text-accent"
                  : "border-line bg-panel text-muted hover:bg-neutral-soft hover:text-ink",
              )}
            >
              <span>{t(option.labelKey)}</span>
              <span className="font-mono text-[11px] tabular-nums opacity-75">{option.count}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

export function PluginsPage() {
  const { locale, t } = useLocale()
  const { data, error, loading, refresh } = usePlugins()
  const status = usePlatformStatus()
  const { loadedPlugins } = usePluginRuntime()
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState<PluginStatusFilter>("all")

  const plugins = useMemo(() => data?.plugins ?? [], [data])
  const normalizedQuery = query.trim().toLowerCase()

  const filterOptions = useMemo<FilterOption[]>(() => {
    const healthyCount = plugins.filter(isHealthyPlugin).length
    const attentionCount = plugins.filter(isAttentionPlugin).length
    const unconfiguredCount = plugins.filter(isUnconfigured).length
    return [
      { id: "all", labelKey: "plugins.filterAll", count: plugins.length },
      { id: "healthy", labelKey: "plugins.filterHealthy", count: healthyCount },
      { id: "attention", labelKey: "plugins.filterAttention", count: attentionCount },
      { id: "unconfigured", labelKey: "plugins.filterUnconfigured", count: unconfiguredCount },
    ]
  }, [plugins])

  const filteredPlugins = useMemo(
    () =>
      plugins.filter(
        (plugin) =>
          matchesStatusFilter(plugin, filter)
          && matchesSearchQuery(plugin, normalizedQuery, locale, t, loadedPlugins[plugin.id]),
      ),
    [filter, loadedPlugins, locale, normalizedQuery, plugins, t],
  )

  if (loading && !data) return <StatePanel kind="loading" title={t("plugins.loadingTitle")} />
  if (error) return <StatePanel kind="error" title={t("plugins.errorTitle")} description={error} onRetry={refresh} />
  if (!data || data.plugins.length === 0) {
    return <StatePanel kind="empty" title={t("plugins.emptyTitle")} />
  }

  const runtimeStatus = hasValidPlatformStatus(status.data, status.error) ? status.data : null
  const handleRefresh = () => {
    void refresh()
    void status.refresh()
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title={t("plugins.title")}
        meta={<Badge className="tabular-nums">{t("plugins.count", { count: data.plugins.length })}</Badge>}
        actions={
          <Button variant="secondary" size="small" disabled={loading} onClick={handleRefresh}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> {t("common.refresh")}
          </Button>
        }
      />

      {runtimeStatus ? <PlatformRuntimeSummaryBar status={runtimeStatus} plugins={data.plugins} /> : null}

      <PluginFilterToolbar
        query={query}
        filter={filter}
        options={filterOptions}
        onQueryChange={setQuery}
        onFilterChange={setFilter}
      />

      {filteredPlugins.length === 0 ? (
        <StatePanel
          kind="empty"
          title={t("plugins.filterEmpty")}
          action={
            <Button
              variant="secondary"
              size="small"
              onClick={() => {
                setQuery("")
                setFilter("all")
              }}
            >
              {t("plugins.filterReset")}
            </Button>
          }
        />
      ) : (
        <PluginList plugins={filteredPlugins} />
      )}
    </div>
  )
}
