import { AlertTriangle, ArrowRight, Boxes, CornerDownRight, ExternalLink, RefreshCw, Search, Server } from "lucide-react"
import { useMemo, useState, type ReactNode } from "react"
import { Link } from "react-router-dom"
import { PageHeader } from "@/components/common/PageHeader"
import { StatGrid, StatTile } from "@/components/ops/StatGrid"
import { Status } from "@/components/ops/Status"
import { Badge, type BadgeProps } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { useLocale } from "@/i18n/useLocale"

interface TopologyGuest {
  vmid: number
  kind: "QEMU" | "LXC"
  name: string
  cpu: number
  mem: number
  k8sNode?: { name: string; pods: string; cpu: number; mem: number }
}

const GUESTS: TopologyGuest[] = [
  { vmid: 101, kind: "QEMU", name: "ingress-gw-01", cpu: 8, mem: 50 },
  {
    vmid: 102,
    kind: "QEMU",
    name: "k8s-node-01",
    cpu: 24,
    mem: 50,
    k8sNode: { name: "k8s-node-01", pods: "12/12 Pods", cpu: 15, mem: 48 },
  },
  {
    vmid: 103,
    kind: "QEMU",
    name: "k8s-node-02",
    cpu: 19,
    mem: 42,
    k8sNode: { name: "k8s-node-02", pods: "12/16 Pods", cpu: 12, mem: 39 },
  },
  { vmid: 201, kind: "LXC", name: "artifact-cache", cpu: 6, mem: 25 },
  { vmid: 202, kind: "LXC", name: "log-relay", cpu: 5, mem: 25 },
]

interface AttentionItem {
  id: string
  tone: NonNullable<BadgeProps["tone"]>
  badge: string
  badgeZh: string
  title: string
  titleZh: string
  detail: string
  detailZh: string
  pluginLabel: string
  to: string
}

const ATTENTION_ITEMS: AttentionItem[] = [
  {
    id: "k8s-oom",
    tone: "danger",
    badge: "OOMKilled",
    badgeZh: "OOMKilled",
    title: "checkout-worker Pod OOMKilled",
    titleZh: "checkout-worker Pod OOMKilled",
    detail: "exit 137 · 1 restart in checkout",
    detailZh: "退出码 137 · checkout 重启 1 次",
    pluginLabel: "kubernetes",
    to: "/p/kubernetes?tab=pods",
  },
  {
    id: "gitops-drift",
    tone: "warning",
    badge: "OutOfSync",
    badgeZh: "未同步",
    title: "checkout-worker OutOfSync manifest diff",
    titleZh: "checkout-worker 清单未同步差异",
    detail: "replicas 2 → 3 · memory 512Mi → 1Gi",
    detailZh: "副本 2 → 3 · 内存 512Mi → 1Gi",
    pluginLabel: "gitops_argocd",
    to: "/p/gitops_argocd",
  },
  {
    id: "edge-tls",
    tone: "warning",
    badge: "14d TLS",
    badgeZh: "14 天到期",
    title: "api.example.com TLS cert expires in 14d",
    titleZh: "api.example.com TLS 证书 14 天后过期",
    detail: "Let's Encrypt R11 · renewal pending",
    detailZh: "Let's Encrypt R11 · 待续签",
    pluginLabel: "edge_health",
    to: "/p/edge_health?tab=certs",
  },
  {
    id: "backup-stale",
    tone: "warning",
    badge: "52h stale",
    badgeZh: "52h 过期",
    title: "offsite-restic-media backup stale 52h",
    titleZh: "offsite-restic-media 备份过期 52h",
    detail: "Exceeds 48h RPO threshold",
    detailZh: "超出 48h RPO 阈值",
    pluginLabel: "storage_backup",
    to: "/p/storage_backup?tab=backups",
  },
]

interface DomainSummaryEntry {
  id: string
  name: string
  nameZh: string
  status: "healthy" | "warning"
  statusLabel: string
  statusLabelZh: string
  summary: string
  summaryZh: string
  to: string
}

