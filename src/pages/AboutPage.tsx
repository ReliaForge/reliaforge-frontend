import { BookOpen, Code2, ShieldCheck } from "lucide-react"
import { PageHeader } from "@/components/common/PageHeader"
import { Status } from "@/components/ops/Status"
import { Badge, type BadgeProps } from "@/components/ui/badge"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { useOperatorIdentity } from "@/hooks/useOperatorIdentity"
import { usePlatformStatus, usePlugins } from "@/hooks/usePlugins"
import { countEffectiveAttention, isAttentionPlugin } from "@/i18n/pluginPresentation"
import { useLocale } from "@/i18n/useLocale"
import { cn } from "@/lib/utils"
import type { OperatorIdentityResponse, OperatorRole, PlatformStatusResponse, PluginView } from "@/types/plugin"

const roleToneMap: Record<OperatorRole, NonNullable<BadgeProps["tone"]>> = {
  admin: "success",
  operator: "info",
  viewer: "neutral",
}

function isValidStatus(data: PlatformStatusResponse | null | undefined, error: string | null): data is PlatformStatusResponse {
  return Boolean(!error && data && typeof data === "object" && data.plugins)
}

function isValidCatalog(
  data: { plugins: PluginView[] } | null | undefined,
  error: string | null,
): data is { plugins: PluginView[] } {
  return Boolean(!error && data && Array.isArray(data.plugins))
}

function computePluginCounts(status: PlatformStatusResponse | null, plugins: PluginView[] | null) {
  if (status) {
    return {
      total: status.plugins.total,
      running: status.plugins.running,
      attention: countEffectiveAttention(status.plugins, plugins ?? []),
    }
  }
  if (plugins) {
    return {
      total: plugins.length,
      running: plugins.filter((plugin) => plugin.state === "running").length,
      attention: plugins.filter(isAttentionPlugin).length,
    }
  }
  return null
}

function RuntimeConsoleSummary({
  status,
  plugins,
  operator,
}: {
  status: PlatformStatusResponse | null
  plugins: PluginView[] | null
  operator: OperatorIdentityResponse | null
}) {
  const { t } = useLocale()
  const counts = computePluginCounts(status, plugins)
  if (!status && !counts && !operator) return null

  return (
    <Card data-testid="about-runtime-summary" aria-label={t("about.runtimeSummaryTitle")}>
      <CardHeader>
        <h2 className="text-sm font-semibold text-ink">{t("about.runtimeSummaryTitle")}</h2>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          {status ? (
            <div className="flex items-center gap-2">
              <span className="text-muted">{t("overview.metricRuntime")}</span>
              <Status value={status.status} />
              <Badge className="font-mono tabular-nums">v{status.version}</Badge>
            </div>
          ) : null}

          {counts ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="inline-flex items-center gap-1.5">
                <span className="text-muted">{t("plugins.summaryTotal")}</span>
                <span className="font-mono font-semibold tabular-nums text-ink">{counts.total}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="text-muted">{t("plugins.summaryRunning")}</span>
                <span className="font-mono font-semibold tabular-nums text-success-ink">{counts.running}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="text-muted">{t("plugins.summaryAttention")}</span>
                <span
                  className={cn(
                    "font-mono font-semibold tabular-nums",
                    counts.attention > 0 ? "text-warning-ink" : "text-ink",
                  )}
                >
                  {counts.attention}
                </span>
              </span>
            </div>
          ) : null}
        </div>

        {operator ? (
          <div className="flex flex-wrap items-center gap-2" data-testid="about-operator-summary">
            <span className="text-muted">{t("about.operatorLabel")}</span>
            <span className="font-mono text-ink">{operator.identity}</span>
            <Badge tone={roleToneMap[operator.role]}>{t(`rbac.role.${operator.role}`)}</Badge>
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}

export function AboutPage() {
  const { locale, t } = useLocale()
  const statusResource = usePlatformStatus()
  const catalogResource = usePlugins()
  const operator = useOperatorIdentity()

  const status = isValidStatus(statusResource.data, statusResource.error) ? statusResource.data : null
  const plugins = isValidCatalog(catalogResource.data, catalogResource.error) ? catalogResource.data.plugins : null

  const guideRoot = `https://docs.reliaforge.dev/${locale === "zh" ? "zh/" : ""}guide`
  const principles = [
    { title: t("about.manifestTitle"), body: t("about.manifestBody"), icon: BookOpen },
    { title: t("about.lifecycleTitle"), body: t("about.lifecycleBody"), icon: Code2 },
    { title: t("about.safetyTitle"), body: t("about.safetyBody"), icon: ShieldCheck },
  ] as const

  return (
    <div className="space-y-8">
      <PageHeader title={t("about.title")} />
      <RuntimeConsoleSummary status={status} plugins={plugins} operator={operator} />
      <section className="grid border-y border-line md:grid-cols-3 md:divide-x">
        {principles.map(({ title, body, icon: Icon }) => (
          <article key={title} className="border-b border-line px-1 py-5 last:border-b-0 md:border-b-0 md:px-6 md:first:pl-0 md:last:pr-0">
            <Icon className="h-4 w-4 text-accent" aria-hidden="true" />
            <h2 className="mt-3 text-sm font-semibold text-ink">{title}</h2>
            <p className="mt-1.5 text-xs leading-5 text-muted">{body}</p>
          </article>
        ))}
      </section>
      <section className="grid gap-6 border-b border-line pb-8 md:grid-cols-[0.7fr_1.3fr]">
        <div>
          <h2 className="text-base font-semibold text-ink">{t("about.startTitle")}</h2>
        </div>
        <div>
          <ol className="space-y-3 text-xs leading-5 text-muted">
            {[t("about.stepBackend"), t("about.stepPlugins"), t("about.stepTemplate")].map((step, index) => (
              <li key={step} className="grid grid-cols-[2rem_1fr] gap-3 border-t border-line pt-3 first:border-t-0 first:pt-0">
                <span className="font-mono text-xs text-accent">0{index + 1}</span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
          <div className="mt-5 flex flex-wrap gap-5 text-xs font-medium text-accent">
            <a
              className="underline underline-offset-4 focus-visible:outline focus-visible:outline-2"
              href={`${guideRoot}/getting-started.html`}
              target="_blank"
              rel="noreferrer"
            >
              {t("about.quickStartLink")}
            </a>
            <a
              className="underline underline-offset-4 focus-visible:outline focus-visible:outline-2"
              href={`${guideRoot}/plugin-development.html`}
              target="_blank"
              rel="noreferrer"
            >
              {t("about.pluginGuideLink")}
            </a>
          </div>
          <p className="mt-5 text-xs text-muted">{t("about.copyright")}</p>
        </div>
      </section>
    </div>
  )
}
