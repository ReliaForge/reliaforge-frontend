import { RefreshCw } from "lucide-react"
import { useState } from "react"
import type { DataTableColumn } from "@reliaforge/plugin-sdk"
import { PageHeader } from "@/components/common/PageHeader"
import { DataTable } from "@/components/ops/DataTable"
import { Sheet } from "@/components/ops/Sheet"
import { Sparkline } from "@/components/ops/Sparkline"
import { StatGrid, StatTile } from "@/components/ops/StatGrid"
import { Status } from "@/components/ops/Status"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useLocale } from "@/i18n/useLocale"

type EdgeTab = "endpoints" | "certs" | "dns"

interface DemoEndpointTarget {
  id: string
  target: string
  protocol: "HTTPS" | "TCP"
  result: string
  latencyMs: number
  status: "healthy" | "degraded"
  latencySeries: number[]
}

interface DemoTlsCert {
  domain: string
  daysRemaining: number
  status: "healthy" | "warning"
  issuer: string
  subject: string
  sans: string[]
  notAfter: string
}

interface DemoDnsCheck {
  id: string
  query: string
  recordType: "A" | "CNAME"
  resolver: string
  answer: string
  status: "healthy"
  latencyMs: number
}

const ENDPOINTS: DemoEndpointTarget[] = [
  {
    id: "api",
    target: "https://api.example.com/healthz",
    protocol: "HTTPS",
    result: "200",
    latencyMs: 18,
    status: "healthy",
    latencySeries: [19, 17, 18, 21, 18, 17, 18],
  },
  {
    id: "console",
    target: "https://console.example.com",
    protocol: "HTTPS",
    result: "200",
    latencyMs: 24,
    status: "healthy",
    latencySeries: [26, 25, 23, 24, 25, 24, 24],
  },
  {
    id: "registry",
    target: "https://registry.example.com/v2/",
    protocol: "HTTPS",
    result: "200",
    latencyMs: 31,
    status: "healthy",
    latencySeries: [34, 30, 32, 29, 31, 33, 31],
  },
  {
    id: "db-proxy",
    target: "tcp://db-proxy.example.com:5432",
    protocol: "TCP",
    result: "open",
    latencyMs: 4,
    status: "healthy",
    latencySeries: [5, 4, 4, 5, 4, 4, 4],
  },
  {
    id: "webhook",
    target: "https://webhook.example.com/ping",
    protocol: "HTTPS",
    result: "502",
    latencyMs: 148,
    status: "degraded",
    latencySeries: [44, 52, 88, 128, 152, 140, 148],
  },
]

const TLS_CERTS: DemoTlsCert[] = [
  {
    domain: "api.example.com",
    daysRemaining: 14,
    status: "warning",
    issuer: "Let's Encrypt R11",
    subject: "CN=api.example.com",
    sans: ["api.example.com", "api-v2.example.com"],
    notAfter: "2026-12-13T00:00:00Z",
  },
  {
    domain: "console.example.com",
    daysRemaining: 68,
    status: "healthy",
    issuer: "Let's Encrypt R11",
    subject: "CN=console.example.com",
    sans: ["console.example.com"],
    notAfter: "2027-02-05T00:00:00Z",
  },
  {
    domain: "docs.example.com",
    daysRemaining: 74,
    status: "healthy",
    issuer: "Let's Encrypt R11",
    subject: "CN=docs.example.com",
    sans: ["docs.example.com", "www.docs.example.com"],
    notAfter: "2027-02-11T00:00:00Z",
  },
  {
    domain: "registry.example.com",
    daysRemaining: 51,
    status: "healthy",
    issuer: "Let's Encrypt R11",
    subject: "CN=registry.example.com",
    sans: ["registry.example.com"],
    notAfter: "2027-01-19T00:00:00Z",
  },
]

const DNS_CHECKS: DemoDnsCheck[] = [
  {
    id: "dns-api",
    query: "api.example.com",
    recordType: "A",
    resolver: "198.51.100.53",
    answer: "203.0.113.10",
    status: "healthy",
    latencyMs: 6,
  },
  {
    id: "dns-console",
    query: "console.example.com",
    recordType: "CNAME",
    resolver: "198.51.100.53",
    answer: "edge.example.com",
    status: "healthy",
    latencyMs: 5,
  },
  {
    id: "dns-registry",
    query: "registry.example.com",
    recordType: "A",
    resolver: "203.0.113.53",
    answer: "203.0.113.20",
    status: "healthy",
    latencyMs: 8,
  },
]

