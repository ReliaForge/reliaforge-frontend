import type { PluginMeta, ReliaForgeFrontendPlugin } from "@reliaforge/plugin-sdk"
import {
  Activity,
  AlertTriangle,
  Boxes,
  CornerDownLeft,
  Cpu,
  Database,
  Eye,
  FileText,
  Gauge,
  GitBranch,
  Globe,
  HardDrive,
  Info,
  Languages,
  Layers,
  Monitor,
  Moon,
  Network,
  Palette,
  Puzzle,
  RefreshCw,
  ScrollText,
  Search,
  Server,
  Shield,
  ShieldCheck,
  Sun,
  Terminal,
  Wrench,
  X,
  type LucideIcon,
} from "lucide-react"
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react"
import { createPortal } from "react-dom"
import { useLocation, useNavigate, type Location } from "react-router-dom"
import {
  clearPaletteAssetCache,
  DEMO_PALETTE_ASSETS,
  EMPTY_PALETTE_ASSETS,
  fetchPaletteAssets,
  localizeCatalogCategory,
  type PaletteAssetSnapshot,
  type PaletteAttentionItem,
  type PaletteCatalogEntry,
  type PaletteK8sNodeDetail,
  type PaletteTopologyGuest,
  type PaletteTopologyHost,
} from "@/components/layout/commandPaletteAssets"
import { isDemo } from "@/config/buildMode"
import type { Locale } from "@/i18n/messages"
import { isUnconfigured, pluginPresentation } from "@/i18n/pluginPresentation"
import type { Translator } from "@/i18n/types"
import { useLocale } from "@/i18n/useLocale"
import { cn } from "@/lib/utils"
import { usePluginRuntime } from "@/runtime/PluginRuntimeProvider"
import { HOME_WORKSPACE_PLUGIN_ID, isHomeWorkspacePlugin } from "@/runtime/homeWorkspace"
import { buildPluginPath } from "@/runtime/pluginRouting"
import { useTheme } from "@/theme/ThemeProvider"
import type { ThemePreference } from "@/theme/theme"
import type { FrontendNavItem, FrontendNavSection, PluginState, PluginView } from "@/types/plugin"

export interface CommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

type CommandGroup = "assets" | "workspaces" | "pages" | "quick"
type ResolvedStatus = PluginState | "degraded" | "unconfigured"

interface CommandItem {
  id: string
  group: CommandGroup
  title: string
  subtitle: string
  icon: LucideIcon
  keywords: string[]
  to?: string
  action?: () => void
  status?: ResolvedStatus
  statusLabel?: string
  showWhenEmpty?: boolean
}

interface IndexedCommandItem {
  item: CommandItem
  index: number
}

interface CommandSection {
  group: CommandGroup
  label: string
  entries: IndexedCommandItem[]
}

interface WeightedField {
  text: string
  weight: number
}

interface PaletteCopy {
  dialogLabel: string
  searchAriaLabel: string
  searchPlaceholder: string
  clearSearch: string
  resultsAriaLabel: string
  emptyTitle: string
  emptyHint: string
  groupAssets: string
  groupWorkspaces: string
  groupPages: string
  groupQuickJump: string
  refreshTitle: string
  refreshSubtitle: string
  switchLocaleTitle: string
  switchLocaleSubtitle: string
  themeDarkTitle: string
  themeDarkSubtitle: string
  themeLightTitle: string
  themeLightSubtitle: string
  themeSystemTitle: string
  themeSystemSubtitle: string
  navHint: string
  openHint: string
  closeHint: string
  badgeAsset: string
  badgeWorkspace: string
  badgePage: string
  badgeQuick: string
}

const COPY_BY_LOCALE: Record<Locale, PaletteCopy> = {
  en: {
    dialogLabel: "Command palette",
    searchAriaLabel: "Search commands",
    searchPlaceholder: "Search workspaces, VMs, nodes, services, commands...",
    clearSearch: "Clear search",
    resultsAriaLabel: "Command results",
    emptyTitle: "No matching commands",
    emptyHint: "Try a workspace, VMID, node, service name, plugin ID, or command.",
    groupAssets: "Attention & Assets",
    groupWorkspaces: "Workspaces",
    groupPages: "Pages",
    groupQuickJump: "Quick Jump",
    refreshTitle: "Refresh plugins",
    refreshSubtitle: "Reload plugin catalog and runtime state",
    switchLocaleTitle: "Switch to 中文",
    switchLocaleSubtitle: "Switch console language to Chinese",
    themeDarkTitle: "Switch to Dark theme",
    themeDarkSubtitle: "Use dark console appearance",
    themeLightTitle: "Switch to Light theme",
    themeLightSubtitle: "Use light console appearance",
    themeSystemTitle: "Follow system theme",
    themeSystemSubtitle: "Match operating system color preference",
    navHint: "Navigate",
    openHint: "Open",
    closeHint: "Close",
    badgeAsset: "Asset",
    badgeWorkspace: "Workspace",
    badgePage: "Page",
    badgeQuick: "Quick Jump",
  },
  zh: {
    dialogLabel: "命令面板",
    searchAriaLabel: "搜索命令",
    searchPlaceholder: "搜索工作台、虚拟机、节点、服务或命令...",
    clearSearch: "清除搜索",
    resultsAriaLabel: "命令列表",
    emptyTitle: "没有匹配项",
    emptyHint: "请尝试工作台名称、VMID、节点、服务名、插件 ID 或操作命令。",
    groupAssets: "告警与资产",
    groupWorkspaces: "插件工作台",
    groupPages: "控制台页面",
    groupQuickJump: "快速跳转",
    refreshTitle: "刷新插件状态",
    refreshSubtitle: "重新获取后端插件目录与运行状态",
    switchLocaleTitle: "Switch to English",
    switchLocaleSubtitle: "将控制台语言切换为英文",
    themeDarkTitle: "切换深色主题",
    themeDarkSubtitle: "使用深色控制台外观",
    themeLightTitle: "切换浅色主题",
    themeLightSubtitle: "使用浅色控制台外观",
    themeSystemTitle: "跟随系统主题",
    themeSystemSubtitle: "随操作系统浅色或深色模式自动切换",
    navHint: "选择",
    openHint: "打开",
    closeHint: "关闭",
    badgeAsset: "资产",
    badgeWorkspace: "工作台",
    badgePage: "页面",
    badgeQuick: "快速跳转",
  },
}