const DOMAIN_SUMMARIES: DomainSummaryEntry[] = [
  {
    id: "docker_compose",
    name: "Docker Compose",
    nameZh: "Docker Compose",
    status: "healthy",
    statusLabel: "Healthy",
    statusLabelZh: "健康",
    summary: "3 stacks · 8/8 containers running",
    summaryZh: "3 个编排栈 · 8/8 容器运行中",
    to: "/p/docker_compose",
  },
  {
    id: "edge_health",
    name: "Edge Health",
    nameZh: "边缘拨测",
    status: "warning",
    statusLabel: "Expiring",
    statusLabelZh: "临近过期",
    summary: "5/5 endpoints · 1 cert expiring soon (14d)",
    summaryZh: "5/5 端点 · 1 个证书即将过期 (14d)",
    to: "/p/edge_health",
  },
  {
    id: "storage_backup",
    name: "Storage & Backup",
    nameZh: "存储与备份",
    status: "warning",
    statusLabel: "Stale SLA",
    statusLabelZh: "SLA 告警",
    summary: "4/4 mounts · 1 stale backup SLA",
    summaryZh: "4/4 挂载点 · 1 项备份 SLA 过期",
    to: "/p/storage_backup",
  },
]

interface ServiceEntry {
  id: string
  name: string
  category: "Core Services" | "Observability" | "Platform"
  detail: string
  detailZh: string
  status: "healthy" | "warning"
  actionLabel: string
  actionLabelZh: string
  href: string
}

const SERVICES: ServiceEntry[] = [
  { id: "payments", name: "Payments API", category: "Core Services", detail: "3/3 Ready", detailZh: "3/3 就绪", status: "healthy", actionLabel: "Open", actionLabelZh: "打开", href: "https://reliaforge.dev/" },
  { id: "checkout", name: "Checkout Worker", category: "Core Services", detail: "2/2 Ready · 1 OOM restart", detailZh: "2/2 就绪 · 1 次 OOM 重启", status: "warning", actionLabel: "Metrics", actionLabelZh: "指标", href: "https://docs.reliaforge.dev/" },
  { id: "ledger", name: "Ledger Sync", category: "Core Services", detail: "2/2 Ready", detailZh: "2/2 就绪", status: "healthy", actionLabel: "Traces", actionLabelZh: "链路", href: "https://docs.reliaforge.dev/" },
  { id: "ingress", name: "Ingress Gateway", category: "Platform", detail: "2/2 Ready", detailZh: "2/2 就绪", status: "healthy", actionLabel: "Routes", actionLabelZh: "路由", href: "https://docs.reliaforge.dev/" },
  { id: "grafana", name: "Grafana", category: "Observability", detail: "1/1 Ready", detailZh: "1/1 就绪", status: "healthy", actionLabel: "Dashboards", actionLabelZh: "看板", href: "https://docs.reliaforge.dev/" },
  { id: "cache", name: "Artifact Cache", category: "Platform", detail: "LXC 201 · running", detailZh: "LXC 201 · 运行中", status: "healthy", actionLabel: "Registry", actionLabelZh: "仓库", href: "https://docs.reliaforge.dev/" },
]

const CATEGORIES = ["All", "Core Services", "Observability", "Platform"] as const

const CATEGORY_LABELS: Record<ServiceEntry["category"], { en: string; zh: string }> = {
  "Core Services": { en: "Core Services", zh: "核心服务" },
  Observability: { en: "Observability", zh: "可观测性" },
  Platform: { en: "Platform", zh: "平台" },
}

