import {
  Activity,
  AlertTriangle,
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
  Languages,
  Layers,
  Menu,
  Moon,
  Network,
  Palette,
  Puzzle,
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
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react"
import { NavLink, useLocation, useNavigate, type Location } from "react-router-dom"
import { CommandPalette } from "@/components/layout/CommandPalette"
import { DemoNotice } from "@/components/layout/DemoNotice"
import { Badge, type BadgeProps } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { isDemo } from "@/config/buildMode"
import { useOperatorIdentity } from "@/hooks/useOperatorIdentity"
import type { Locale, MessageKey } from "@/i18n/messages"
import type { Translator } from "@/i18n/types"
import { useLocale } from "@/i18n/useLocale"
import { cn } from "@/lib/utils"
import { usePluginRuntime } from "@/runtime/PluginRuntimeProvider"
import { HOME_WORKSPACE_PLUGIN_ID, isHomeWorkspacePlugin } from "@/runtime/homeWorkspace"
import { buildPluginPath } from "@/runtime/pluginRouting"
import { useTheme } from "@/theme/ThemeProvider"
import type { ResolvedTheme } from "@/theme/theme"
import type {
  FrontendNavItem,
  FrontendNavSection,
  OperatorIdentityResponse,
  OperatorRole,
  PluginView,
} from "@/types/plugin"

export interface AppShellProps {
  children: ReactNode
  className?: string
}

const navIconMap: Record<string, LucideIcon> = {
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

interface SidebarPluginNavEntry {
  key: string
  to: string
  label: string
  icon: LucideIcon
  order: number
  plugin: PluginView
  end: boolean
}

interface PlatformNavItem {
  to: string
  label: MessageKey
  icon: LucideIcon
}

const roleToneMap: Record<OperatorRole, NonNullable<BadgeProps["tone"]>> = {
  admin: "success",
  operator: "info",
  viewer: "neutral",
}

const roleLabelKeyMap: Record<OperatorRole, MessageKey> = {
  admin: "rbac.role.admin",
  operator: "rbac.role.operator",
  viewer: "rbac.role.viewer",
}

interface ShellCopy {
  themeLight: string
  themeDark: string
  switchToLight: string
  switchToDark: string
  switchLocaleLabel: string
  switchLocaleAria: string
  unconfiguredTag: string
}

const SHELL_COPY: Record<Locale, ShellCopy> = {
  en: {
    themeLight: "Light",
    themeDark: "Dark",
    switchToLight: "Switch to light theme",
    switchToDark: "Switch to dark theme",
    switchLocaleLabel: "中文",
    switchLocaleAria: "Switch to 中文",
    unconfiguredTag: "Off",
  },
  zh: {
    themeLight: "浅色",
    themeDark: "深色",
    switchToLight: "切换到浅色主题",
    switchToDark: "切换到深色主题",
    switchLocaleLabel: "EN",
    switchLocaleAria: "Switch to English",
    unconfiguredTag: "未配置",
  },
}

type PluginNavIndicator =
  | { kind: "dot"; tone: string; status: string; label: string }
  | { kind: "tag"; status: "unconfigured"; label: string }

const focusableSelector = "a[href], button:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex='-1'])"
const brandMarkPath = `${import.meta.env.BASE_URL}reliaforge-mark.png`

function getCommandShortcutLabel(): string {
  if (typeof navigator === "undefined") return "Ctrl+K"
  const platform = navigator.platform || navigator.userAgent || ""
  return /mac|iphone|ipad|ipod/i.test(platform) ? "⌘K" : "Ctrl+K"
}

function buildLocaleSwitchPath(
  location: Pick<Location, "pathname" | "search" | "hash">,
  targetLocale: Locale,
): string {
  const params = new URLSearchParams(location.search)
  params.set("lang", targetLocale)
  return `${location.pathname}?${params.toString()}${location.hash}`
}

function useLocaleSwitch() {
  const { locale } = useLocale()
  const navigate = useNavigate()
  const location = useLocation()
  const nextLocale: Locale = locale === "zh" ? "en" : "zh"
  const toggleLocale = useCallback(() => {
    navigate(buildLocaleSwitchPath(location, nextLocale))
  }, [location, navigate, nextLocale])
  return { locale, copy: SHELL_COPY[locale], toggleLocale }
}

function getThemeLabels(resolved: ResolvedTheme, copy: ShellCopy) {
  return resolved === "dark"
    ? { label: copy.themeLight, ariaLabel: copy.switchToLight }
    : { label: copy.themeDark, ariaLabel: copy.switchToDark }
}

function ThemeIcon({ resolved }: { resolved: ResolvedTheme }) {
  if (resolved === "dark") {
    return <Sun className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
  }
  return <Moon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
}

function cycleDrawerFocus(event: KeyboardEvent<HTMLElement>, drawer: HTMLElement | null) {
  if (event.key !== "Tab") return
  const focusable = Array.from(drawer?.querySelectorAll<HTMLElement>(focusableSelector) ?? [])
  const first = focusable[0]
  const last = focusable.at(-1)
  if (!first || !last) return
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

function toSidebarNavEntry(
  plugin: PluginView,
  item: FrontendNavItem,
  locale: "en" | "zh",
  pathFor: (path: string) => string,
  hasHomePlugin: boolean,
): SidebarPluginNavEntry {
  const isHomeRoot = hasHomePlugin && plugin.id === HOME_WORKSPACE_PLUGIN_ID && item.path === ""
  const label = locale === "zh" ? (item.label_zh ?? item.label) : item.label
  const icon = (item.icon && navIconMap[item.icon]) || Puzzle
  return {
    key: `${plugin.id}:${item.path}:${item.label}`,
    to: isHomeRoot ? pathFor("/") : buildPluginPath(plugin.id, item.path, pathFor),
    label,
    icon,
    order: item.order,
    plugin,
    end: item.path === "",
  }
}

function collectNavEntries(
  plugins: PluginView[],
  section: FrontendNavSection,
  locale: "en" | "zh",
  pathFor: (path: string) => string,
  hasHomePlugin: boolean,
): SidebarPluginNavEntry[] {
  const entries = plugins.flatMap((plugin) =>
    plugin.frontend.nav
      .filter((item) => item.section === section)
      .map((item) => toSidebarNavEntry(plugin, item, locale, pathFor, hasHomePlugin)),
  )
  return entries.sort((a, b) => a.order - b.order || a.key.localeCompare(b.key))
}

function isPluginUnconfigured(plugin: PluginView): boolean {
  return plugin.health.details?.configured === false
}

function pluginNavIndicator(
  plugin: PluginView,
  locale: Locale,
  t: Translator,
): PluginNavIndicator | null {
  if (plugin.state === "error" || plugin.health.status === "error") {
    return { kind: "dot", tone: "bg-danger", status: "error", label: t("state.error") }
  }
  if (isPluginUnconfigured(plugin)) {
    return { kind: "tag", status: "unconfigured", label: SHELL_COPY[locale].unconfiguredTag }
  }
  if (plugin.state === "running" && plugin.health.status === "healthy") {
    return null
  }
  if (plugin.health.status === "degraded") {
    return { kind: "dot", tone: "bg-warning", status: "degraded", label: t("health.degraded") }
  }
  return { kind: "dot", tone: "bg-muted/60", status: plugin.state, label: t(`state.${plugin.state}`) }
}

function NavRowIndicator({ indicator }: { indicator?: PluginNavIndicator | null }) {
  if (!indicator) return null
  if (indicator.kind === "tag") {
    return (
      <span
        className="shrink-0 text-[10px] font-normal text-muted/70"
        title={indicator.label}
        data-status={indicator.status}
        aria-hidden="true"
      >
        {indicator.label}
      </span>
    )
  }
  return (
    <span
      className={cn("h-1.5 w-1.5 shrink-0 rounded-full", indicator.tone)}
      title={indicator.label}
      data-status={indicator.status}
      aria-hidden="true"
    />
  )
}

function SidebarNavRow({
  to,
  label,
  icon: Icon,
  end,
  indicator,
  onNavigate,
}: {
  to: string
  label: string
  icon: LucideIcon
  end: boolean
  indicator?: PluginNavIndicator | null
  onNavigate: () => void
}) {
  return (
    <NavLink
      to={to}
      end={end}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          "flex min-h-8 items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-[13px] font-medium text-muted transition-colors hover:bg-neutral-soft hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2",
          isActive && "bg-accent-soft text-accent hover:bg-accent-soft hover:text-accent",
        )
      }
    >
      <span className="flex min-w-0 items-center gap-2.5">
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="truncate">{label}</span>
      </span>
      <NavRowIndicator indicator={indicator} />
    </NavLink>
  )
}

function PluginNavGroup({
  title,
  entries,
  onNavigate,
}: {
  title: string
  entries: SidebarPluginNavEntry[]
  onNavigate: () => void
}) {
  const { locale, t } = useLocale()
  if (entries.length === 0) return null
  return (
    <div className="space-y-0.5">
      <p className="px-2.5 pb-1 text-[11px] font-medium text-muted/80">{title}</p>
      {entries.map((entry) => (
        <SidebarNavRow
          key={entry.key}
          to={entry.to}
          label={entry.label}
          icon={entry.icon}
          end={entry.end}
          indicator={pluginNavIndicator(entry.plugin, locale, t)}
          onNavigate={onNavigate}
        />
      ))}
    </div>
  )
}

function SidebarBrandHeader({
  open,
  closeButtonRef,
  onClose,
}: {
  open: boolean
  closeButtonRef: RefObject<HTMLButtonElement>
  onClose: () => void
}) {
  const { pathFor, t } = useLocale()
  return (
    <div className="flex min-h-10 items-center justify-between px-2">
      <NavLink
        to={pathFor("/")}
        className="flex items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
        onClick={onClose}
      >
        <img src={brandMarkPath} alt="" className="brand-mark h-8 w-8 object-contain" aria-hidden="true" />
        <span className="text-sm font-semibold tracking-tight">ReliaForge</span>
      </NavLink>
      <Button
        ref={closeButtonRef}
        className="md:hidden"
        variant="ghost"
        size="small"
        onClick={onClose}
        aria-label={t("app.closeNavigation")}
        aria-controls="mobile-navigation"
        aria-expanded={open}
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </Button>
    </div>
  )
}

function SidebarSearchTrigger({
  shortcut,
  onOpen,
}: {
  shortcut: string
  onOpen: () => void
}) {
  const { t } = useLocale()
  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid="command-palette-trigger"
      aria-label={t("app.openCommandPalette")}
      className="mt-2.5 hidden h-8 w-full items-center justify-between gap-2 rounded-md border border-line bg-panel-inset px-2.5 text-xs text-muted transition-colors hover:bg-neutral-soft hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 md:inline-flex"
    >
      <span className="flex min-w-0 items-center gap-2">
        <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate">{t("app.searchPlaceholder")}</span>
      </span>
      <kbd
        className="hidden shrink-0 rounded border border-line bg-panel px-1.5 py-0.5 font-mono text-[10px] leading-none text-muted sm:inline-flex"
        aria-hidden="true"
      >
        {shortcut}
      </kbd>
    </button>
  )
}