const GROUP_ORDER: CommandGroup[] = ["assets", "workspaces", "pages", "quick"]
const DEFAULT_ATTENTION_LIMIT = 3

const SECTION_PRIORITY: Record<FrontendNavSection, number> = {
  workspace: 0,
  operations: 1,
  platform: 2,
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

const STATUS_DOT_TONE: Record<ResolvedStatus, string> = {
  running: "bg-success",
  degraded: "bg-warning",
  error: "bg-danger",
  unconfigured: "bg-muted/50",
  stopped: "bg-muted/60",
  discovered: "bg-muted/60",
  validated: "bg-muted/60",
  initialized: "bg-muted/60",
}

const STATUS_TEXT_TONE: Record<ResolvedStatus, string> = {
  running: "text-success-ink",
  degraded: "text-warning-ink",
  error: "text-danger-ink",
  unconfigured: "text-muted",
  stopped: "text-muted",
  discovered: "text-muted",
  validated: "text-muted",
  initialized: "text-muted",
}

function compactKeywords(values: Array<string | null | undefined>): string[] {
  return values.filter((value): value is string => Boolean(value))
}

function isPaletteShortcut(event: KeyboardEvent): boolean {
  if (event.defaultPrevented || event.altKey) return false
  if (!event.metaKey && !event.ctrlKey) return false
  return event.key.toLowerCase() === "k"
}

function isTopmostOverlay(panel: HTMLElement | null): boolean {
  if (!panel) return false
  const myLevel = Number(panel.dataset.rfOverlayLevel ?? "70")
  const overlays = Array.from(document.querySelectorAll<HTMLElement>("[data-rf-overlay='true']"))
  const highestLevel = overlays.reduce(
    (max, el) => Math.max(max, Number(el.dataset.rfOverlayLevel ?? "50")),
    0,
  )
  if (myLevel < highestLevel) return false
  const sameLevel = overlays.filter((el) => Number(el.dataset.rfOverlayLevel ?? "50") === myLevel)
  return sameLevel[sameLevel.length - 1] === panel
}

function resolvePluginStatus(
  plugin: PluginView,
  t: Translator,
): { status: ResolvedStatus; label: string } {
  if (plugin.state === "error" || plugin.health.status === "error") {
    return { status: "error", label: t("state.error") }
  }
  if (isUnconfigured(plugin)) {
    return { status: "unconfigured", label: t("health.unconfigured") }
  }
  if (plugin.health.status === "degraded") {
    return { status: "degraded", label: t("health.degraded") }
  }
  return { status: plugin.state, label: t(`state.${plugin.state}`) }
}

function buildLocaleSwitchPath(
  location: Pick<Location, "pathname" | "search" | "hash">,
  targetLocale: Locale,
): string {
  const params = new URLSearchParams(location.search)
  params.set("lang", targetLocale)
  return `${location.pathname}?${params.toString()}${location.hash}`
}

function resolveAttentionRoute(route: string, pathFor: (path: string) => string): string {
  if (route === "/p/observability") {
    return pathFor("/p/observability?tab=alerts")
  }
  return pathFor(route)
}

function attentionStatusLabel(severity: "warning" | "danger", locale: Locale): string {
  if (locale === "zh") {
    return severity === "danger" ? "严重" : "告警"
  }
  return severity === "danger" ? "critical" : "warning"
}

function buildAttentionAssetItems(
  items: PaletteAttentionItem[],
  locale: Locale,
  pathFor: (path: string) => string,
): CommandItem[] {
  return items.map((item, index) => ({
    id: `asset:attention:${item.id}`,
    group: "assets",
    title: item.target,
    subtitle: `${item.detail} · ${item.source}`,
    icon: AlertTriangle,
    to: resolveAttentionRoute(item.route, pathFor),
    status: item.severity === "danger" ? "error" : "degraded",
    statusLabel: attentionStatusLabel(item.severity, locale),
    showWhenEmpty: index < DEFAULT_ATTENTION_LIMIT,
    keywords: compactKeywords([
      item.id,
      item.target,
      item.kind,
      item.detail,
      item.source,
      item.route,
      "alert",
      "attention",
      "告警",
      "关注",
    ]),
  }))
}

function resolveGuestStatus(
  status: string,
  t: Translator,
): { status: ResolvedStatus; label: string } | null {
  if (status === "running") return { status: "running", label: t("state.running") }
  if (status === "stopped") return { status: "stopped", label: t("state.stopped") }
  return null
}

function buildGuestAssetItem(
  host: PaletteTopologyHost,
  guest: PaletteTopologyGuest,
  pathFor: (path: string) => string,
  t: Translator,
): CommandItem {
  const resolved = resolveGuestStatus(guest.status, t)
  return {
    id: `asset:pve:${host.host}:${guest.vmid}`,
    group: "assets",
    title: `${guest.vmid} · ${guest.name}`,
    subtitle: `${host.host} · ${guest.kind.toUpperCase()}`,
    icon: Server,
    to: pathFor(`/p/proxmox?vmid=${guest.vmid}`),
    status: resolved?.status,
    statusLabel: resolved?.label,
    showWhenEmpty: false,
    keywords: compactKeywords([
      String(guest.vmid),
      guest.name,
      guest.kind,
      host.host,
      guest.k8s_node,
      "proxmox",
      "pve",
      "vm",
      "lxc",
      "虚拟机",
      "容器",
    ]),
  }
}

function resolveK8sNodeStatus(
  detail: PaletteK8sNodeDetail | null | undefined,
  locale: Locale,
): { status: ResolvedStatus; label: string } | null {
  if (!detail) return null
  if (detail.ready) {
    return { status: "running", label: locale === "zh" ? "就绪" : "Ready" }
  }
  return { status: "error", label: locale === "zh" ? "未就绪" : "NotReady" }
}

function buildK8sNodeAssetItem(
  host: PaletteTopologyHost,
  guest: PaletteTopologyGuest,
  locale: Locale,
  pathFor: (path: string) => string,
): CommandItem | null {
  const detail = guest.k8s_node_detail
  const nodeName = detail?.name || guest.k8s_node
  if (!nodeName) return null
  const subtitle = detail
    ? `Kubernetes Node · ${detail.pods_running}/${detail.pods_total} Pods`
    : "Kubernetes Node"
  const resolved = resolveK8sNodeStatus(detail, locale)
  return {
    id: `asset:k8s-node:${nodeName}`,
    group: "assets",
    title: nodeName,
    subtitle,
    icon: Boxes,
    to: pathFor(`/p/kubernetes?tab=nodes&q=${encodeURIComponent(nodeName)}`),
    status: resolved?.status,
    statusLabel: resolved?.label,
    showWhenEmpty: false,
    keywords: compactKeywords([
      nodeName,
      guest.name,
      String(guest.vmid),
      host.host,
      "kubernetes",
      "k8s",
      "node",
      "节点",
    ]),
  }
}

function buildTopologyAssetItems(
  topology: PaletteTopologyHost[],
  locale: Locale,
  pathFor: (path: string) => string,
  t: Translator,
): CommandItem[] {
  const guests: CommandItem[] = []
  const nodes: CommandItem[] = []
  const seenNodes = new Set<string>()

  for (const host of topology) {
    for (const guest of host.guests) {
      guests.push(buildGuestAssetItem(host, guest, pathFor, t))
      const nodeItem = buildK8sNodeAssetItem(host, guest, locale, pathFor)
      if (nodeItem && !seenNodes.has(nodeItem.title)) {
        seenNodes.add(nodeItem.title)
        nodes.push(nodeItem)
      }
    }
  }

  return [...guests, ...nodes]
}

function resolveCatalogAssetRoute(
  entry: PaletteCatalogEntry,
  pathFor: (path: string) => string,
): string {
  if (entry.proxmox_vmid) {
    return pathFor(`/p/proxmox?vmid=${entry.proxmox_vmid}`)
  }
  if (entry.workload_ref) {
    const parts = entry.workload_ref
      .split("/")
      .map((part) => part.trim())
      .filter(Boolean)
    if (parts.length >= 3) {
      return pathFor(
        `/p/kubernetes?ns=${encodeURIComponent(parts[1])}&q=${encodeURIComponent(parts[2])}`,
      )
    }
    return pathFor(`/p/kubernetes?q=${encodeURIComponent(entry.name)}`)
  }
  return pathFor("/")
}

function resolveCatalogStatus(
  status: string | undefined,
  t: Translator,
): { status: ResolvedStatus; label: string } | null {
  if (status === "healthy") return { status: "running", label: t("health.healthy") }
  if (status === "degraded") return { status: "degraded", label: t("health.degraded") }
  if (status === "stopped") return { status: "stopped", label: t("state.stopped") }
  return null
}

function buildCatalogSubtitle(entry: PaletteCatalogEntry, locale: Locale): string {
  const category = localizeCatalogCategory(entry.category, locale)
  const vmidTarget = entry.proxmox_vmid ? `VM ${entry.proxmox_vmid}` : entry.summary
  const detail = entry.workload_ref ?? vmidTarget
  return detail ? `${category} · ${detail}` : category
}

function buildCatalogAssetItems(
  catalog: PaletteCatalogEntry[],
  locale: Locale,
  pathFor: (path: string) => string,
  t: Translator,
): CommandItem[] {
  return catalog.map((entry) => {
    const resolved = resolveCatalogStatus(entry.status, t)
    const vmidKeyword = entry.proxmox_vmid ? String(entry.proxmox_vmid) : null
    const zhCategory = localizeCatalogCategory(entry.category, "zh")
    return {
      id: `asset:catalog:${entry.id}`,
      group: "assets",
      title: entry.name,
      subtitle: buildCatalogSubtitle(entry, locale),
      icon: Globe,
      to: resolveCatalogAssetRoute(entry, pathFor),
      status: resolved?.status,
      statusLabel: resolved?.label,
      showWhenEmpty: false,
      keywords: compactKeywords([
        entry.id,
        entry.name,
        entry.category,
        zhCategory !== entry.category ? zhCategory : null,
        entry.summary,
        entry.workload_ref,
        vmidKeyword,
        ...entry.links.flatMap((link) => [link.label, link.href]),
        "service",
        "catalog",
        "服务",
      ]),
    }
  })
}

function buildAssetItems(
  snapshot: PaletteAssetSnapshot,
  locale: Locale,
  pathFor: (path: string) => string,
  t: Translator,
): CommandItem[] {
  return [
    ...buildAttentionAssetItems(snapshot.attention_items, locale, pathFor),
    ...buildTopologyAssetItems(snapshot.topology, locale, pathFor, t),
    ...buildCatalogAssetItems(snapshot.catalog, locale, pathFor, t),
  ]
}

function buildPageItems(
  hasHomePlugin: boolean,
  pathFor: (path: string) => string,
  t: Translator,
): CommandItem[] {
  const overviewItem: CommandItem = hasHomePlugin
    ? {
        id: "page:platform",
        group: "pages",
        title: t("app.platformOverview"),
        subtitle: "/platform",
        icon: Gauge,
        to: pathFor("/platform"),
        keywords: ["Platform", "Overview", "平台", "平台概览", "总览", "/platform", "home", "console"],
      }
    : {
        id: "page:overview",
        group: "pages",
        title: t("app.overview"),
        subtitle: "/",
        icon: Gauge,
        to: pathFor("/"),
        keywords: ["Overview", "Platform", "总览", "平台", "首页", "/", "home", "console"],
      }

  return [
    overviewItem,
    {
      id: "page:plugins",
      group: "pages",
      title: t("app.plugins"),
      subtitle: "/plugins",
      icon: Boxes,
      to: pathFor("/plugins"),
      keywords: ["Plugins", "Catalog", "插件", "插件列表", "目录", "/plugins"],
    },
    {
      id: "page:about",
      group: "pages",
      title: t("app.about"),
      subtitle: "/about",
      icon: Info,
      to: pathFor("/about"),
      keywords: ["About", "ReliaForge", "Docs", "关于", "文档", "/about"],
    },
  ]
}

function resolveWorkspaceRoute(
  pluginId: string,
  rawPath: string,
  hasHomePlugin: boolean,
  pathFor: (path: string) => string,
): { to: string; normalizedSubPath: string } {
  const normalizedSubPath = rawPath.replace(/^\/+|\/+$/g, "")
  const isHomeRoot =
    hasHomePlugin && pluginId === HOME_WORKSPACE_PLUGIN_ID && normalizedSubPath === ""
  return {
    to: isHomeRoot ? pathFor("/") : buildPluginPath(pluginId, rawPath, pathFor),
    normalizedSubPath,
  }
}

function toWorkspaceNavItem(
  plugin: PluginView,
  item: FrontendNavItem,
  index: number,
  options: {
    hasHomePlugin: boolean
    locale: Locale
    meta?: PluginMeta
    pathFor: (path: string) => string
    t: Translator
  },
): { sectionPriority: number; order: number; sortKey: string; command: CommandItem } {
  const { hasHomePlugin, locale, meta, pathFor, t } = options
  const { to, normalizedSubPath } = resolveWorkspaceRoute(
    plugin.id,
    item.path,
    hasHomePlugin,
    pathFor,
  )
  const title = locale === "zh" ? (item.label_zh ?? item.label) : item.label
  const icon = (item.icon && NAV_ICON_MAP[item.icon]) || Puzzle
  const resolvedStatus = resolvePluginStatus(plugin, t)
  const subtitle = normalizedSubPath ? `${plugin.id} · /${normalizedSubPath}` : plugin.id
  const keywords = compactKeywords([
    plugin.id,
    plugin.name,
    meta?.name,
    meta?.nameZh,
    item.label,
    item.label_zh,
    plugin.description,
    plugin.frontend.category,
    ...plugin.capabilities,
    item.path,
    item.section,
    to,
    "workspace",
    "工作台",
  ])

  return {
    sectionPriority: SECTION_PRIORITY[item.section] ?? 99,
    order: item.order,
    sortKey: `${plugin.id}:${item.path}:${item.label}:${index}`,
    command: {
      id: `ws:${plugin.id}:${item.path}:${index}`,
      group: "workspaces",
      title,
      subtitle,
      icon,
      keywords,
      to,
      status: resolvedStatus.status,
      statusLabel: resolvedStatus.label,
    },
  }
}

function toFallbackWorkspaceItem(
  plugin: PluginView,
  locale: Locale,
  meta: PluginMeta | undefined,
  pathFor: (path: string) => string,
  t: Translator,
): CommandItem {
  const presentation = pluginPresentation(plugin, t, { locale, meta })
  const to = buildPluginPath(plugin.id, "", pathFor)
  const resolvedStatus = resolvePluginStatus(plugin, t)
  const keywords = compactKeywords([
    plugin.id,
    plugin.name,
    presentation.name,
    meta?.name,
    meta?.nameZh,
    plugin.description,
    presentation.description,
    plugin.frontend.category,
    presentation.category,
    ...plugin.capabilities,
    to,
    "workspace",
    "工作台",
  ])

  return {
    id: `ws-fallback:${plugin.id}`,
    group: "workspaces",
    title: presentation.name,
    subtitle: plugin.id,
    icon: Puzzle,
    keywords,
    to,
    status: resolvedStatus.status,
    statusLabel: resolvedStatus.label,
  }
}

function buildWorkspaceItems(
  plugins: PluginView[],
  loadedPlugins: Record<string, ReliaForgeFrontendPlugin>,
  hasHomePlugin: boolean,
  locale: Locale,
  pathFor: (path: string) => string,
  t: Translator,
): CommandItem[] {
  const navEntries = plugins
    .flatMap((plugin) =>
      plugin.frontend.nav.map((item, index) =>
        toWorkspaceNavItem(plugin, item, index, {
          hasHomePlugin,
          locale,
          meta: loadedPlugins[plugin.id]?.meta,
          pathFor,
          t,
        }),
      ),
    )
    .sort(
      (left, right) =>
        left.sectionPriority - right.sectionPriority
        || left.order - right.order
        || left.sortKey.localeCompare(right.sortKey),
    )
    .map((entry) => entry.command)

  const fallbackEntries = plugins
    .filter(
      (plugin) =>
        plugin.frontend.nav.length === 0
        && plugin.state === "running"
        && plugin.frontend.ui_mode !== "none",
    )
    .map((plugin) =>
      toFallbackWorkspaceItem(plugin, locale, loadedPlugins[plugin.id]?.meta, pathFor, t),
    )

  return [...navEntries, ...fallbackEntries]
}

function buildInspectItems(
  plugins: PluginView[],
  loadedPlugins: Record<string, ReliaForgeFrontendPlugin>,
  locale: Locale,
  pathFor: (path: string) => string,
  t: Translator,
): CommandItem[] {
  return plugins.map((plugin) => {
    const meta = loadedPlugins[plugin.id]?.meta
    const presentation = pluginPresentation(plugin, t, { locale, meta })
    const to = pathFor(`/plugins/${encodeURIComponent(plugin.id)}`)
    const subtitle = plugin.frontend.category
      ? `${plugin.id} · ${presentation.category}`
      : plugin.id
    const keywords = compactKeywords([
      plugin.id,
      plugin.name,
      presentation.name,
      meta?.name,
      meta?.nameZh,
      plugin.description,
      presentation.description,
      plugin.frontend.category,
      presentation.category,
      ...plugin.capabilities,
      `Inspect ${plugin.name}`,
      `Inspect ${presentation.name}`,
      `查看 ${plugin.name}`,
      `查看 ${presentation.name}`,
      "inspect",
      "查看",
      to,
    ])

    return {
      id: `inspect:${plugin.id}`,
      group: "quick",
      title: t("common.inspect", { name: presentation.name }),
      subtitle,
      icon: Eye,
      keywords,
      to,
    }
  })
}

function buildThemeActions(
  setPreference: (next: ThemePreference) => void,
  copy: PaletteCopy,
): CommandItem[] {
  return [
    {
      id: "action:theme-dark",
      group: "quick",
      title: copy.themeDarkTitle,
      subtitle: copy.themeDarkSubtitle,
      icon: Moon,
      keywords: [
        "Switch to Dark theme",
        "切换深色主题",
        "dark",
        "theme",
        "night",
        "深色",
        "暗色",
        "主题",
      ],
      action: () => setPreference("dark"),
    },
    {
      id: "action:theme-light",
      group: "quick",
      title: copy.themeLightTitle,
      subtitle: copy.themeLightSubtitle,
      icon: Sun,
      keywords: [
        "Switch to Light theme",
        "切换浅色主题",
        "light",
        "theme",
        "day",
        "浅色",
        "亮色",
        "主题",
      ],
      action: () => setPreference("light"),
    },
    {
      id: "action:theme-system",
      group: "quick",
      title: copy.themeSystemTitle,
      subtitle: copy.themeSystemSubtitle,
      icon: Monitor,
      keywords: [
        "Follow system theme",
        "跟随系统主题",
        "system",
        "auto",
        "theme",
        "跟随系统",
        "自动主题",
        "主题",
      ],
      action: () => setPreference("system"),
    },
  ]
}

function buildQuickActions(options: {
  locale: Locale
  location: Pick<Location, "pathname" | "search" | "hash">
  onRefresh: () => void
  setPreference: (next: ThemePreference) => void
  copy: PaletteCopy
}): CommandItem[] {
  const { locale, location, onRefresh, setPreference, copy } = options
  const targetLocale: Locale = locale === "zh" ? "en" : "zh"
  return [
    {
      id: "action:refresh",
      group: "quick",
      title: copy.refreshTitle,
      subtitle: copy.refreshSubtitle,
      icon: RefreshCw,
      keywords: [
        "Refresh plugins",
        "刷新插件状态",
        "refresh",
        "reload",
        "plugins",
        "刷新",
        "重载",
        "插件",
      ],
      action: onRefresh,
    },
    {
      id: "action:switch-locale",
      group: "quick",
      title: copy.switchLocaleTitle,
      subtitle: copy.switchLocaleSubtitle,
      icon: Languages,
      keywords: [
        "Switch to 中文",
        "Switch to English",
        "language",
        "locale",
        "chinese",
        "english",
        "zh",
        "en",
        "切换语言",
        "中文",
        "英文",
      ],
      to: buildLocaleSwitchPath(location, targetLocale),
    },
    ...buildThemeActions(setPreference, copy),
  ]
}

function isWordBoundary(text: string, index: number): boolean {
  return index === 0 || /[\s\-_./:]/.test(text[index - 1])
}

function findWordBoundaryMatch(text: string, query: string): number {
  let pos = text.indexOf(query)
  while (pos >= 0) {
    if (isWordBoundary(text, pos)) return pos
    pos = text.indexOf(query, pos + 1)
  }
  return -1
}

function scoreFieldMatch(text: string, query: string, weight: number): number {
  if (!text) return -1
  if (text === query) return weight + 400
  if (text.startsWith(query)) return weight + 300 - Math.min(40, text.length * 0.1)
  const boundaryPos = findWordBoundaryMatch(text, query)
  if (boundaryPos >= 0) return weight + 200 - Math.min(40, boundaryPos * 0.5)
  const index = text.indexOf(query)
  if (index >= 0) return weight + 100 - Math.min(40, index * 0.5)
  return -1
}

function buildSearchFields(item: CommandItem): WeightedField[] {
  return [
    { text: item.title.toLowerCase(), weight: 3000 },
    { text: item.subtitle.toLowerCase(), weight: 2000 },
    ...item.keywords.map((keyword) => ({ text: keyword.toLowerCase(), weight: 1000 })),
  ]
}

function bestDirectScore(fields: WeightedField[], query: string): number {
  let best = -1
  for (const field of fields) {
    const score = scoreFieldMatch(field.text, query, field.weight)
    if (score > best) best = score
  }
  return best
}

function multiTokenScore(fields: WeightedField[], tokens: string[]): number {
  let total = 0
  for (const token of tokens) {
    const score = bestDirectScore(fields, token)
    if (score < 0) return -1
    total += score
  }
  return Math.round((total / tokens.length) * 0.25)
}

function scorePaletteItem(item: CommandItem, normalizedQuery: string): number {
  const fields = buildSearchFields(item)
  const direct = bestDirectScore(fields, normalizedQuery)
  if (direct >= 0) return direct

  const tokens = normalizedQuery.split(/\s+/).filter(Boolean)
  if (tokens.length > 1) {
    return multiTokenScore(fields, tokens)
  }

  return -1
}

function filterAndRankItems(items: CommandItem[], query: string): CommandItem[] {
  const normalized = query.trim().toLowerCase().replace(/\s+/g, " ")
  if (!normalized) {
    return items.filter((item) => item.showWhenEmpty !== false)
  }
  return items
    .map((item, originalIndex) => ({
      item,
      originalIndex,
      score: scorePaletteItem(item, normalized),
    }))
    .filter((entry) => entry.score >= 0)
    .sort((left, right) => right.score - left.score || left.originalIndex - right.originalIndex)
    .map((entry) => entry.item)
}

function groupLabel(group: CommandGroup, copy: PaletteCopy): string {
  if (group === "assets") return copy.groupAssets
  if (group === "workspaces") return copy.groupWorkspaces
  if (group === "pages") return copy.groupPages
  return copy.groupQuickJump
}

function groupBadgeLabel(group: CommandGroup, copy: PaletteCopy): string {
  if (group === "assets") return copy.badgeAsset
  if (group === "workspaces") return copy.badgeWorkspace
  if (group === "pages") return copy.badgePage
  return copy.badgeQuick
}

function buildGroupedSections(items: CommandItem[], copy: PaletteCopy): CommandSection[] {
  let cursor = 0
  return GROUP_ORDER.flatMap((group) => {
    const matches = items.filter((item) => item.group === group)
    if (matches.length === 0) return []
    const entries = matches.map((item) => {
      const entry = { item, index: cursor }
      cursor += 1
      return entry
    })
    return [{ group, label: groupLabel(group, copy), entries }]
  })
}

function moveActiveIndex(key: string, current: number, total: number): number | null {
  if (total <= 0) return null
  if (key === "ArrowDown") return (current + 1) % total
  if (key === "ArrowUp") return (current - 1 + total) % total
  if (key === "Home") return 0
  if (key === "End") return total - 1
  return null
}

function usePaletteAssets(hasInfraOverview: boolean): PaletteAssetSnapshot {
  const [snapshot, setSnapshot] = useState<PaletteAssetSnapshot>(() =>
    isDemo ? DEMO_PALETTE_ASSETS : EMPTY_PALETTE_ASSETS,
  )

  useEffect(() => {
    const controller = new AbortController()
    void fetchPaletteAssets({
      isDemo,
      hasInfraOverview,
      signal: controller.signal,
    }).then((next) => {
      if (!controller.signal.aborted) {
        setSnapshot((prev) => (prev === next ? prev : next))
      }
    })
    return () => controller.abort()
  }, [hasInfraOverview])

  return snapshot
}

function PaletteRowStatus({
  status,
  statusLabel,
}: {
  status?: ResolvedStatus
  statusLabel?: string
}) {
  if (!status || !statusLabel) return null
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1.5 text-[11px] font-medium", STATUS_TEXT_TONE[status])}>
      <span
        className={cn("h-1.5 w-1.5 rounded-full", STATUS_DOT_TONE[status])}
        data-status={status}
        aria-hidden="true"
      />
      <span>{statusLabel}</span>
    </span>
  )
}

