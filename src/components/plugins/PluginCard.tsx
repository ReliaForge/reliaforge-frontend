import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Boxes,
  Cpu,
  Database,
  Eye,
  FileText,
  Gauge,
  GitBranch,
  Globe,
  HardDrive,
  Info,
  Layers,
  Network,
  Palette,
  Puzzle,
  ScrollText,
  Server,
  Shield,
  ShieldCheck,
  Terminal,
  Wrench,
  type LucideIcon,
} from "lucide-react"
import { createElement } from "react"
import { Link } from "react-router-dom"
import { Status } from "@/components/ops/Status"
import { PluginStateBadge } from "@/components/plugins/PluginStateBadge"
import { Badge } from "@/components/ui/badge"
import {
  canOpenPluginWorkspace,
  isUnconfigured,
  pluginPresentation,
  resolvePluginWorkspaceRoute,
} from "@/i18n/pluginPresentation"
import { useLocale } from "@/i18n/useLocale"
import { cn } from "@/lib/utils"
import { usePluginRuntime } from "@/runtime/PluginRuntimeProvider"
import type { PluginView } from "@/types/plugin"

export interface PluginCardProps {
  plugin: PluginView
}

const NAV_ICON_MAP: Record<string, LucideIcon> = {
  activity: Activity,
  "alert-triangle": AlertTriangle,
  boxes: Boxes,
  cpu: Cpu,
  database: Database,
  eye: Eye,
  "file-text": FileText,
  gauge: Gauge,
  "git-branch": GitBranch,
  globe: Globe,
  "hard-drive": HardDrive,
  info: Info,
  layers: Layers,
  network: Network,
  palette: Palette,
  puzzle: Puzzle,
  "scroll-text": ScrollText,
  server: Server,
  shield: Shield,
  "shield-check": ShieldCheck,
  terminal: Terminal,
  wrench: Wrench,
}

function resolvePluginIcon(plugin: PluginView): LucideIcon {
  const navIcon = plugin.frontend.nav[0]?.icon
  if (navIcon && NAV_ICON_MAP[navIcon]) {
    return NAV_ICON_MAP[navIcon]
  }
  return plugin.frontend.ui_mode === "schema" ? Terminal : Boxes
}

function PluginHealthStatus({ plugin }: { plugin: PluginView }) {
  const { t } = useLocale()
  if (plugin.state !== "running") return null
  if (isUnconfigured(plugin)) {
    return <Status value="unconfigured" label={t("health.unconfigured")} />
  }
  return <Status value={plugin.health.status} label={t(`health.${plugin.health.status}`)} />
}

function PluginCapabilities({ capabilities }: { capabilities: string[] }) {
  const { t } = useLocale()
  return (
    <div className={cn("min-w-0", capabilities.length === 0 && "hidden md:block")}>
      {capabilities.length > 0 ? (
        <>
          <span className="mb-1.5 block text-xs font-medium text-muted md:sr-only">
            {t("plugins.columnCapabilities")}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {capabilities.slice(0, 2).map((capability) => (
              <Badge key={capability}>{capability}</Badge>
            ))}
            {capabilities.length > 2 ? (
              <Badge>{t("common.more", { count: capabilities.length - 2 })}</Badge>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  )
}

function PluginCardActions({
  workspaceRoute,
  detailRoute,
  pluginName,
}: {
  workspaceRoute: string | null
  detailRoute: string
  pluginName: string
}) {
  const { t } = useLocale()
  return (
    <div className="flex flex-wrap items-center gap-1.5 md:justify-end">
      {workspaceRoute ? (
        <Link
          className="inline-flex h-8 items-center justify-center gap-1 whitespace-nowrap rounded-md border border-accent/25 bg-accent-soft px-2.5 text-xs font-medium text-accent transition-colors hover:bg-accent hover:text-accent-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
          to={workspaceRoute}
        >
          {t("detail.openWorkspace")} <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      ) : null}
      <Link
        className="inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-line bg-panel px-2.5 text-xs font-medium text-accent transition-colors hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 md:w-8 md:p-0"
        to={detailRoute}
      >
        <span className="md:sr-only">{t("common.inspect", { name: pluginName })}</span>
        <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </div>
  )
}

export function PluginCard({ plugin }: PluginCardProps) {
  const { locale, pathFor, t } = useLocale()
  const { loadedPlugins } = usePluginRuntime()
  const presentation = pluginPresentation(plugin, t, {
    locale,
    meta: loadedPlugins[plugin.id]?.meta,
  })
  const detailRoute = pathFor(`/plugins/${encodeURIComponent(plugin.id)}`)
  const loadedRoutesCount = loadedPlugins[plugin.id]?.routes?.length ?? 0
  const workspaceRoute = canOpenPluginWorkspace(plugin, loadedRoutesCount)
    ? resolvePluginWorkspaceRoute(plugin, pathFor)
    : null

  return (
    <article
      className="grid min-w-0 gap-3 border-b border-line px-4 py-3 last:border-b-0 md:grid-cols-[minmax(0,1.6fr)_10.5rem_minmax(0,1fr)_11rem] md:items-center md:px-4 md:py-2.5"
      data-testid="plugin-card"
      role="listitem"
    >
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-panel-inset text-muted">
          {createElement(resolvePluginIcon(plugin), { className: "h-4 w-4", "aria-hidden": true })}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="truncate text-sm font-semibold text-ink">{presentation.name}</h2>
            <span className="shrink-0 text-[11px] text-muted">{presentation.category}</span>
          </div>
          {presentation.description ? (
            <p className="mt-0.5 truncate text-xs text-muted" title={presentation.description}>
              {presentation.description}
            </p>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-muted md:sr-only">{t("plugins.columnStatus")}</span>
        <div className="flex flex-wrap items-center gap-1.5">
          <PluginStateBadge state={plugin.state} />
          <PluginHealthStatus plugin={plugin} />
        </div>
      </div>

      <PluginCapabilities capabilities={plugin.capabilities} />

      <PluginCardActions
        workspaceRoute={workspaceRoute}
        detailRoute={detailRoute}
        pluginName={presentation.name}
      />
    </article>
  )
}