function SidebarNavigation({
  workspaceEntries,
  operationsEntries,
  platformNavigation,
  platformPluginEntries,
  onNavigate,
}: {
  workspaceEntries: SidebarPluginNavEntry[]
  operationsEntries: SidebarPluginNavEntry[]
  platformNavigation: PlatformNavItem[]
  platformPluginEntries: SidebarPluginNavEntry[]
  onNavigate: () => void
}) {
  const { locale, pathFor, t } = useLocale()
  const hasPluginNav = workspaceEntries.length > 0 || operationsEntries.length > 0

  return (
    <nav className="mt-3 space-y-3" aria-label={t("app.primaryNavigation")}>
      <PluginNavGroup title={t("app.sectionWorkspace")} entries={workspaceEntries} onNavigate={onNavigate} />
      <PluginNavGroup title={t("app.sectionOperations")} entries={operationsEntries} onNavigate={onNavigate} />

      <div className="space-y-0.5">
        {hasPluginNav ? (
          <p className="px-2.5 pb-1 text-[11px] font-medium text-muted/80">
            {t("app.sectionPlatform")}
          </p>
        ) : null}
        {platformNavigation.map(({ to, label, icon }) => (
          <SidebarNavRow
            key={to}
            to={pathFor(to)}
            label={t(label)}
            icon={icon}
            end={to === "/"}
            onNavigate={onNavigate}
          />
        ))}
        {platformPluginEntries.map((entry) => (
          <SidebarNavRow
            key={entry.key}
            to={entry.to}
            label={entry.label}
            icon={entry.icon}
            end={entry.end}
            indicator={pluginNavIndicator(entry.plugin, locale, t)}
            onNavigate={onNavigate}
          />
        ))}
      </div>
    </nav>
  )
}