function PaletteListRow({
  item,
  id,
  active,
  groupTag,
  onSelect,
  onHover,
}: {
  item: CommandItem
  id: string
  active: boolean
  groupTag: string | null
  onSelect: (item: CommandItem) => void
  onHover: () => void
}) {
  const Icon = item.icon
  return (
    <button
      id={id}
      type="button"
      role="option"
      tabIndex={-1}
      aria-selected={active}
      onMouseDown={(event) => event.preventDefault()}
      onMouseEnter={onHover}
      onClick={() => onSelect(item)}
      className={cn(
        "flex w-full min-w-0 items-center justify-between gap-3 rounded-lg px-3 py-2 text-left transition-colors",
        active ? "bg-accent-soft text-accent" : "text-ink hover:bg-neutral-soft",
      )}
    >
      <span className="flex min-w-0 flex-1 items-center gap-2.5">
        <span
          className={cn(
            "grid h-7 w-7 shrink-0 place-items-center rounded-md border",
            active ? "border-accent/25 bg-panel text-accent" : "border-line bg-panel-inset text-muted",
          )}
        >
          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium leading-5">{item.title}</span>
          <span className={cn("block truncate font-mono text-[11px] leading-4", active ? "text-accent/80" : "text-muted")}>
            {item.subtitle}
          </span>
        </span>
      </span>

      <span className="flex shrink-0 items-center gap-2">
        <PaletteRowStatus status={item.status} statusLabel={item.statusLabel} />
        {groupTag ? (
          <span className="hidden rounded border border-line bg-panel-inset px-1.5 py-0.5 text-[10px] font-medium text-muted sm:inline">
            {groupTag}
          </span>
        ) : null}
        {active ? <CornerDownLeft className="h-3.5 w-3.5 shrink-0 opacity-75" aria-hidden="true" /> : null}
      </span>
    </button>
  )
}