const TEXT = {
  en: {
    title: "Overview",
    attentionHeader: "Needs attention",
    attentionTitle: "Attention Strip",
    attentionCount: "4 items",
    openWorkspace: "Inspect",
    domainsTitle: "Edge, Compose & Storage",
    refreshed: "Updated just now",
    refresh: "Refresh",
    pveMem: "PVE Memory",
    k8sPods: "K8s Pods",
    k8sValue: "24 running",
    k8sDetail: "2/2 nodes · 1 OOM restart",
    gitops: "GitOps Sync",
    gitopsDetail: "7/8 synced · 1 OutOfSync",
    alerts: "Active Alerts",
    alertsDetail: "1 firing · 1 silenced",
    topology: "Topology",
    hostCpu: "CPU",
    hostMem: "Mem",
    guestsWord: "guests",
    ready: "Ready",
    catalog: "Service Catalog",
    searchPlaceholder: "Search services...",
    searchAria: "Search services",
    all: "All",
  },
  zh: {
    title: "总览",
    attentionHeader: "需要关注",
    attentionTitle: "关注事项",
    attentionCount: "4 项",
    openWorkspace: "查看",
    domainsTitle: "容器、边缘拨测与存储",
    refreshed: "刚刚刷新",
    refresh: "刷新",
    pveMem: "PVE 内存",
    k8sPods: "K8s Pod",
    k8sValue: "24 运行中",
    k8sDetail: "2/2 节点 · 1 次 OOM 重启",
    gitops: "GitOps 同步",
    gitopsDetail: "7/8 已同步 · 1 未同步",
    alerts: "活跃告警",
    alertsDetail: "1 告警中 · 1 已静默",
    topology: "集群拓扑",
    hostCpu: "CPU",
    hostMem: "内存",
    guestsWord: "实例",
    ready: "就绪",
    catalog: "服务目录",
    searchPlaceholder: "搜索服务...",
    searchAria: "搜索服务",
    all: "全部",
  },
} as const

function pctToneClass(pct: number): string {
  if (pct >= 90) return "bg-danger"
  if (pct >= 80) return "bg-warning"
  return "bg-accent"
}

function MiniBar({
  label,
  value,
  metricKey,
}: {
  label: string
  value: number | null | undefined
  metricKey?: "cpu" | "mem"
}) {
  const pct = value !== null && value !== undefined && Number.isFinite(value)
    ? Math.max(0, Math.min(100, value))
    : null
  return (
    <span className="inline-flex items-center justify-end gap-1.5 text-[11px] tabular-nums text-muted">
      <span className="shrink-0">{label}</span>
      <span
        className="h-1.5 w-14 shrink-0 overflow-hidden rounded-full bg-neutral-soft"
        data-topology-bar={metricKey}
      >
        <span
          className={`block h-full rounded-full ${pct !== null ? pctToneClass(pct) : "bg-muted/30"}`}
          style={{ width: `${pct ?? 0}%` }}
        />
      </span>
      <span className="w-9 shrink-0 text-right font-mono tabular-nums text-ink">
        {pct !== null ? `${pct.toFixed(0)}%` : "—"}
      </span>
    </span>
  )
}

function formatCompactPct(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—"
  return `${Math.max(0, Math.min(100, value)).toFixed(0)}%`
}

function TopologyMetricsColumns({
  cpu,
  mem,
  cpuLabel,
  memLabel,
  statusNode,
}: {
  cpu: number | null | undefined
  mem: number | null | undefined
  cpuLabel: string
  memLabel: string
  statusNode: ReactNode
}) {
  return (
    <div className="flex shrink-0 items-center gap-2 sm:gap-4">
      <span
        data-topology-mobile-metrics=""
        className="inline-flex shrink-0 items-center whitespace-nowrap rounded border border-line bg-panel-inset px-1.5 py-0.5 font-mono text-[10px] leading-none tabular-nums text-muted sm:hidden"
      >
        {cpuLabel} {formatCompactPct(cpu)} · {memLabel} {formatCompactPct(mem)}
      </span>
      <span className="hidden w-[7.75rem] items-center justify-end sm:inline-flex">
        <MiniBar label={cpuLabel} value={cpu} metricKey="cpu" />
      </span>
      <span className="hidden w-[8rem] items-center justify-end md:inline-flex">
        <MiniBar label={memLabel} value={mem} metricKey="mem" />
      </span>
      <span
        className="inline-flex w-auto shrink-0 items-center justify-start sm:w-[4.5rem]"
        data-topology-status=""
      >
        {statusNode}
      </span>
    </div>
  )
}