function OperatorIdentityFooter({ operator }: { operator: OperatorIdentityResponse | null }) {
  const { t } = useLocale()
  if (!operator) return null

  return (
    <div
      className="mb-2 flex items-center justify-between gap-2 rounded-md border border-line bg-panel-inset px-2.5 py-1.5"
      data-testid="operator-identity-badge"
    >
      <span className="min-w-0 truncate text-[11px] text-muted" title={operator.identity}>
        {operator.identity}
      </span>
      <Badge
        tone={roleToneMap[operator.role]}
        className="shrink-0 text-[10px]"
        data-testid="operator-role-badge"
        data-role={operator.role}
      >
        {t(roleLabelKeyMap[operator.role])}
      </Badge>
    </div>
  )
}

function SidebarFooter({ operator }: { operator: OperatorIdentityResponse | null }) {
  const { resolved, toggleTheme } = useTheme()
  const { copy, toggleLocale } = useLocaleSwitch()
  const themeLabels = getThemeLabels(resolved, copy)

  return (
    <div className="mt-auto pt-3">
      <OperatorIdentityFooter operator={operator} />
      <div className="flex items-center justify-between gap-2 px-1.5">
        <p className="px-1 font-mono text-[11px] text-muted/70 tabular-nums">v0.2.0</p>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={toggleTheme}
            data-testid="theme-toggle"
            aria-label={themeLabels.ariaLabel}
            title={themeLabels.ariaLabel}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-transparent px-1.5 text-[11px] font-medium text-muted transition-colors hover:border-line hover:bg-neutral-soft hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
          >
            <ThemeIcon resolved={resolved} />
            <span>{themeLabels.label}</span>
          </button>
          <button
            type="button"
            onClick={toggleLocale}
            data-testid="locale-toggle"
            aria-label={copy.switchLocaleAria}
            title={copy.switchLocaleAria}
            className="inline-flex h-7 items-center rounded-md border border-transparent px-1.5 text-[11px] font-medium text-muted transition-colors hover:border-line hover:bg-neutral-soft hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
          >
            <span>{copy.switchLocaleLabel}</span>
          </button>
        </div>
      </div>
    </div>
  )
}