function PaletteResults({
  sections,
  flatItems,
  activeIndex,
  listboxId,
  isSearching,
  copy,
  onSelect,
  onHover,
}: {
  sections: CommandSection[]
  flatItems: CommandItem[]
  activeIndex: number
  listboxId: string
  isSearching: boolean
  copy: PaletteCopy
  onSelect: (item: CommandItem) => void
  onHover: (index: number) => void
}) {
  return (
    <div
      id={listboxId}
      role="listbox"
      aria-label={copy.resultsAriaLabel}
      className="max-h-[min(70vh,28rem)] overflow-y-auto overscroll-contain p-1.5"
    >
      {flatItems.length === 0 ? (
        <div
          className="px-4 py-8 text-center"
          data-testid="command-palette-empty"
          role="status"
          aria-live="polite"
        >
          <p className="text-sm font-medium text-ink">{copy.emptyTitle}</p>
          <p className="mt-1 text-xs text-muted">{copy.emptyHint}</p>
        </div>
      ) : null}

      {isSearching
        ? flatItems.map((item, index) => (
            <PaletteListRow
              key={item.id}
              id={`${listboxId}-option-${index}`}
              item={item}
              active={index === activeIndex}
              groupTag={groupBadgeLabel(item.group, copy)}
              onSelect={onSelect}
              onHover={() => onHover(index)}
            />
          ))
        : sections.map((section) => (
            <div
              key={section.group}
              role="group"
              aria-labelledby={`${listboxId}-group-${section.group}`}
              className="mb-1.5 last:mb-0"
            >
              <p
                id={`${listboxId}-group-${section.group}`}
                className="px-3 pb-1 pt-1.5 text-[11px] font-semibold tracking-wide text-muted"
              >
                {section.label}
              </p>
              <div className="space-y-0.5">
                {section.entries.map(({ item, index }) => (
                  <PaletteListRow
                    key={item.id}
                    id={`${listboxId}-option-${index}`}
                    item={item}
                    active={index === activeIndex}
                    groupTag={null}
                    onSelect={onSelect}
                    onHover={() => onHover(index)}
                  />
                ))}
              </div>
            </div>
          ))}
    </div>
  )
}