const TEXT = {
  en: {
    title: "Edge Health",
    probeNow: "Probe Now",
    probedInitial: "Last probed 42s ago",
    probedJustNow: "Last probed just now",
    endpointsHealthyMeta: "4 healthy · 1 degraded",
    expiringMeta: "1 TLS expiring",
    statEndpoints: "Endpoints",
    statTlsCerts: "TLS Certs",
    statExpiringSoon: "Expiring Soon",
    statDnsChecks: "DNS Checks",
    tabEndpoints: "Endpoints",
    tabCerts: "TLS Certificates",
    tabDns: "DNS Checks",
    colTarget: "Target",
    colProtocol: "Type",
    colResult: "Result",
    colLatency: "Latency",
    colTrend: "Latency Curve",
    colStatus: "Status",
    colDomain: "Domain",
    colIssuer: "Issuer",
    colExpiresIn: "Remaining",
    colNotAfter: "Not After",
    colQuery: "Query",
    colRecord: "Record",
    colResolver: "Resolver",
    colAnswer: "Answer",
    expiringSoon: "Expiring soon",
    searchEndpoints: "Search targets, status...",
    searchCerts: "Search domains, issuer...",
    searchDns: "Search hostnames, resolvers, answers...",
    certDetailTitle: "TLS Certificate Details",
    fieldSubject: "Subject",
    fieldIssuer: "Issuer",
    fieldSans: "SANs",
    fieldNotAfter: "Not After",
    fieldDaysRemaining: "Days Remaining",
    daysUnit: "days",
  },
  zh: {
    title: "边缘拨测",
    probeNow: "立即拨测",
    probedInitial: "42 秒前拨测",
    probedJustNow: "刚刚完成拨测",
    endpointsHealthyMeta: "4 正常 · 1 降级",
    expiringMeta: "1 个证书即将过期",
    statEndpoints: "拨测端点",
    statTlsCerts: "TLS 证书",
    statExpiringSoon: "即将过期",
    statDnsChecks: "DNS 检查",
    tabEndpoints: "端点拨测",
    tabCerts: "TLS 证书",
    tabDns: "DNS 检查",
    colTarget: "目标地址",
    colProtocol: "协议",
    colResult: "响应",
    colLatency: "延迟",
    colTrend: "延迟曲线",
    colStatus: "状态",
    colDomain: "域名",
    colIssuer: "签发机构",
    colExpiresIn: "剩余有效期",
    colNotAfter: "到期时间",
    colQuery: "查询域名",
    colRecord: "记录类型",
    colResolver: "解析服务器",
    colAnswer: "解析结果",
    expiringSoon: "即将过期",
    searchEndpoints: "搜索端点或状态...",
    searchCerts: "搜索域名或签发机构...",
    searchDns: "搜索域名、解析服务器或结果...",
    certDetailTitle: "TLS 证书详情",
    fieldSubject: "证书主体",
    fieldIssuer: "签发机构",
    fieldSans: "备用名称 (SANs)",
    fieldNotAfter: "到期时间",
    fieldDaysRemaining: "剩余天数",
    daysUnit: "天",
  },
} as const

type EdgeCopy = (typeof TEXT)["en"] | (typeof TEXT)["zh"]