function MobileTopBar({
  open,
  shortcut,
  openButtonRef,
  onOpenNav,
  onOpenPalette,
}: {
  open: boolean
  shortcut: string
  openButtonRef: RefObject<HTMLButtonElement>
  onOpenNav: () => void
  onOpenPalette: () => void
}) {
  const { t } = useLocale()
  const { resolved, toggleTheme } = useTheme()
  const { copy, toggleLocale } = useLocaleSwitch()
  const themeLabels = getThemeLabels(resolved, copy)

  return (
    <div className="sticky top-0 z-30">
      {isDemo ? <DemoNotice /> : null}
      <header className="flex h-12 items-center gap-2 border-b border-line bg-panel/95 px-4 backdrop-blur md:hidden">
        <Button
          ref={openButtonRef}
          variant="secondary"
          size="small"
          onClick={onOpenNav}
          aria-label={t("app.openNavigation")}
          aria-controls="mobile-navigation"
          aria-expanded={open}
        >
          <Menu className="h-4 w-4" aria-hidden="true" />
        </Button>
        <img src={brandMarkPath} alt="" className="brand-mark ml-1 h-7 w-7 shrink-0 object-contain" aria-hidden="true" />
        <span className="min-w-0 truncate text-sm font-semibold">ReliaForge</span>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="small"
            className="shrink-0 border-line bg-panel-inset px-2 text-muted hover:text-ink"
            onClick={onOpenPalette}
            aria-label={t("app.openCommandPalette")}
            data-testid="mobile-command-palette-trigger"
          >
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
            <kbd
              className="hidden rounded border border-line bg-panel px-1 py-0.5 font-mono text-[10px] leading-none text-muted sm:inline-flex"
              aria-hidden="true"
            >
              {shortcut}
            </kbd>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="small"
            className="h-8 w-8 shrink-0 px-0 text-muted hover:text-ink"
            onClick={toggleTheme}
            aria-label={themeLabels.ariaLabel}
            title={themeLabels.ariaLabel}
            data-testid="mobile-theme-toggle"
          >
            <ThemeIcon resolved={resolved} />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="small"
            className="h-8 w-8 shrink-0 px-0 text-muted hover:text-ink"
            onClick={toggleLocale}
            aria-label={copy.switchLocaleAria}
            title={copy.switchLocaleAria}
            data-testid="mobile-locale-toggle"
          >
            <Languages className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
      </header>
    </div>
  )
}