function AttentionStrip({
  locale,
  copy,
  pathFor,
}: {
  locale: "en" | "zh"
  copy: (typeof TEXT)["en"] | (typeof TEXT)["zh"]
  pathFor: (path: string) => string
}) {
  return (
    <Card className="border-warning/30 bg-panel">
      <CardHeader className="flex flex-row items-center justify-between gap-2 py-2.5">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-warning-ink" aria-hidden="true" />
          <h2 className="text-xs font-semibold text-ink">{copy.attentionTitle}</h2>
        </div>
        <Badge tone="warning">{copy.attentionCount}</Badge>
      </CardHeader>
      <CardContent className="grid gap-2 p-3 md:grid-cols-2">
        {ATTENTION_ITEMS.map((item) => (
          <Link
            key={item.id}
            to={pathFor(item.to)}
            className="group flex min-w-0 items-center justify-between gap-2 rounded-md border border-line bg-panel-inset px-3 py-2 transition-colors hover:border-accent/50"
          >
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone={item.tone}>{locale === "zh" ? item.badgeZh : item.badge}</Badge>
                <span className="truncate text-xs font-medium text-ink group-hover:text-accent">
                  {locale === "zh" ? item.titleZh : item.title}
                </span>
              </div>
              <p className="truncate text-[11px] text-muted">
                {locale === "zh" ? item.detailZh : item.detail} · <span className="font-mono">{item.pluginLabel}</span>
              </p>
            </div>
            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-accent" aria-hidden="true" />
          </Link>
        ))}
      </CardContent>
    </Card>
  )
}

function DomainSummaryRow({
  locale,
  title,
  inspectLabel,
  pathFor,
}: {
  locale: "en" | "zh"
  title: string
  inspectLabel: string
  pathFor: (path: string) => string
}) {
  return (
    <section aria-label={title} className="grid gap-3 md:grid-cols-3">
      {DOMAIN_SUMMARIES.map((domain) => (
        <Link
          key={domain.id}
          to={pathFor(domain.to)}
          className="group flex min-w-0 flex-col justify-between gap-2 rounded-lg border border-line bg-panel px-4 py-3 shadow-panel transition-colors hover:border-accent/50"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-sm font-semibold text-ink group-hover:text-accent">
              {locale === "zh" ? domain.nameZh : domain.name}
            </span>
            <Status value={domain.status} label={locale === "zh" ? domain.statusLabelZh : domain.statusLabel} />
          </div>
          <div className="flex items-center justify-between gap-2 text-xs text-muted">
            <span className="truncate">{locale === "zh" ? domain.summaryZh : domain.summary}</span>
            <span className="inline-flex shrink-0 items-center gap-1 font-medium text-accent">
              {inspectLabel}
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </span>
          </div>
        </Link>
      ))}
    </section>
  )
}