function PaletteFooter({ copy }: { copy: PaletteCopy }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-panel-inset px-3 py-2 text-[11px] text-muted">
      <div className="flex flex-wrap items-center gap-3">
        <span className="inline-flex items-center gap-1">
          <kbd className="rounded border border-line bg-panel px-1.5 py-0.5 font-mono text-[10px] text-ink">
            ↑↓
          </kbd>
          <span>{copy.navHint}</span>
        </span>
        <span className="inline-flex items-center gap-1">
          <kbd className="rounded border border-line bg-panel px-1.5 py-0.5 font-mono text-[10px] text-ink">
            ↵
          </kbd>
          <span>{copy.openHint}</span>
        </span>
        <span className="inline-flex items-center gap-1">
          <kbd className="rounded border border-line bg-panel px-1.5 py-0.5 font-mono text-[10px] text-ink">
            Esc
          </kbd>
          <span>{copy.closeHint}</span>
        </span>
      </div>
    </div>
  )
}

function CommandPaletteDialog({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  const { locale, pathFor, t } = useLocale()
  const { setPreference } = useTheme()
  const { plugins, loadedPlugins, refresh } = usePluginRuntime()
  const location = useLocation()
  const navigate = useNavigate()
  const copy = COPY_BY_LOCALE[locale]

  const hasInfraOverview = useMemo(
    () => plugins.some((plugin) => plugin.id === "infra_overview" && plugin.state === "running"),
    [plugins],
  )
  const assetSnapshot = usePaletteAssets(hasInfraOverview)

  const [query, setQuery] = useState("")
  const [activeIndex, setActiveIndex] = useState(0)
  const dialogRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listboxId = useId()

  const items = useMemo(() => {
    const hasHomePlugin = plugins.some(isHomeWorkspacePlugin)
    return [
      ...buildAssetItems(assetSnapshot, locale, pathFor, t),
      ...buildWorkspaceItems(plugins, loadedPlugins, hasHomePlugin, locale, pathFor, t),
      ...buildPageItems(hasHomePlugin, pathFor, t),
      ...buildInspectItems(plugins, loadedPlugins, locale, pathFor, t),
      ...buildQuickActions({
        locale,
        location,
        onRefresh: () => {
          clearPaletteAssetCache()
          void refresh()
        },
        setPreference,
        copy,
      }),
    ]
  }, [assetSnapshot, copy, loadedPlugins, locale, location, pathFor, plugins, refresh, setPreference, t])

  const isSearching = query.trim().length > 0
  const rankedItems = useMemo(() => filterAndRankItems(items, query), [items, query])
  const sections = useMemo(
    () => (isSearching ? [] : buildGroupedSections(rankedItems, copy)),
    [copy, isSearching, rankedItems],
  )
  const orderedItems = useMemo(
    () => (isSearching ? rankedItems : sections.flatMap((section) => section.entries.map((entry) => entry.item))),
    [isSearching, rankedItems, sections],
  )

  const safeActiveIndex =
    orderedItems.length === 0 ? -1 : Math.min(activeIndex, orderedItems.length - 1)
  const activeOptionId =
    safeActiveIndex >= 0 ? `${listboxId}-option-${safeActiveIndex}` : undefined

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    inputRef.current?.focus()
    return () => {
      document.body.style.overflow = previousOverflow
      if (opener?.isConnected) opener.focus()
    }
  }, [])

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      if (!isTopmostOverlay(dialogRef.current)) return
      event.preventDefault()
      event.stopPropagation()
      onOpenChange(false)
    }
    window.addEventListener("keydown", handleEscape, { capture: true })
    return () => window.removeEventListener("keydown", handleEscape, { capture: true })
  }, [onOpenChange])

  useEffect(() => {
    if (!activeOptionId) return
    document.getElementById(activeOptionId)?.scrollIntoView?.({ block: "nearest" })
  }, [activeOptionId])

  const executeItem = (item: CommandItem) => {
    if (item.action) {
      item.action()
    } else if (item.to) {
      navigate(item.to)
    }
    onOpenChange(false)
  }

  const handleInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    const nextIndex = moveActiveIndex(event.key, Math.max(0, safeActiveIndex), orderedItems.length)
    if (nextIndex !== null) {
      event.preventDefault()
      setActiveIndex(nextIndex)
      return
    }
    if (event.key === "Enter" && safeActiveIndex >= 0) {
      event.preventDefault()
      executeItem(orderedItems[safeActiveIndex])
    }
  }

  return (
    <div
      data-testid="command-palette-backdrop"
      role="presentation"
      onClick={() => onOpenChange(false)}
      className="fixed inset-0 z-[70] flex items-start justify-center bg-inverse/55 px-3 pt-[10vh] sm:px-4 sm:pt-[14vh]"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={copy.dialogLabel}
        data-rf-overlay="true"
        data-rf-overlay-level="70"
        data-testid="command-palette"
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-xl overflow-hidden rounded-xl border border-line bg-panel text-ink shadow-lift"
      >
        <div className="flex items-center gap-2.5 border-b border-line px-3.5 py-2.5">
          <Search className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-label={copy.searchAriaLabel}
            aria-expanded="true"
            aria-autocomplete="list"
            aria-controls={listboxId}
            aria-activedescendant={activeOptionId}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setActiveIndex(0)
            }}
            onKeyDown={handleInputKeyDown}
            placeholder={copy.searchPlaceholder}
            spellCheck={false}
            autoComplete="off"
            className="min-w-0 flex-1 bg-transparent text-sm text-ink placeholder:text-muted focus:outline-none"
          />
          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery("")
                setActiveIndex(0)
                inputRef.current?.focus()
              }}
              aria-label={copy.clearSearch}
              className="grid h-6 w-6 shrink-0 place-items-center rounded text-muted transition-colors hover:bg-neutral-soft hover:text-ink"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <PaletteResults
          sections={sections}
          flatItems={orderedItems}
          activeIndex={safeActiveIndex}
          listboxId={listboxId}
          isSearching={isSearching}
          copy={copy}
          onSelect={executeItem}
          onHover={setActiveIndex}
        />

        <PaletteFooter copy={copy} />
      </div>
    </div>
  )
}

export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  useEffect(() => {
    const handleWindowKeyDown = (event: KeyboardEvent) => {
      if (!isPaletteShortcut(event)) return
      event.preventDefault()
      onOpenChange(!open)
    }
    window.addEventListener("keydown", handleWindowKeyDown)
    return () => window.removeEventListener("keydown", handleWindowKeyDown)
  }, [onOpenChange, open])

  if (!open || typeof document === "undefined") return null
  return createPortal(<CommandPaletteDialog onOpenChange={onOpenChange} />, document.body)
}