function useMobileDrawerLifecycle(
  open: boolean,
  setOpen: (next: boolean) => void,
  refs: {
    contentRef: RefObject<HTMLDivElement>
    closeButtonRef: RefObject<HTMLButtonElement>
    drawerRef: RefObject<HTMLElement>
  },
) {
  const resizeFocusFrameRef = useRef<number | null>(null)

  useEffect(() => () => {
    if (resizeFocusFrameRef.current !== null) {
      window.cancelAnimationFrame(resizeFocusFrameRef.current)
    }
  }, [])

  useEffect(() => {
    const content = refs.contentRef.current
    content?.toggleAttribute("inert", open)
    const focusFrame = open
      ? window.requestAnimationFrame(() => refs.closeButtonRef.current?.focus())
      : null
    return () => {
      if (focusFrame !== null) window.cancelAnimationFrame(focusFrame)
      content?.removeAttribute("inert")
    }
  }, [open, refs.closeButtonRef, refs.contentRef])

  useEffect(() => {
    const closeAtDesktopWidth = () => {
      if (window.innerWidth < 768 || !open) return
      setOpen(false)
      if (resizeFocusFrameRef.current !== null) {
        window.cancelAnimationFrame(resizeFocusFrameRef.current)
      }
      resizeFocusFrameRef.current = window.requestAnimationFrame(() => {
        refs.drawerRef.current?.querySelector<HTMLElement>(focusableSelector)?.focus()
        resizeFocusFrameRef.current = null
      })
    }
    window.addEventListener("resize", closeAtDesktopWidth)
    return () => window.removeEventListener("resize", closeAtDesktopWidth)
  }, [open, refs.drawerRef, setOpen])
}

