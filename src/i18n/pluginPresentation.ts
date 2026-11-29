import type { PluginMeta } from "@reliaforge/plugin-sdk"
import { isDemo } from "@/config/buildMode"
import type { Locale, MessageKey } from "@/i18n/messages"
import type { Translator } from "@/i18n/types"
import { isHomeWorkspacePlugin } from "@/runtime/homeWorkspace"
import type { PluginSummary, PluginView } from "@/types/plugin"

export interface PluginPresentation {
  name: string
  description: string
  category: string
}

export interface PluginPresentationOptions {
  locale?: Locale
  meta?: PluginMeta
}

interface FixtureSpec {
  canonicalName: string
  canonicalDescription: string
  nameKey: MessageKey
  descriptionKey: MessageKey
}

const KNOWN_FIXTURES: Record<string, FixtureSpec> = {
  demo: {
    canonicalName: "Demo",
    canonicalDescription: "A side-effect-free greeting plugin that demonstrates the public lifecycle.",
    nameKey: "fixture.demoName",
    descriptionKey: "fixture.demoDescription",
  },
  runbook: {
    canonicalName: "Runbook Preview",
    canonicalDescription: "Builds deterministic, read-only runbook previews from typed plugin capabilities.",
    nameKey: "fixture.runbookName",
    descriptionKey: "fixture.runbookDescription",
  },
  ops_runbooks: {
    canonicalName: "Python Runbooks",
    canonicalDescription: "Zero-frontend schema-driven Python runbooks rendered natively in the console.",
    nameKey: "fixture.opsRunbooksName",
    descriptionKey: "fixture.opsRunbooksDescription",
  },
}

const STANDARD_CATEGORIES: Record<string, MessageKey> = {
  Infrastructure: "category.infrastructure",
  Observability: "category.observability",
  Operations: "category.operations",
  Delivery: "category.delivery",
  Governance: "category.governance",
  Examples: "category.examples",
  Platform: "category.platform",
}

function localizedMetaField(
  locale: Locale,
  meta: PluginMeta | undefined,
  enKey: "name" | "description",
  zhKey: "nameZh" | "descriptionZh",
): string | undefined {
  if (!meta) return undefined
  return locale === "zh" ? (meta[zhKey] ?? meta[enKey]) : meta[enKey]
}

function resolveCategory(plugin: PluginView, t: Translator): string {
  const rawCategory = plugin.frontend.category
  const categoryKey = rawCategory ? STANDARD_CATEGORIES[rawCategory] : undefined
  if (categoryKey) return t(categoryKey)
  return rawCategory || t("common.extension")
}

function resolveText(
  metaText: string | undefined,
  rawText: string,
  canonicalText: string | undefined,
  key: MessageKey | undefined,
  t: Translator,
): string {
  if (metaText) return metaText
  if (key && rawText === canonicalText) return t(key)
  return rawText
}

/** Returns true when a plugin reports itself as optional and unconfigured. */
export function isUnconfigured(plugin: PluginView): boolean {
  return plugin.health.details?.configured === false
}

/** Returns true when a plugin needs operator attention (degraded/error and not merely unconfigured). */
export function isAttentionPlugin(plugin: PluginView): boolean {
  if (isUnconfigured(plugin)) return false
  return plugin.state === "error" || plugin.health.status === "error" || plugin.health.status === "degraded"
}

/** Computes effective attention count by discounting unconfigured optional plugins from summary degraded/error counts. */
export function countEffectiveAttention(summary: PluginSummary, plugins: PluginView[]): number {
  const unconfiguredAttention = plugins.filter(
    (plugin) => isUnconfigured(plugin) && (plugin.health.status === "degraded" || plugin.health.status === "error"),
  ).length
  return Math.max(0, summary.degraded + summary.error - unconfiguredAttention)
}

/** Returns true when a running plugin exposes an interactive workspace UI. */
export function canOpenPluginWorkspace(plugin: PluginView, loadedRoutesCount = 0): boolean {
  if (plugin.state !== "running") return false
  if (plugin.frontend.ui_mode === "schema") return true
  if (plugin.frontend.ui_mode !== "esm") return false
  return plugin.frontend.nav.length > 0 || loadedRoutesCount > 0 || isDemo
}

/** Resolves the workspace route for a plugin, mapping active infra_overview to root. */
export function resolvePluginWorkspaceRoute(plugin: PluginView, pathFor: (path: string) => string): string {
  return isHomeWorkspacePlugin(plugin) ? pathFor("/") : pathFor(`/p/${encodeURIComponent(plugin.id)}`)
}

export function pluginPresentation(
  plugin: PluginView,
  t: Translator,
  options: PluginPresentationOptions = {},
): PluginPresentation {
  const { locale = "en", meta } = options
  const fixture = KNOWN_FIXTURES[plugin.id]
  const canonicalName = fixture ? fixture.canonicalName : undefined
  const nameKey = fixture ? fixture.nameKey : undefined
  const canonicalDesc = fixture ? fixture.canonicalDescription : undefined
  const descKey = fixture ? fixture.descriptionKey : undefined

  return {
    name: resolveText(
      localizedMetaField(locale, meta, "name", "nameZh"),
      plugin.name,
      canonicalName,
      nameKey,
      t,
    ),
    description: resolveText(
      localizedMetaField(locale, meta, "description", "descriptionZh"),
      plugin.description,
      canonicalDesc,
      descKey,
      t,
    ),
    category: resolveCategory(plugin, t),
  }
}