function buildEndpointColumns(copy: EdgeCopy): DataTableColumn<DemoEndpointTarget>[] {
  return [
    {
      id: "target",
      header: copy.colTarget,
      accessor: (row) => row.target,
      cell: (row) => <span className="font-mono text-xs font-medium text-ink">{row.target}</span>,
    },
    {
      id: "protocol",
      header: copy.colProtocol,
      accessor: (row) => row.protocol,
      nowrap: true,
      cell: (row) => <Badge className="font-mono">{row.protocol}</Badge>,
    },
    {
      id: "result",
      header: copy.colResult,
      accessor: (row) => row.result,
      nowrap: true,
      cell: (row) => (
        <Badge tone={row.status === "healthy" ? "success" : "warning"} className="font-mono">
          {row.result}
        </Badge>
      ),
    },
    {
      id: "latency",
      header: copy.colLatency,
      accessor: (row) => row.latencyMs,
      numeric: true,
      nowrap: true,
      cell: (row) => <span className="font-mono text-xs text-ink">{row.latencyMs}ms</span>,
    },
    {
      id: "trend",
      header: copy.colTrend,
      hideBelow: "md",
      cell: (row) => (
        <Sparkline
          values={row.latencySeries}
          color={row.status === "healthy" ? "accent" : "warning"}
          label={`${row.target} latency`}
        />
      ),
    },
    {
      id: "status",
      header: copy.colStatus,
      accessor: (row) => row.status,
      nowrap: true,
      cell: (row) => <Status value={row.status} />,
    },
  ]
}

function buildCertColumns(copy: EdgeCopy): DataTableColumn<DemoTlsCert>[] {
  return [
    {
      id: "domain",
      header: copy.colDomain,
      accessor: (row) => row.domain,
      cell: (row) => <span className="font-mono text-xs font-semibold text-ink">{row.domain}</span>,
    },
    {
      id: "issuer",
      header: copy.colIssuer,
      accessor: (row) => row.issuer,
      hideBelow: "md",
      cell: (row) => <span className="text-xs text-muted">{row.issuer}</span>,
    },
    {
      id: "daysRemaining",
      header: copy.colExpiresIn,
      accessor: (row) => row.daysRemaining,
      numeric: true,
      nowrap: true,
      cell: (row) => <Badge tone={row.status === "warning" ? "warning" : "neutral"} className="font-mono">{row.daysRemaining}d</Badge>,
    },
    {
      id: "notAfter",
      header: copy.colNotAfter,
      accessor: (row) => row.notAfter,
      hideBelow: "lg",
      nowrap: true,
      cell: (row) => <span className="font-mono text-xs text-muted">{row.notAfter.slice(0, 10)}</span>,
    },
    {
      id: "status",
      header: copy.colStatus,
      accessor: (row) => row.status,
      nowrap: true,
      cell: (row) => (
        <Status value={row.status} label={row.status === "warning" ? copy.expiringSoon : undefined} />
      ),
    },
  ]
}

function buildDnsColumns(copy: EdgeCopy): DataTableColumn<DemoDnsCheck>[] {
  return [
    {
      id: "query",
      header: copy.colQuery,
      accessor: (row) => row.query,
      cell: (row) => <span className="font-mono text-xs font-semibold text-ink">{row.query}</span>,
    },
    {
      id: "recordType",
      header: copy.colRecord,
      accessor: (row) => row.recordType,
      nowrap: true,
      cell: (row) => <Badge className="font-mono">{row.recordType}</Badge>,
    },
    {
      id: "resolver",
      header: copy.colResolver,
      accessor: (row) => row.resolver,
      nowrap: true,
      cell: (row) => <span className="font-mono text-xs text-muted">{row.resolver}</span>,
    },
    {
      id: "answer",
      header: copy.colAnswer,
      accessor: (row) => row.answer,
      nowrap: true,
      cell: (row) => <span className="font-mono text-xs text-ink">{row.answer}</span>,
    },
    {
      id: "latencyMs",
      header: copy.colLatency,
      accessor: (row) => row.latencyMs,
      numeric: true,
      hideBelow: "sm",
      nowrap: true,
      cell: (row) => <span className="font-mono text-xs text-muted">{row.latencyMs}ms</span>,
    },
    {
      id: "status",
      header: copy.colStatus,
      accessor: (row) => row.status,
      nowrap: true,
      cell: (row) => <Status value={row.status} />,
    },
  ]
}