export function AppShell({ children, className }: AppShellProps) {
  const { locale, pathFor, t } = useLocale()
  const { plugins } = usePluginRuntime()
  const operator = useOperatorIdentity()
  const [open, setOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const openButtonRef = useRef<HTMLButtonElement>(null)
  const drawerRef = useRef<HTMLElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const restoreFocusFrameRef = useRef<number | null>(null)
  const shortcut = useMemo(() => getCommandShortcutLabel(), [])

  const hasHomePlugin = useMemo(() => plugins.some(isHomeWorkspacePlugin), [plugins])
  const workspaceEntries = useMemo(
    () => collectNavEntries(plugins, "workspace", locale, pathFor, hasHomePlugin),
    [hasHomePlugin, locale, pathFor, plugins],
  )
  const operationsEntries = useMemo(
    () => collectNavEntries(plugins, "operations", locale, pathFor, hasHomePlugin),
    [hasHomePlugin, locale, pathFor, plugins],
  )
  const platformPluginEntries = useMemo(
    () => collectNavEntries(plugins, "platform", locale, pathFor, hasHomePlugin),
    [hasHomePlugin, locale, pathFor, plugins],
  )
  const platformNavigation = useMemo<PlatformNavItem[]>(
    () => [
      ...(hasHomePlugin ? [] : [{ to: "/", label: "app.overview" as const, icon: Gauge }]),
      { to: "/plugins", label: "app.plugins", icon: Boxes },
      { to: "/about", label: "app.about", icon: Info },
    ],
    [hasHomePlugin],
  )

  useMobileDrawerLifecycle(open, setOpen, { contentRef, closeButtonRef, drawerRef })

  const cancelRestoreFocus = useCallback(() => {
    if (restoreFocusFrameRef.current !== null) {
      window.cancelAnimationFrame(restoreFocusFrameRef.current)
      restoreFocusFrameRef.current = null
    }
  }, [])

  useEffect(() => cancelRestoreFocus, [cancelRestoreFocus])

  const openNavigation = useCallback(() => {
    cancelRestoreFocus()
    setOpen(true)
  }, [cancelRestoreFocus])

  const closeNavigation = useCallback(() => {
    setOpen(false)
    if (!open) return
    cancelRestoreFocus()
    restoreFocusFrameRef.current = window.requestAnimationFrame(() => {
      restoreFocusFrameRef.current = null
      openButtonRef.current?.focus()
    })
  }, [cancelRestoreFocus, open])

  useEffect(() => {
    if (!open) return
    const handleWindowKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== "Escape") return
      event.preventDefault()
      closeNavigation()
    }
    window.addEventListener("keydown", handleWindowKeyDown)
    return () => window.removeEventListener("keydown", handleWindowKeyDown)
  }, [closeNavigation, open])

  const handlePaletteOpenChange = useCallback(
    (nextOpen: boolean) => {
      if (nextOpen) {
        cancelRestoreFocus()
        setOpen(false)
      }
      setPaletteOpen(nextOpen)
    },
    [cancelRestoreFocus],
  )

  const handleDrawerKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (!open) return
    cycleDrawerFocus(event, drawerRef.current)
  }

  return (
    <div className={cn("min-h-screen md:grid md:grid-cols-[13rem_minmax(0,1fr)]", className)}>
      <aside
        ref={drawerRef}
        id="mobile-navigation"
        role={open ? "dialog" : undefined}
        aria-modal={open ? true : undefined}
        aria-label={t("app.navigation")}
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-[16rem] flex-col overflow-y-auto border-r border-line bg-panel px-3 py-3 text-ink transition-transform md:visible md:sticky md:top-0 md:h-screen md:w-auto md:translate-x-0",
          open ? "visible translate-x-0" : "invisible -translate-x-full",
        )}
        onKeyDown={handleDrawerKeyDown}
      >
        <SidebarBrandHeader open={open} closeButtonRef={closeButtonRef} onClose={closeNavigation} />
        <SidebarSearchTrigger shortcut={shortcut} onOpen={() => handlePaletteOpenChange(true)} />
        <SidebarNavigation
          workspaceEntries={workspaceEntries}
          operationsEntries={operationsEntries}
          platformNavigation={platformNavigation}
          platformPluginEntries={platformPluginEntries}
          onNavigate={closeNavigation}
        />
        <SidebarFooter operator={operator} />
      </aside>

      <div ref={contentRef} className="min-w-0" data-testid="app-shell-content">
        <MobileTopBar
          open={open}
          shortcut={shortcut}
          openButtonRef={openButtonRef}
          onOpenNav={openNavigation}
          onOpenPalette={() => handlePaletteOpenChange(true)}
        />
        <main className="mx-auto w-full max-w-[1600px] px-4 py-5 sm:px-6 md:py-6">{children}</main>
      </div>
      <CommandPalette open={paletteOpen} onOpenChange={handlePaletteOpenChange} />
      {open ? <div className="fixed inset-0 z-30 bg-inverse/45 md:hidden" role="presentation" onClick={closeNavigation} aria-hidden="true" /> : null}
    </div>
  )
}