function TopologyCard({
  title,
  cpuLabel,
  memLabel,
  guestsWord,
  readyLabel,
  pathFor,
}: {
  title: string
  cpuLabel: string
  memLabel: string
  guestsWord: string
  readyLabel: string
  pathFor: (path: string) => string
}) {
  return (
    <Card className="overflow-hidden">
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink">{title}</h2>
        <span className="text-xs text-muted tabular-nums">1</span>
      </CardHeader>
      <CardContent className="p-0">
        <div
          data-topology-row="host"
          className="flex w-full items-center justify-between gap-2 bg-panel-inset/45 px-3.5 py-2 text-xs sm:gap-3"
        >
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Server className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
            <Link to={pathFor("/p/proxmox")} className="truncate font-mono font-semibold text-ink hover:text-accent hover:underline">
              pve-prod-01
            </Link>
            <span className="hidden shrink-0 text-[11px] tabular-nums text-muted sm:inline">
              · {GUESTS.length} {guestsWord}
            </span>
          </div>
          <TopologyMetricsColumns
            cpu={18}
            mem={41}
            cpuLabel={cpuLabel}
            memLabel={memLabel}
            statusNode={<Status value="online" variant="dot" />}
          />
        </div>

        <div className="divide-y divide-line border-t border-line">
          {GUESTS.map((guest) => (
            <div key={guest.vmid}>
              <div
                data-topology-row="guest"
                className="flex w-full items-center justify-between gap-2 px-3.5 py-2 text-xs sm:gap-3"
              >
                <div className="grid min-w-0 flex-1 grid-cols-[2rem_2.75rem_minmax(0,1fr)] items-center gap-1.5 sm:grid-cols-[2.25rem_3.25rem_minmax(0,1fr)] sm:gap-2.5">
                  <span className="font-mono tabular-nums text-muted text-left">{guest.vmid}</span>
                  <Badge tone="neutral" className="w-[2.75rem] justify-center px-0 font-mono text-[10px] sm:w-[3.25rem]">
                    {guest.kind}
                  </Badge>
                  <Link
                    to={pathFor(`/p/proxmox?vmid=${guest.vmid}`)}
                    className="truncate font-medium text-ink hover:text-accent hover:underline"
                    data-topology-name=""
                  >
                    {guest.name}
                  </Link>
                </div>
                <TopologyMetricsColumns
                  cpu={guest.cpu}
                  mem={guest.mem}
                  cpuLabel={cpuLabel}
                  memLabel={memLabel}
                  statusNode={<Status value="running" variant="dot" />}
                />
              </div>
              {guest.k8sNode ? (
                <div
                  data-topology-row="k8s"
                  className="flex w-full items-center justify-between gap-2 border-t border-line/60 bg-panel-inset/60 px-3.5 py-1.5 text-xs sm:gap-3"
                >
                  <div className="grid min-w-0 flex-1 grid-cols-[2rem_2.75rem_minmax(0,1fr)] items-center gap-1.5 sm:grid-cols-[2.25rem_3.25rem_minmax(0,1fr)] sm:gap-2.5">
                    <span aria-hidden="true" />
                    <span className="inline-flex items-center justify-end gap-1 pr-1 text-muted">
                      <CornerDownRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <Boxes className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
                    </span>
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                      <Link
                        to={pathFor("/p/kubernetes?tab=nodes")}
                        className="truncate font-mono font-medium text-ink hover:text-accent hover:underline"
                        data-topology-name=""
                      >
                        {guest.k8sNode.name}
                      </Link>
                      <span className="hidden shrink-0 text-[11px] tabular-nums text-muted sm:inline">· {guest.k8sNode.pods}</span>
                    </span>
                  </div>
                  <TopologyMetricsColumns
                    cpu={guest.k8sNode.cpu}
                    mem={guest.k8sNode.mem}
                    cpuLabel={cpuLabel}
                    memLabel={memLabel}
                    statusNode={<Status value="healthy" variant="dot" label={readyLabel} />}
                  />
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

function categoryLabel(
  cat: (typeof CATEGORIES)[number],
  locale: "en" | "zh",
  allLabel: string,
): string {
  if (cat === "All") return allLabel
  return CATEGORY_LABELS[cat][locale]
}

function matchesServiceFilter(
  item: ServiceEntry,
  category: string,
  normalizedQuery: string,
  locale: "en" | "zh",
): boolean {
  if (category !== "All" && item.category !== category) return false
  if (!normalizedQuery) return true
  const localizedCat = CATEGORY_LABELS[item.category][locale].toLowerCase()
  return (
    item.name.toLowerCase().includes(normalizedQuery)
    || item.category.toLowerCase().includes(normalizedQuery)
    || localizedCat.includes(normalizedQuery)
  )
}

function ServiceCatalogCard({
  locale,
  copy,
}: {
  locale: "en" | "zh"
  copy: (typeof TEXT)["en"] | (typeof TEXT)["zh"]
}) {
  const [query, setQuery] = useState("")
  const [category, setCategory] = useState<string>("All")

  const filteredServices = useMemo(() => {
    const q = query.trim().toLowerCase()
    return SERVICES.filter((item) => matchesServiceFilter(item, category, q, locale))
  }, [category, locale, query])

  return (
    <Card>
      <CardHeader className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-ink">{copy.catalog}</h2>
          <div className="flex items-center gap-1.5 rounded-md border border-line bg-panel-inset px-2 py-1">
            <Search className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={copy.searchPlaceholder}
              aria-label={copy.searchAria}
              className="w-32 bg-transparent text-xs text-ink placeholder:text-muted focus:outline-none"
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded-md border px-2 py-0.5 text-xs font-medium transition-colors ${
                category === cat
                  ? "border-accent/40 bg-accent-soft text-accent"
                  : "border-line bg-panel-inset text-muted hover:text-ink"
              }`}
            >
              {categoryLabel(cat, locale, copy.all)}
            </button>
          ))}
        </div>
      </CardHeader>
      <CardContent className="divide-y divide-line p-0">
        {filteredServices.map((svc) => (
          <div key={svc.id} className="flex items-center justify-between gap-2.5 px-4 py-2.5 sm:gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <span className="truncate text-xs font-semibold text-ink">{svc.name}</span>
                <Badge>{CATEGORY_LABELS[svc.category][locale]}</Badge>
                <Status value={svc.status} />
              </div>
              <p className="mt-0.5 truncate text-xs text-muted">{locale === "zh" ? svc.detailZh : svc.detail}</p>
            </div>
            <a
              href={svc.href}
              target="_blank"
              rel="noreferrer"
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-line bg-panel-inset px-2 py-1 text-[11px] font-medium text-ink transition-colors hover:border-accent/50 hover:text-accent sm:px-2.5 sm:text-xs"
            >
              {locale === "zh" ? svc.actionLabelZh : svc.actionLabel}
              <ExternalLink className="h-3 w-3 shrink-0 text-muted" aria-hidden="true" />
            </a>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

export function DemoInfraOverviewWorkspace() {
  const { locale, pathFor } = useLocale()
  const copy = TEXT[locale]
  const [tick, setTick] = useState(0)

  return (
    <div className="space-y-4">
      <PageHeader
        title={copy.title}
        meta={
          <>
            <Status value="degraded" label={copy.attentionHeader} />
            {tick > 0 ? <span>{copy.refreshed}</span> : null}
          </>
        }
        actions={
          <Button variant="secondary" size="small" onClick={() => setTick((n) => n + 1)}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {copy.refresh}
          </Button>
        }
      />

      <AttentionStrip locale={locale} copy={copy} pathFor={pathFor} />

      <StatGrid>
        <StatTile label="PVE CPU" value="18%" detail="3/3 VM · 2/2 LXC" />
        <StatTile label={copy.pveMem} value="41%" detail="pve-prod-01" />
        <Link
          to={pathFor("/p/kubernetes")}
          className="group flex min-w-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <StatTile
            label={copy.k8sPods}
            value={copy.k8sValue}
            detail={copy.k8sDetail}
            meta={<ArrowRight className="h-3.5 w-3.5 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-accent" aria-hidden="true" />}
            className="w-full transition-colors group-hover:border-accent/50"
          />
        </Link>
        <StatTile label={copy.gitops} value="7 / 8" detail={copy.gitopsDetail} tone="warning" />
        <Link
          to={pathFor("/p/observability?tab=alerts")}
          className="group flex min-w-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <StatTile
            label={copy.alerts}
            value="1"
            detail={copy.alertsDetail}
            tone="warning"
            meta={<ArrowRight className="h-3.5 w-3.5 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-accent" aria-hidden="true" />}
            className="w-full transition-colors group-hover:border-accent/50"
          />
        </Link>
      </StatGrid>

      <DomainSummaryRow locale={locale} title={copy.domainsTitle} inspectLabel={copy.openWorkspace} pathFor={pathFor} />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <TopologyCard
          title={copy.topology}
          cpuLabel={copy.hostCpu}
          memLabel={copy.hostMem}
          guestsWord={copy.guestsWord}
          readyLabel={copy.ready}
          pathFor={pathFor}
        />
        <ServiceCatalogCard locale={locale} copy={copy} />
      </div>
    </div>
  )
}