function CertDetailBody({ cert, copy }: { cert: DemoTlsCert; copy: EdgeCopy }) {
  return (
    <div className="space-y-4 text-xs">
      <dl className="divide-y divide-line rounded-lg border border-line bg-panel-inset">
        <div className="flex items-center justify-between gap-4 px-4 py-3">
          <dt className="text-muted">{copy.fieldIssuer}</dt>
          <dd className="font-medium text-ink">{cert.issuer}</dd>
        </div>
        <div className="flex items-center justify-between gap-4 px-4 py-3">
          <dt className="text-muted">{copy.fieldSubject}</dt>
          <dd className="font-mono text-ink">{cert.subject}</dd>
        </div>
        <div className="flex items-center justify-between gap-4 px-4 py-3">
          <dt className="text-muted">{copy.fieldNotAfter}</dt>
          <dd className="font-mono text-ink">{cert.notAfter}</dd>
        </div>
        <div className="flex items-center justify-between gap-4 px-4 py-3">
          <dt className="text-muted">{copy.fieldDaysRemaining}</dt>
          <dd>
            <Badge tone={cert.status === "warning" ? "warning" : "success"} className="font-mono">
              {cert.daysRemaining} {copy.daysUnit}
            </Badge>
          </dd>
        </div>
      </dl>
      <div className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">{copy.fieldSans}</h3>
        <div className="flex flex-wrap gap-1.5">
          {cert.sans.map((san) => (
            <Badge key={san} className="font-mono">{san}</Badge>
          ))}
        </div>
      </div>
    </div>
  )
}

function EdgeTabBody({
  tab,
  copy,
  onSelectCert,
}: {
  tab: EdgeTab
  copy: EdgeCopy
  onSelectCert: (cert: DemoTlsCert) => void
}) {
  if (tab === "endpoints") {
    return (
      <DataTable
        columns={buildEndpointColumns(copy)}
        rows={ENDPOINTS}
        rowKey={(row) => row.id}
        searchable
        searchPlaceholder={copy.searchEndpoints}
      />
    )
  }
  if (tab === "certs") {
    return (
      <DataTable
        columns={buildCertColumns(copy)}
        rows={TLS_CERTS}
        rowKey={(row) => row.domain}
        searchable
        searchPlaceholder={copy.searchCerts}
        onRowClick={onSelectCert}
      />
    )
  }
  return (
    <DataTable
      columns={buildDnsColumns(copy)}
      rows={DNS_CHECKS}
      rowKey={(row) => row.id}
      searchable
      searchPlaceholder={copy.searchDns}
    />
  )
}

export function DemoEdgeHealthWorkspace() {
  const { locale } = useLocale()
  const copy = TEXT[locale]
  const [tab, setTab] = useState<EdgeTab>("endpoints")
  const [probeCount, setProbeCount] = useState(0)
  const [selectedCert, setSelectedCert] = useState<DemoTlsCert | null>(null)

  const tabs: Array<[EdgeTab, string]> = [
    ["endpoints", copy.tabEndpoints],
    ["certs", copy.tabCerts],
    ["dns", copy.tabDns],
  ]

  return (
    <div className="space-y-4">
      <PageHeader
        title={copy.title}
        meta={
          <>
            <Status value="degraded" label={copy.endpointsHealthyMeta} />
            <Status value="warning" label={copy.expiringMeta} />
            <span>{probeCount > 0 ? copy.probedJustNow : copy.probedInitial}</span>
          </>
        }
        actions={
          <Button type="button" variant="secondary" size="small" onClick={() => setProbeCount((count) => count + 1)}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {copy.probeNow}
          </Button>
        }
      />

      <StatGrid>
        <StatTile label={copy.statEndpoints} value="5 / 5" detail={copy.endpointsHealthyMeta} />
        <StatTile label={copy.statTlsCerts} value="4" detail="Let's Encrypt R11" />
        <StatTile label={copy.statExpiringSoon} value="1" tone="warning" detail="api.example.com (14d)" />
        <StatTile label={copy.statDnsChecks} value="3 / 3" tone="success" detail="198.51.100.53 · 203.0.113.53" />
      </StatGrid>

      <div className="flex flex-wrap gap-2 border-b border-line pb-2">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === id ? "bg-accent-soft text-accent" : "text-muted hover:text-ink"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <EdgeTabBody tab={tab} copy={copy} onSelectCert={setSelectedCert} />

      <Sheet
        open={selectedCert !== null}
        onClose={() => setSelectedCert(null)}
        title={selectedCert ? `${selectedCert.domain} · ${copy.certDetailTitle}` : ""}
        meta={selectedCert ? selectedCert.issuer : undefined}
        size="md"
      >
        {selectedCert ? <CertDetailBody cert={selectedCert} copy={copy} /> : null}
      </Sheet>
    </div>
  )
}
