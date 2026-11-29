import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bell,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  FileText,
  GitBranch,
  Layers,
  Play,
  Plus,
  Search,
  Server,
  ShieldAlert,
  Terminal,
  Webhook,
  X,
} from "lucide-react"
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react"
import { Link, useSearchParams } from "react-router-dom"
import type { DataTableColumn } from "@reliaforge/plugin-sdk"
import { PageHeader } from "@/components/common/PageHeader"
import { StatePanel } from "@/components/common/StatePanel"
import { DataTable } from "@/components/ops/DataTable"
import { Sheet } from "@/components/ops/Sheet"
import { Sparkline, type SparklineColor } from "@/components/ops/Sparkline"
import { StatGrid, StatTile } from "@/components/ops/StatGrid"
import { Status } from "@/components/ops/Status"
import { Badge, type BadgeProps } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import type { Translator } from "@/i18n/types"
import { useLocale } from "@/i18n/useLocale"

type ObsTab = "metrics" | "logs" | "service_map" | "traces" | "alerts"
type MetricRange = "15m" | "1h" | "6h" | "24h"
type DiagnosticId = "cpu_throttling" | "memory_working_set" | "disk_io_latency" | "network_errors"
type PromqlExploreMode = "range" | "instant"
type TargetFilter = "all" | "down" | "up"
type RuleFilter = "all" | "firing" | "pending" | "healthy" | "recording"
type SpanStatus = "ok" | "error" | "unset"

const REDACTED_VALUE = ["[", "REDACTED", "]"].join("")

interface DiagnosticSpec {
  id: DiagnosticId
  label: string
  labelZh: string
  status: "healthy" | "warning"
  color: SparklineColor
  promql: string
  valuesByRange: Record<MetricRange, { current: string; series: number[] }>
}

const DIAGNOSTIC_SPECS: DiagnosticSpec[] = [
  {
    id: "cpu_throttling",
    label: "CPU Throttling",
    labelZh: "CPU 限流",
    status: "healthy",
    color: "accent",
    promql: 'sum(rate(container_cpu_cfs_throttled_periods_total{namespace="payments"}[5m])) / sum(rate(container_cpu_cfs_periods_total[5m]))',
    valuesByRange: {
      "15m": { current: "1.2%", series: [1.0, 1.4, 1.1, 1.3, 1.5, 1.2, 1.2] },
      "1h": { current: "1.4%", series: [0.9, 1.1, 1.5, 1.8, 1.4, 1.3, 1.4] },
      "6h": { current: "1.8%", series: [1.2, 1.6, 2.3, 2.0, 1.7, 1.5, 1.8] },
      "24h": { current: "1.5%", series: [1.1, 1.4, 2.1, 1.9, 1.6, 1.4, 1.5] },
    },
  },
  {
    id: "memory_working_set",
    label: "Memory Working Set",
    labelZh: "内存工作集",
    status: "warning",
    color: "warning",
    promql: 'max(container_memory_working_set_bytes{namespace="checkout"} / container_spec_memory_limit_bytes{namespace="checkout"})',
    valuesByRange: {
      "15m": { current: "94.2%", series: [84, 88, 91, 96, 92, 93, 94] },
      "1h": { current: "94.2%", series: [78, 82, 89, 98, 91, 93, 94] },
      "6h": { current: "91.6%", series: [74, 79, 86, 95, 89, 90, 92] },
      "24h": { current: "89.4%", series: [70, 75, 82, 94, 88, 89, 89] },
    },
  },
  {
    id: "disk_io_latency",
    label: "Disk I/O Latency",
    labelZh: "磁盘 I/O 延迟",
    status: "healthy",
    color: "info",
    promql: "histogram_quantile(0.95, sum(rate(node_disk_io_time_seconds_total[5m])) by (le))",
    valuesByRange: {
      "15m": { current: "2.4 ms", series: [2.1, 2.3, 2.5, 2.2, 2.6, 2.4, 2.4] },
      "1h": { current: "2.6 ms", series: [2.0, 2.4, 2.9, 2.7, 2.5, 2.4, 2.6] },
      "6h": { current: "3.1 ms", series: [2.2, 2.8, 3.6, 3.4, 3.0, 2.9, 3.1] },
      "24h": { current: "2.8 ms", series: [2.1, 2.5, 3.4, 3.2, 2.9, 2.7, 2.8] },
    },
  },
  {
    id: "network_errors",
    label: "Network Errors",
    labelZh: "网络错包",
    status: "healthy",
    color: "success",
    promql: "sum(rate(node_network_receive_errs_total[5m]) + rate(node_network_transmit_errs_total[5m]))",
    valuesByRange: {
      "15m": { current: "0.00 /s", series: [0, 0, 0, 0, 0, 0, 0] },
      "1h": { current: "0.01 /s", series: [0, 0, 0.02, 0.01, 0, 0, 0.01] },
      "6h": { current: "0.01 /s", series: [0, 0.01, 0.03, 0.01, 0, 0.01, 0.01] },
      "24h": { current: "0.01 /s", series: [0, 0.02, 0.02, 0.01, 0, 0.01, 0.01] },
    },
  },
]

interface TopConsumerItem {
  rank: number
  namespace: string
  target: string
  displayValue: string
  barRatio: number
  tone: "accent" | "warning" | "danger"
}

const TOP_MEMORY_PODS: TopConsumerItem[] = [
  { rank: 1, namespace: "checkout", target: "checkout-worker-6d81a-9q2w", displayValue: "482.0 MiB", barRatio: 0.94, tone: "danger" },
  { rank: 2, namespace: "payments", target: "payments-api-7f9b4c-x2k9", displayValue: "368.5 MiB", barRatio: 0.76, tone: "accent" },
  { rank: 3, namespace: "monitoring", target: "prometheus-k8s-0", displayValue: "312.0 MiB", barRatio: 0.65, tone: "accent" },
  { rank: 4, namespace: "argocd", target: "argocd-server-6b94c-7d2a", displayValue: "244.2 MiB", barRatio: 0.51, tone: "accent" },
]

const TOP_CPU_PODS: TopConsumerItem[] = [
  { rank: 1, namespace: "payments", target: "payments-api-7f9b4c-x2k9", displayValue: "412m", barRatio: 0.88, tone: "warning" },
  { rank: 2, namespace: "checkout", target: "checkout-worker-6d81a-9q2w", displayValue: "285m", barRatio: 0.69, tone: "accent" },
  { rank: 3, namespace: "payments", target: "ledger-sync-5c22e-7b1z", displayValue: "194m", barRatio: 0.47, tone: "accent" },
  { rank: 4, namespace: "platform", target: "ingress-gateway-88fa1-2v4r", displayValue: "162m", barRatio: 0.39, tone: "accent" },
]

const TOP_POD_RESTARTS: TopConsumerItem[] = [
  { rank: 1, namespace: "checkout", target: "checkout-worker-6d81a-9q2w", displayValue: "3", barRatio: 1.0, tone: "danger" },
  { rank: 2, namespace: "payments", target: "ledger-sync-5c22e-7b1z", displayValue: "1", barRatio: 0.33, tone: "warning" },
  { rank: 3, namespace: "monitoring", target: "alloy-ds-4k9p", displayValue: "1", barRatio: 0.33, tone: "warning" },
]

const TOP_FILESYSTEM_USAGE: TopConsumerItem[] = [
  { rank: 1, namespace: "k8s-node-01", target: "/var/lib/longhorn", displayValue: "74.2%", barRatio: 0.742, tone: "warning" },
  { rank: 2, namespace: "k8s-node-02", target: "/var/lib/longhorn", displayValue: "58.6%", barRatio: 0.586, tone: "accent" },
  { rank: 3, namespace: "k8s-node-01", target: "/", displayValue: "41.0%", barRatio: 0.41, tone: "accent" },
  { rank: 4, namespace: "k8s-node-02", target: "/", displayValue: "36.4%", barRatio: 0.364, tone: "accent" },
]

interface PromqlPreset {
  id: string
  label: string
  labelZh: string
  expr: string
}

const PROMQL_PRESETS: PromqlPreset[] = [
  {
    id: "cpu",
    label: "Pod CPU",
    labelZh: "Pod CPU",
    expr: 'sum by (pod) (rate(container_cpu_usage_seconds_total{namespace="payments"}[5m]))',
  },
  {
    id: "memory",
    label: "Pod Memory",
    labelZh: "Pod 内存",
    expr: 'sum by (pod) (container_memory_working_set_bytes{namespace="checkout"})',
  },
  {
    id: "http",
    label: "HTTP 5xx Rate",
    labelZh: "HTTP 5xx 速率",
    expr: 'sum by (service) (rate(http_requests_total{status=~"5.."}[5m]))',
  },
  {
    id: "restarts",
    label: "Pod Restarts",
    labelZh: "Pod 重启",
    expr: "sum by (pod) (increase(kube_pod_container_status_restarts_total[24h]))",
  },
]

interface PromqlSeriesData {
  id: string
  name: string
  labels: string
  unit: string
  color: string
  points: number[]
}

const SERIES_COLORS = [
  "rgb(var(--accent))",
  "rgb(var(--info))",
  "rgb(var(--warning))",
  "rgb(var(--danger))",
  "rgb(var(--success))",
] as const

const RANGE_SCALE: Record<MetricRange, { factor: number; labels: string[] }> = {
  "15m": { factor: 0.94, labels: ["07:00", "07:05", "07:10", "07:15"] },
  "1h": { factor: 1.0, labels: ["06:15", "06:35", "06:55", "07:15"] },
  "6h": { factor: 1.08, labels: ["01:15", "03:15", "05:15", "07:15"] },
  "24h": { factor: 1.14, labels: ["07:15 -1d", "15:15", "23:15", "07:15"] },
}

const KNOWN_SERIES_TEMPLATES: Record<string, Omit<PromqlSeriesData, "color">[]> = {
  cpu: [
    {
      id: "payments-api",
      name: 'pod="payments-api-7f9b4c-x2k9"',
      labels: 'namespace="payments", pod="payments-api-7f9b4c-x2k9"',
      unit: "cores",
      points: [0.34, 0.38, 0.41, 0.39, 0.44, 0.42, 0.4, 0.41],
    },
    {
      id: "ledger-sync",
      name: 'pod="ledger-sync-5c22e-7b1z"',
      labels: 'namespace="payments", pod="ledger-sync-5c22e-7b1z"',
      unit: "cores",
      points: [0.16, 0.18, 0.17, 0.21, 0.19, 0.22, 0.2, 0.19],
    },
    {
      id: "checkout-worker",
      name: 'pod="checkout-worker-6d81a-9q2w"',
      labels: 'namespace="checkout", pod="checkout-worker-6d81a-9q2w"',
      unit: "cores",
      points: [0.22, 0.25, 0.27, 0.31, 0.29, 0.28, 0.26, 0.29],
    },
  ],
  memory: [
    {
      id: "checkout-mem",
      name: 'pod="checkout-worker-6d81a-9q2w"',
      labels: 'namespace="checkout", pod="checkout-worker-6d81a-9q2w"',
      unit: "MiB",
      points: [360, 392, 418, 456, 498, 442, 468, 482],
    },
    {
      id: "payments-mem",
      name: 'pod="payments-api-7f9b4c-x2k9"',
      labels: 'namespace="payments", pod="payments-api-7f9b4c-x2k9"',
      unit: "MiB",
      points: [328, 336, 344, 352, 360, 358, 364, 368.5],
    },
  ],
  http: [
    {
      id: "checkout-5xx",
      name: 'service="checkout-worker"',
      labels: 'service="checkout-worker", status="503"',
      unit: "req/s",
      points: [0.01, 0.02, 0.05, 0.18, 0.24, 0.09, 0.04, 0.02],
    },
    {
      id: "payments-5xx",
      name: 'service="payments-api"',
      labels: 'service="payments-api", status="500"',
      unit: "req/s",
      points: [0.0, 0.01, 0.01, 0.02, 0.01, 0.01, 0.0, 0.01],
    },
    {
      id: "ingress-5xx",
      name: 'service="ingress-gateway"',
      labels: 'service="ingress-gateway", status="502"',
      unit: "req/s",
      points: [0.0, 0.0, 0.02, 0.04, 0.03, 0.01, 0.01, 0.0],
    },
  ],
  restarts: [
    {
      id: "checkout-restarts",
      name: 'pod="checkout-worker-6d81a-9q2w"',
      labels: 'namespace="checkout", pod="checkout-worker-6d81a-9q2w"',
      unit: "",
      points: [0, 0, 1, 2, 2, 3, 3, 3],
    },
    {
      id: "ledger-restarts",
      name: 'pod="ledger-sync-5c22e-7b1z"',
      labels: 'namespace="payments", pod="ledger-sync-5c22e-7b1z"',
      unit: "",
      points: [0, 0, 0, 0, 1, 1, 1, 1],
    },
  ],
  node: [
    {
      id: "node-01-fs",
      name: 'instance="k8s-node-01"',
      labels: 'instance="k8s-node-01", mountpoint="/var/lib/longhorn"',
      unit: "%",
      points: [71.8, 72.1, 72.6, 73.0, 73.4, 73.8, 74.0, 74.2],
    },
    {
      id: "node-02-fs",
      name: 'instance="k8s-node-02"',
      labels: 'instance="k8s-node-02", mountpoint="/var/lib/longhorn"',
      unit: "%",
      points: [56.9, 57.2, 57.5, 57.8, 58.0, 58.2, 58.4, 58.6],
    },
  ],
}

interface ScrapeTargetItem {
  id: string
  job: string
  instance: string
  endpoint: string
  state: "up" | "down"
  scrapeMs: number | null
  lastError: string
}

const SCRAPE_TARGETS: ScrapeTargetItem[] = [
  { id: "t1", job: "metrics-relay", instance: "203.0.113.19:9102", endpoint: "https://metrics-relay.monitoring.example.com:9102/metrics", state: "down", scrapeMs: 5001.2, lastError: "context deadline exceeded" },
  { id: "t2", job: "kube-state-metrics", instance: "203.0.113.11:8080", endpoint: "https://kube-state-metrics.monitoring.example.com:8080/metrics", state: "up", scrapeMs: 18.4, lastError: "" },
  { id: "t3", job: "node-exporter", instance: "203.0.113.12:9100", endpoint: "https://node-01.monitoring.example.com:9100/metrics", state: "up", scrapeMs: 9.8, lastError: "" },
  { id: "t4", job: "node-exporter", instance: "203.0.113.13:9100", endpoint: "https://node-02.monitoring.example.com:9100/metrics", state: "up", scrapeMs: 11.2, lastError: "" },
  { id: "t5", job: "envoy-gateway", instance: "198.51.100.21:9901", endpoint: "https://ingress-gateway.platform.example.com:9901/stats/prometheus", state: "up", scrapeMs: 14.6, lastError: "" },
  { id: "t6", job: "tempo", instance: "198.51.100.31:3200", endpoint: "https://tempo.monitoring.example.com:3200/metrics", state: "up", scrapeMs: 7.5, lastError: "" },
  { id: "t7", job: "loki", instance: "198.51.100.32:3100", endpoint: "https://loki.monitoring.example.com:3100/metrics", state: "up", scrapeMs: 12.1, lastError: "" },
  { id: "t8", job: "payments-api", instance: "198.51.100.41:8080", endpoint: "https://payments-api.payments.example.com:8080/metrics", state: "up", scrapeMs: 6.4, lastError: "" },
]

interface LogHistogramBucket {
  id: string
  label: string
  error: number
  warn: number
  info: number
}

const LOG_BUCKETS: LogHistogramBucket[] = [
  { id: "07:03", label: "07:03", error: 0, warn: 2, info: 140 },
  { id: "07:04", label: "07:04", error: 0, warn: 1, info: 158 },
  { id: "07:05", label: "07:05", error: 1, warn: 3, info: 162 },
  { id: "07:06", label: "07:06", error: 0, warn: 2, info: 149 },
  { id: "07:07", label: "07:07", error: 0, warn: 4, info: 175 },
  { id: "07:08", label: "07:08", error: 6, warn: 14, info: 190 },
  { id: "07:09", label: "07:09", error: 4, warn: 12, info: 204 },
  { id: "07:10", label: "07:10", error: 2, warn: 6, info: 184 },
  { id: "07:11", label: "07:11", error: 0, warn: 3, info: 171 },
  { id: "07:12", label: "07:12", error: 1, warn: 5, info: 188 },
  { id: "07:13", label: "07:13", error: 3, warn: 8, info: 212 },
  { id: "07:14", label: "07:14", error: 1, warn: 4, info: 226 },
]

interface StructuredLogEntry {
  id: string
  bucketId: string
  timestamp: string
  displayTime: string
  level: "ERROR" | "WARN" | "INFO"
  namespace: string
  app: string
  pod: string
  container: string
  message: string
  traceId?: string
  fields: Record<string, string>
}

const TRACE_OOM_ID = "7b3f9a1c4e2d8051a6c3e91f4b7d2081"
const TRACE_CHARGES_ID = "3a9d1e7f2b4c6082d5e1a8f3c9b74120"
const TRACE_REFUND_ID = "9c4e2b8a1f7d5034e6a2c8d1b5f93042"
const TRACE_HYDRATE_ID = "5d8b3f1a6e9c4075b2d7f4e8a1c65093"

const DEMO_LOGS: StructuredLogEntry[] = [
  {
    id: "log-1",
    bucketId: "07:14",
    timestamp: "2026-11-28T07:14:06Z",
    displayTime: "07:14:06",
    level: "INFO",
    namespace: "payments",
    app: "payments-api",
    pod: "payments-api-7f9b4c-x2k9",
    container: "payments-api",
    message: "ledger.sync batch=4821 committed=true duration_ms=9.4",
    traceId: TRACE_CHARGES_ID,
    fields: { event: "ledger.sync", batch: "4821", committed: "true", duration_ms: "9.4" },
  },
  {
    id: "log-2",
    bucketId: "07:14",
    timestamp: "2026-11-28T07:14:05Z",
    displayTime: "07:14:05",
    level: "INFO",
    namespace: "platform",
    app: "ingress-gateway",
    pod: "ingress-gateway-88fa1-2v4r",
    container: "envoy",
    message: "upstream=payments-api tls=1.3 status=200 duration_ms=38.2",
    traceId: TRACE_CHARGES_ID,
    fields: { upstream: "payments-api", tls: "1.3", status_code: "200", duration_ms: "38.2" },
  },
  {
    id: "log-3",
    bucketId: "07:14",
    timestamp: "2026-11-28T07:14:03Z",
    displayTime: "07:14:03",
    level: "INFO",
    namespace: "payments",
    app: "payments-api",
    pod: "payments-api-7f9b4c-x2k9",
    container: "payments-api",
    message: '{"method":"POST","route":"/v1/charges","status_code":200,"duration_ms":11.4}',
    traceId: TRACE_CHARGES_ID,
    fields: { method: "POST", route: "/v1/charges", status_code: "200", duration_ms: "11.4" },
  },
  {
    id: "log-4",
    bucketId: "07:13",
    timestamp: "2026-11-28T07:13:58Z",
    displayTime: "07:13:58",
    level: "WARN",
    namespace: "checkout",
    app: "checkout-worker",
    pod: "checkout-worker-6d81a-9q2w",
    container: "worker",
    message: "retry queue depth=4 backoff_ms=250 status=503",
    traceId: TRACE_OOM_ID,
    fields: { queue_depth: "4", backoff_ms: "250", status_code: "503", reason: "worker_restarting" },
  },
  {
    id: "log-5",
    bucketId: "07:13",
    timestamp: "2026-11-28T07:13:55Z",
    displayTime: "07:13:55",
    level: "ERROR",
    namespace: "checkout",
    app: "checkout-worker",
    pod: "checkout-worker-6d81a-9q2w",
    container: "worker",
    message: '{"event":"checkout.confirm.failed","status_code":503,"reason":"OOMKilled","exit_code":137}',
    traceId: TRACE_OOM_ID,
    fields: { event: "checkout.confirm.failed", status_code: "503", reason: "OOMKilled", exit_code: "137" },
  },
  {
    id: "log-6",
    bucketId: "07:13",
    timestamp: "2026-11-28T07:13:55Z",
    displayTime: "07:13:55",
    level: "ERROR",
    namespace: "platform",
    app: "ingress-gateway",
    pod: "ingress-gateway-88fa1-2v4r",
    container: "envoy",
    message: "POST /v1/checkout/confirm upstream=checkout-worker status=503 duration_ms=246.4",
    traceId: TRACE_OOM_ID,
    fields: { method: "POST", route: "/v1/checkout/confirm", upstream: "checkout-worker", status_code: "503" },
  },
  {
    id: "log-7",
    bucketId: "07:13",
    timestamp: "2026-11-28T07:13:54Z",
    displayTime: "07:13:54",
    level: "INFO",
    namespace: "payments",
    app: "payments-api",
    pod: "payments-api-7f9b4c-x2k9",
    container: "payments-api",
    message: "checkout.authorize reserved=true amount_cents=12900 duration_ms=24.1",
    traceId: TRACE_OOM_ID,
    fields: { event: "checkout.authorize", reserved: "true", amount_cents: "12900", duration_ms: "24.1" },
  },
  {
    id: "log-8",
    bucketId: "07:13",
    timestamp: "2026-11-28T07:13:54Z",
    displayTime: "07:13:54",
    level: "INFO",
    namespace: "payments",
    app: "ledger-sync",
    pod: "ledger-sync-5c22e-7b1z",
    container: "ledger-sync",
    message: "ledger.hold.compensate order_id=ord-88421 status=rolled_back",
    traceId: TRACE_OOM_ID,
    fields: { event: "ledger.hold.compensate", order_id: "ord-88421", status: "rolled_back" },
  },
  {
    id: "log-9",
    bucketId: "07:13",
    timestamp: "2026-11-28T07:13:51Z",
    displayTime: "07:13:51",
    level: "INFO",
    namespace: "monitoring",
    app: "grafana",
    pod: "grafana-55c1d-k8n3",
    container: "grafana",
    message: "dashboard.query uid=cluster-overview ms=18",
    fields: { event: "dashboard.query", uid: "cluster-overview", duration_ms: "18" },
  },
  {
    id: "log-10",
    bucketId: "07:12",
    timestamp: "2026-11-28T07:12:40Z",
    displayTime: "07:12:40",
    level: "INFO",
    namespace: "payments",
    app: "payments-api",
    pod: "payments-api-7f9b4c-x2k9",
    container: "payments-api",
    message: "POST /v1/refunds status=200 duration_ms=24.8",
    traceId: TRACE_REFUND_ID,
    fields: { method: "POST", route: "/v1/refunds", status_code: "200", duration_ms: "24.8" },
  },
  {
    id: "log-11",
    bucketId: "07:08",
    timestamp: "2026-11-28T07:08:42Z",
    displayTime: "07:08:42",
    level: "ERROR",
    namespace: "checkout",
    app: "checkout-worker",
    pod: "checkout-worker-6d81a-9q2w",
    container: "worker",
    message: "jobs.hydrate_cart redis_pool_timeout ms=412.0 heap_mb=498 limit_mb=512",
    traceId: TRACE_HYDRATE_ID,
    fields: { job: "jobs.hydrate_cart", error: "redis_pool_timeout", heap_mb: "498", limit_mb: "512" },
  },
  {
    id: "log-12",
    bucketId: "07:08",
    timestamp: "2026-11-28T07:08:41Z",
    displayTime: "07:08:41",
    level: "WARN",
    namespace: "payments",
    app: "postgres-proxy",
    pod: "postgres-proxy-4f18c-3m9t",
    container: "pgbouncer",
    message: "pool_wait_ms=118.4 client=checkout-worker db=checkout_prod",
    traceId: TRACE_HYDRATE_ID,
    fields: { pool_wait_ms: "118.4", client: "checkout-worker", db: "checkout_prod" },
  },
]

interface DemoTraceSpan {
  spanId: string
  parentSpanId: string | null
  depth: number
  serviceName: string
  operationName: string
  startOffsetMs: number
  durationMs: number
  status: SpanStatus
  statusMessage: string
  k8sNamespace: string | null
  k8sPod: string | null
  attributes: Record<string, string>
}

interface DemoTrace {
  traceId: string
  rootService: string
  rootOperation: string
  startTime: string
  durationMs: number
  spanCount: number
  errorCount: number
  services: string[]
  spans: DemoTraceSpan[]
}

const DEMO_TRACES: DemoTrace[] = [
  {
    traceId: TRACE_OOM_ID,
    rootService: "ingress-gateway",
    rootOperation: "POST /v1/checkout/confirm",
    startTime: "07:13:55.120",
    durationMs: 246.4,
    spanCount: 5,
    errorCount: 1,
    services: ["ingress-gateway", "payments-api", "checkout-worker", "redis-cache", "ledger-sync"],
    spans: [
      {
        spanId: "a100000000000001",
        parentSpanId: null,
        depth: 0,
        serviceName: "ingress-gateway",
        operationName: "POST /v1/checkout/confirm",
        startOffsetMs: 0,
        durationMs: 246.4,
        status: "error",
        statusMessage: "upstream 503 Service Unavailable",
        k8sNamespace: "platform",
        k8sPod: "ingress-gateway-88fa1-2v4r",
        attributes: {
          "http.request.method": "POST",
          "url.path": "/v1/checkout/confirm",
          "http.response.status_code": "503",
          "http.authorization": REDACTED_VALUE,
          "k8s.namespace.name": "platform",
          "k8s.pod.name": "ingress-gateway-88fa1-2v4r",
        },
      },
      {
        spanId: "a100000000000002",
        parentSpanId: "a100000000000001",
        depth: 1,
        serviceName: "payments-api",
        operationName: "payments.AuthorizeHold",
        startOffsetMs: 6.2,
        durationMs: 24.1,
        status: "ok",
        statusMessage: "",
        k8sNamespace: "payments",
        k8sPod: "payments-api-7f9b4c-x2k9",
        attributes: {
          "rpc.system": "grpc",
          "rpc.method": "AuthorizeHold",
          "k8s.namespace.name": "payments",
          "k8s.pod.name": "payments-api-7f9b4c-x2k9",
        },
      },
      {
        spanId: "a100000000000003",
        parentSpanId: "a100000000000001",
        depth: 1,
        serviceName: "checkout-worker",
        operationName: "checkout.FinalizeOrder",
        startOffsetMs: 34.0,
        durationMs: 182.4,
        status: "error",
        statusMessage: "OOMKilled exitCode=137 while hydrating order items",
        k8sNamespace: "checkout",
        k8sPod: "checkout-worker-6d81a-9q2w",
        attributes: {
          "messaging.system": "nats",
          "checkout.order_id": "ord-88421",
          "container.exit_code": "137",
          "container.termination_reason": "OOMKilled",
          "k8s.namespace.name": "checkout",
          "k8s.pod.name": "checkout-worker-6d81a-9q2w",
        },
      },
      {
        spanId: "a100000000000004",
        parentSpanId: "a100000000000003",
        depth: 2,
        serviceName: "redis-cache",
        operationName: "MGET cart:88421",
        startOffsetMs: 42.5,
        durationMs: 68.0,
        status: "ok",
        statusMessage: "",
        k8sNamespace: "checkout",
        k8sPod: null,
        attributes: {
          "db.system": "redis",
          "db.operation": "MGET",
          "server.address": "redis-checkout.checkout.example.com",
        },
      },
      {
        spanId: "a100000000000005",
        parentSpanId: "a100000000000001",
        depth: 1,
        serviceName: "ledger-sync",
        operationName: "ledger.CompensateHold",
        startOffsetMs: 221.0,
        durationMs: 21.8,
        status: "ok",
        statusMessage: "",
        k8sNamespace: "payments",
        k8sPod: "ledger-sync-5c22e-7b1z",
        attributes: {
          "ledger.order_id": "ord-88421",
          "ledger.action": "compensate",
          "k8s.namespace.name": "payments",
          "k8s.pod.name": "ledger-sync-5c22e-7b1z",
        },
      },
    ],
  },
  {
    traceId: TRACE_CHARGES_ID,
    rootService: "ingress-gateway",
    rootOperation: "POST /v1/charges",
    startTime: "07:14:03.040",
    durationMs: 38.2,
    spanCount: 4,
    errorCount: 0,
    services: ["ingress-gateway", "payments-api", "postgres-proxy", "ledger-sync"],
    spans: [
      {
        spanId: "b200000000000001",
        parentSpanId: null,
        depth: 0,
        serviceName: "ingress-gateway",
        operationName: "POST /v1/charges",
        startOffsetMs: 0,
        durationMs: 38.2,
        status: "ok",
        statusMessage: "",
        k8sNamespace: "platform",
        k8sPod: "ingress-gateway-88fa1-2v4r",
        attributes: {
          "http.request.method": "POST",
          "url.path": "/v1/charges",
          "http.response.status_code": "200",
          "k8s.namespace.name": "platform",
          "k8s.pod.name": "ingress-gateway-88fa1-2v4r",
        },
      },
      {
        spanId: "b200000000000002",
        parentSpanId: "b200000000000001",
        depth: 1,
        serviceName: "payments-api",
        operationName: "charges.Create",
        startOffsetMs: 3.1,
        durationMs: 29.8,
        status: "ok",
        statusMessage: "",
        k8sNamespace: "payments",
        k8sPod: "payments-api-7f9b4c-x2k9",
        attributes: {
          "http.route": "/v1/charges",
          "k8s.namespace.name": "payments",
          "k8s.pod.name": "payments-api-7f9b4c-x2k9",
        },
      },
      {
        spanId: "b200000000000003",
        parentSpanId: "b200000000000002",
        depth: 2,
        serviceName: "postgres-proxy",
        operationName: "INSERT payments.charges",
        startOffsetMs: 7.4,
        durationMs: 11.4,
        status: "ok",
        statusMessage: "",
        k8sNamespace: "payments",
        k8sPod: "postgres-proxy-4f18c-3m9t",
        attributes: {
          "db.system": "postgresql",
          "db.name": "payments_prod",
          "k8s.namespace.name": "payments",
        },
      },
      {
        spanId: "b200000000000004",
        parentSpanId: "b200000000000002",
        depth: 2,
        serviceName: "ledger-sync",
        operationName: "ledger.CommitBatch",
        startOffsetMs: 21.0,
        durationMs: 9.4,
        status: "ok",
        statusMessage: "",
        k8sNamespace: "payments",
        k8sPod: "ledger-sync-5c22e-7b1z",
        attributes: {
          "ledger.batch": "4821",
          "k8s.namespace.name": "payments",
          "k8s.pod.name": "ledger-sync-5c22e-7b1z",
        },
      },
    ],
  },
  {
    traceId: TRACE_REFUND_ID,
    rootService: "payments-api",
    rootOperation: "POST /v1/refunds",
    startTime: "07:12:40.210",
    durationMs: 24.8,
    spanCount: 2,
    errorCount: 0,
    services: ["payments-api", "postgres-proxy"],
    spans: [
      {
        spanId: "c300000000000001",
        parentSpanId: null,
        depth: 0,
        serviceName: "payments-api",
        operationName: "POST /v1/refunds",
        startOffsetMs: 0,
        durationMs: 24.8,
        status: "ok",
        statusMessage: "",
        k8sNamespace: "payments",
        k8sPod: "payments-api-7f9b4c-x2k9",
        attributes: {
          "http.request.method": "POST",
          "http.response.status_code": "200",
          "k8s.pod.name": "payments-api-7f9b4c-x2k9",
        },
      },
      {
        spanId: "c300000000000002",
        parentSpanId: "c300000000000001",
        depth: 1,
        serviceName: "postgres-proxy",
        operationName: "UPDATE payments.refunds",
        startOffsetMs: 5.0,
        durationMs: 14.2,
        status: "ok",
        statusMessage: "",
        k8sNamespace: "payments",
        k8sPod: "postgres-proxy-4f18c-3m9t",
        attributes: {
          "db.system": "postgresql",
          "db.name": "payments_prod",
        },
      },
    ],
  },
  {
    traceId: TRACE_HYDRATE_ID,
    rootService: "checkout-worker",
    rootOperation: "jobs.hydrate_cart",
    startTime: "07:08:41.580",
    durationMs: 412.0,
    spanCount: 3,
    errorCount: 1,
    services: ["checkout-worker", "postgres-proxy", "redis-cache"],
    spans: [
      {
        spanId: "d400000000000001",
        parentSpanId: null,
        depth: 0,
        serviceName: "checkout-worker",
        operationName: "jobs.hydrate_cart",
        startOffsetMs: 0,
        durationMs: 412.0,
        status: "error",
        statusMessage: "redis pool timeout after 250ms",
        k8sNamespace: "checkout",
        k8sPod: "checkout-worker-6d81a-9q2w",
        attributes: {
          "job.name": "jobs.hydrate_cart",
          "memory.heap_mb": "498",
          "k8s.namespace.name": "checkout",
          "k8s.pod.name": "checkout-worker-6d81a-9q2w",
        },
      },
      {
        spanId: "d400000000000002",
        parentSpanId: "d400000000000001",
        depth: 1,
        serviceName: "postgres-proxy",
        operationName: "SELECT checkout.carts",
        startOffsetMs: 14.0,
        durationMs: 118.4,
        status: "ok",
        statusMessage: "",
        k8sNamespace: "payments",
        k8sPod: "postgres-proxy-4f18c-3m9t",
        attributes: {
          "db.system": "postgresql",
          "db.name": "checkout_prod",
          "k8s.pod.name": "postgres-proxy-4f18c-3m9t",
        },
      },
      {
        spanId: "d400000000000003",
        parentSpanId: "d400000000000001",
        depth: 1,
        serviceName: "redis-cache",
        operationName: "HGETALL session:cart",
        startOffsetMs: 142.0,
        durationMs: 256.2,
        status: "error",
        statusMessage: "context deadline exceeded",
        k8sNamespace: "checkout",
        k8sPod: null,
        attributes: {
          "db.system": "redis",
          "error.type": "timeout",
        },
      },
    ],
  },
]

const SERVICE_COLOR_PALETTE: Record<string, string> = {
  "ingress-gateway": "bg-info",
  "payments-api": "bg-accent",
  "checkout-worker": "bg-warning",
  "ledger-sync": "bg-success",
  "postgres-proxy": "bg-neutral",
  "redis-cache": "bg-danger",
}

type FlowWindow = "5m" | "15m" | "1h"
type FlowNodeRole = "ingress" | "service" | "external"
type FlowEdgeHealth = "healthy" | "warning" | "dropped"
type FlowVerdict = "FORWARDED" | "DROPPED"
type FlowInspectorTab = "flows" | "logs" | "traces"

interface FlowLogJumpTarget {
  namespace?: string
  app?: string
  pod?: string
  search?: string
}

interface DemoFlowNode {
  id: string
  label: string
  namespace: string
  workload: string
  role: FlowNodeRole
  ports: number[]
  protocol: string
  l7Protocols: string[]
  totalFlows: number
  forwarded: number
  dropped: number
  error: number
  rps: number
  errorRatePct: number
  p99LatencyMs: number
  podNames: string[]
  isSystem: boolean
  logFilter: FlowLogJumpTarget
  traceService: string | null
}

interface DemoFlowEdge {
  id: string
  source: string
  target: string
  protocol: string
  ports: number[]
  l7Protocols: string[]
  totalFlows: number
  forwarded: number
  dropped: number
  error: number
  rps: number
  errorRatePct: number
  p99LatencyMs: number
  verdict: FlowVerdict
  health: FlowEdgeHealth
  topDropReason: string | null
  policyName: string | null
  isSystemNoise: boolean
  labelT?: number
  logFilter: FlowLogJumpTarget
  traceService: string | null
}

interface DemoFlowRecord {
  id: string
  displayTime: string
  timestamp: string
  sourceId: string
  sourceLabel: string
  sourceNamespace: string
  sourcePod: string | null
  destId: string
  destLabel: string
  destNamespace: string
  destPod: string | null
  destPort: number
  protocol: string
  tcpFlags: string[]
  verdict: FlowVerdict
  dropReason: string | null
  l7Summary: string | null
  isAnomaly: boolean
  isSystemNoise: boolean
}

const FLOW_WINDOW_FACTORS: Record<FlowWindow, number> = {
  "5m": 1,
  "15m": 3,
  "1h": 12,
}

const DEMO_FLOW_NODES: DemoFlowNode[] = [
  {
    id: "platform/ingress-gateway",
    label: "ingress-gateway",
    namespace: "platform",
    workload: "ingress-gateway",
    role: "ingress",
    ports: [443, 8443],
    protocol: "TCP",
    l7Protocols: ["HTTP/1.1", "TLSv1.3"],
    totalFlows: 680,
    forwarded: 668,
    dropped: 0,
    error: 12,
    rps: 59.3,
    errorRatePct: 1.8,
    p99LatencyMs: 142.0,
    podNames: ["ingress-gateway-88fa1-2v4r"],
    isSystem: false,
    logFilter: { namespace: "platform", app: "ingress-gateway" },
    traceService: "ingress-gateway",
  },
  {
    id: "checkout/checkout-worker",
    label: "checkout-worker",
    namespace: "checkout",
    workload: "checkout-worker",
    role: "service",
    ports: [8080, 9102],
    protocol: "TCP",
    l7Protocols: ["HTTP/1.1", "Redis", "PostgreSQL"],
    totalFlows: 384,
    forwarded: 348,
    dropped: 18,
    error: 18,
    rps: 32.9,
    errorRatePct: 9.4,
    p99LatencyMs: 246.4,
    podNames: ["checkout-worker-6d81a-9q2w"],
    isSystem: false,
    logFilter: { namespace: "checkout", app: "checkout-worker" },
    traceService: "checkout-worker",
  },
  {
    id: "payments/payments-api",
    label: "payments-api",
    namespace: "payments",
    workload: "payments-api",
    role: "service",
    ports: [8080, 9090],
    protocol: "TCP",
    l7Protocols: ["HTTP/1.1", "gRPC"],
    totalFlows: 962,
    forwarded: 962,
    dropped: 0,
    error: 0,
    rps: 85.1,
    errorRatePct: 0.0,
    p99LatencyMs: 24.8,
    podNames: ["payments-api-7f9b4c-x2k9"],
    isSystem: false,
    logFilter: { namespace: "payments", app: "payments-api" },
    traceService: "payments-api",
  },
  {
    id: "payments/ledger-sync",
    label: "ledger-sync",
    namespace: "payments",
    workload: "ledger-sync",
    role: "service",
    ports: [8081],
    protocol: "TCP",
    l7Protocols: ["gRPC"],
    totalFlows: 164,
    forwarded: 164,
    dropped: 0,
    error: 0,
    rps: 14.2,
    errorRatePct: 0.0,
    p99LatencyMs: 9.4,
    podNames: ["ledger-sync-5c22e-7b1z"],
    isSystem: false,
    logFilter: { namespace: "payments", app: "ledger-sync" },
    traceService: "ledger-sync",
  },
  {
    id: "payments/postgres-proxy",
    label: "postgres-proxy",
    namespace: "payments",
    workload: "postgres-proxy",
    role: "external",
    ports: [5432],
    protocol: "TCP",
    l7Protocols: ["PostgreSQL"],
    totalFlows: 360,
    forwarded: 342,
    dropped: 18,
    error: 0,
    rps: 32.4,
    errorRatePct: 5.0,
    p99LatencyMs: 118.4,
    podNames: ["postgres-proxy-4f18c-3m9t"],
    isSystem: false,
    logFilter: { namespace: "payments", app: "postgres-proxy" },
    traceService: "postgres-proxy",
  },
  {
    id: "checkout/redis-cache",
    label: "redis-cache",
    namespace: "checkout",
    workload: "redis-cache",
    role: "external",
    ports: [6379],
    protocol: "TCP",
    l7Protocols: ["Redis"],
    totalFlows: 142,
    forwarded: 136,
    dropped: 0,
    error: 6,
    rps: 12.1,
    errorRatePct: 4.2,
    p99LatencyMs: 256.2,
    podNames: ["redis-cache-0"],
    isSystem: false,
    logFilter: { namespace: "checkout", search: "redis" },
    traceService: "redis-cache",
  },
  {
    id: "kube-system/coredns",
    label: "coredns",
    namespace: "kube-system",
    workload: "coredns",
    role: "external",
    ports: [53],
    protocol: "UDP",
    l7Protocols: ["DNS"],
    totalFlows: 84,
    forwarded: 84,
    dropped: 0,
    error: 0,
    rps: 7.2,
    errorRatePct: 0.0,
    p99LatencyMs: 1.8,
    podNames: ["coredns-5dd5756b68-k9x2p"],
    isSystem: true,
    logFilter: { namespace: "payments", app: "payments-api" },
    traceService: "payments-api",
  },
  {
    id: "monitoring/prometheus",
    label: "prometheus",
    namespace: "monitoring",
    workload: "prometheus",
    role: "external",
    ports: [9090],
    protocol: "TCP",
    l7Protocols: ["HTTP/1.1"],
    totalFlows: 44,
    forwarded: 44,
    dropped: 0,
    error: 0,
    rps: 1.5,
    errorRatePct: 0.0,
    p99LatencyMs: 6.4,
    podNames: ["prometheus-k8s-0"],
    isSystem: true,
    logFilter: { namespace: "monitoring" },
    traceService: "checkout-worker",
  },
]

const DEMO_FLOW_EDGES: DemoFlowEdge[] = [
  {
    id: "edge-gw-checkout",
    source: "platform/ingress-gateway",
    target: "checkout/checkout-worker",
    protocol: "TCP",
    ports: [8080],
    l7Protocols: ["HTTP/1.1"],
    totalFlows: 194,
    forwarded: 182,
    dropped: 0,
    error: 12,
    rps: 16.8,
    errorRatePct: 6.2,
    p99LatencyMs: 246.4,
    verdict: "FORWARDED",
    health: "warning",
    topDropReason: null,
    policyName: null,
    isSystemNoise: false,
    labelT: 0.5,
    logFilter: { namespace: "checkout", app: "checkout-worker" },
    traceService: "checkout-worker",
  },
  {
    id: "edge-gw-payments",
    source: "platform/ingress-gateway",
    target: "payments/payments-api",
    protocol: "TCP",
    ports: [8080],
    l7Protocols: ["HTTP/1.1", "gRPC"],
    totalFlows: 486,
    forwarded: 486,
    dropped: 0,
    error: 0,
    rps: 42.5,
    errorRatePct: 0.0,
    p99LatencyMs: 24.8,
    verdict: "FORWARDED",
    health: "healthy",
    topDropReason: null,
    policyName: null,
    isSystemNoise: false,
    labelT: 0.54,
    logFilter: { namespace: "payments", app: "payments-api" },
    traceService: "payments-api",
  },
  {
    id: "edge-checkout-pg",
    source: "checkout/checkout-worker",
    target: "payments/postgres-proxy",
    protocol: "TCP",
    ports: [5432],
    l7Protocols: ["PostgreSQL"],
    totalFlows: 48,
    forwarded: 30,
    dropped: 18,
    error: 0,
    rps: 4.0,
    errorRatePct: 37.5,
    p99LatencyMs: 118.4,
    verdict: "DROPPED",
    health: "dropped",
    topDropReason: "POLICY_DENIED",
    policyName: "cnp/payments-pg-egress-allowlist",
    isSystemNoise: false,
    labelT: 0.5,
    logFilter: { namespace: "payments", app: "postgres-proxy" },
    traceService: "checkout-worker",
  },
  {
    id: "edge-checkout-redis",
    source: "checkout/checkout-worker",
    target: "checkout/redis-cache",
    protocol: "TCP",
    ports: [6379],
    l7Protocols: ["Redis"],
    totalFlows: 142,
    forwarded: 136,
    dropped: 0,
    error: 6,
    rps: 12.1,
    errorRatePct: 4.2,
    p99LatencyMs: 256.2,
    verdict: "FORWARDED",
    health: "warning",
    topDropReason: null,
    policyName: null,
    isSystemNoise: false,
    labelT: 0.32,
    logFilter: { namespace: "checkout", search: "redis" },
    traceService: "redis-cache",
  },
  {
    id: "edge-payments-pg",
    source: "payments/payments-api",
    target: "payments/postgres-proxy",
    protocol: "TCP",
    ports: [5432],
    l7Protocols: ["PostgreSQL"],
    totalFlows: 312,
    forwarded: 312,
    dropped: 0,
    error: 0,
    rps: 28.4,
    errorRatePct: 0.0,
    p99LatencyMs: 11.4,
    verdict: "FORWARDED",
    health: "healthy",
    topDropReason: null,
    policyName: null,
    isSystemNoise: false,
    labelT: 0.32,
    logFilter: { namespace: "payments", app: "payments-api" },
    traceService: "payments-api",
  },
  {
    id: "edge-payments-ledger",
    source: "payments/payments-api",
    target: "payments/ledger-sync",
    protocol: "TCP",
    ports: [8081],
    l7Protocols: ["gRPC"],
    totalFlows: 164,
    forwarded: 164,
    dropped: 0,
    error: 0,
    rps: 14.2,
    errorRatePct: 0.0,
    p99LatencyMs: 9.4,
    verdict: "FORWARDED",
    health: "healthy",
    topDropReason: null,
    policyName: null,
    isSystemNoise: false,
    labelT: 0.5,
    logFilter: { namespace: "payments", app: "ledger-sync" },
    traceService: "ledger-sync",
  },
  {
    id: "edge-payments-dns",
    source: "payments/payments-api",
    target: "kube-system/coredns",
    protocol: "UDP",
    ports: [53],
    l7Protocols: ["DNS"],
    totalFlows: 84,
    forwarded: 84,
    dropped: 0,
    error: 0,
    rps: 7.2,
    errorRatePct: 0.0,
    p99LatencyMs: 1.8,
    verdict: "FORWARDED",
    health: "healthy",
    topDropReason: null,
    policyName: null,
    isSystemNoise: true,
    labelT: 0.5,
    logFilter: { namespace: "payments", app: "payments-api" },
    traceService: "payments-api",
  },
  {
    id: "edge-prom-scrape",
    source: "monitoring/prometheus",
    target: "checkout/checkout-worker",
    protocol: "TCP",
    ports: [9102],
    l7Protocols: ["HTTP/1.1"],
    totalFlows: 44,
    forwarded: 44,
    dropped: 0,
    error: 0,
    rps: 1.5,
    errorRatePct: 0.0,
    p99LatencyMs: 6.4,
    verdict: "FORWARDED",
    health: "healthy",
    topDropReason: null,
    policyName: null,
    isSystemNoise: true,
    labelT: 0.25,
    logFilter: { namespace: "monitoring" },
    traceService: "checkout-worker",
  },
]

const DEMO_FLOW_RECORDS: DemoFlowRecord[] = [
  {
    id: "flow-1",
    displayTime: "07:14:06.182",
    timestamp: "2026-11-28T07:14:06.182Z",
    sourceId: "platform/ingress-gateway",
    sourceLabel: "ingress-gateway",
    sourceNamespace: "platform",
    sourcePod: "ingress-gateway-88fa1-2v4r",
    destId: "payments/payments-api",
    destLabel: "payments-api",
    destNamespace: "payments",
    destPod: "payments-api-7f9b4c-x2k9",
    destPort: 8080,
    protocol: "TCP",
    tcpFlags: ["ACK", "PSH"],
    verdict: "FORWARDED",
    dropReason: null,
    l7Summary: "POST /v1/charges -> 200 (11.4ms)",
    isAnomaly: false,
    isSystemNoise: false,
  },
  {
    id: "flow-2",
    displayTime: "07:14:05.904",
    timestamp: "2026-11-28T07:14:05.904Z",
    sourceId: "payments/payments-api",
    sourceLabel: "payments-api",
    sourceNamespace: "payments",
    sourcePod: "payments-api-7f9b4c-x2k9",
    destId: "payments/postgres-proxy",
    destLabel: "postgres-proxy",
    destNamespace: "payments",
    destPod: "postgres-proxy-4f18c-3m9t",
    destPort: 5432,
    protocol: "TCP",
    tcpFlags: ["ACK", "PSH"],
    verdict: "FORWARDED",
    dropReason: null,
    l7Summary: "PostgreSQL INSERT payments.charges -> OK (11.4ms)",
    isAnomaly: false,
    isSystemNoise: false,
  },
  {
    id: "flow-3",
    displayTime: "07:14:05.410",
    timestamp: "2026-11-28T07:14:05.410Z",
    sourceId: "payments/payments-api",
    sourceLabel: "payments-api",
    sourceNamespace: "payments",
    sourcePod: "payments-api-7f9b4c-x2k9",
    destId: "payments/ledger-sync",
    destLabel: "ledger-sync",
    destNamespace: "payments",
    destPod: "ledger-sync-5c22e-7b1z",
    destPort: 8081,
    protocol: "TCP",
    tcpFlags: ["ACK", "PSH"],
    verdict: "FORWARDED",
    dropReason: null,
    l7Summary: "gRPC ledger.CommitBatch -> OK (9.4ms)",
    isAnomaly: false,
    isSystemNoise: false,
  },
  {
    id: "flow-4",
    displayTime: "07:13:55.366",
    timestamp: "2026-11-28T07:13:55.366Z",
    sourceId: "checkout/checkout-worker",
    sourceLabel: "checkout-worker",
    sourceNamespace: "checkout",
    sourcePod: "checkout-worker-6d81a-9q2w",
    destId: "payments/postgres-proxy",
    destLabel: "postgres-proxy",
    destNamespace: "payments",
    destPod: "postgres-proxy-4f18c-3m9t",
    destPort: 5432,
    protocol: "TCP",
    tcpFlags: ["SYN"],
    verdict: "DROPPED",
    dropReason: "POLICY_DENIED",
    l7Summary: "CiliumNetworkPolicy cnp/payments-pg-egress-allowlist",
    isAnomaly: true,
    isSystemNoise: false,
  },
  {
    id: "flow-5",
    displayTime: "07:13:55.120",
    timestamp: "2026-11-28T07:13:55.120Z",
    sourceId: "platform/ingress-gateway",
    sourceLabel: "ingress-gateway",
    sourceNamespace: "platform",
    sourcePod: "ingress-gateway-88fa1-2v4r",
    destId: "checkout/checkout-worker",
    destLabel: "checkout-worker",
    destNamespace: "checkout",
    destPod: "checkout-worker-6d81a-9q2w",
    destPort: 8080,
    protocol: "TCP",
    tcpFlags: ["ACK", "PSH"],
    verdict: "FORWARDED",
    dropReason: null,
    l7Summary: "POST /v1/checkout/confirm -> 503 (246.4ms)",
    isAnomaly: true,
    isSystemNoise: false,
  },
  {
    id: "flow-6",
    displayTime: "07:13:54.812",
    timestamp: "2026-11-28T07:13:54.812Z",
    sourceId: "checkout/checkout-worker",
    sourceLabel: "checkout-worker",
    sourceNamespace: "checkout",
    sourcePod: "checkout-worker-6d81a-9q2w",
    destId: "payments/postgres-proxy",
    destLabel: "postgres-proxy",
    destNamespace: "payments",
    destPod: "postgres-proxy-4f18c-3m9t",
    destPort: 5432,
    protocol: "TCP",
    tcpFlags: ["SYN"],
    verdict: "DROPPED",
    dropReason: "POLICY_DENIED",
    l7Summary: "CiliumNetworkPolicy cnp/payments-pg-egress-allowlist",
    isAnomaly: true,
    isSystemNoise: false,
  },
  {
    id: "flow-7",
    displayTime: "07:08:42.190",
    timestamp: "2026-11-28T07:08:42.190Z",
    sourceId: "checkout/checkout-worker",
    sourceLabel: "checkout-worker",
    sourceNamespace: "checkout",
    sourcePod: "checkout-worker-6d81a-9q2w",
    destId: "checkout/redis-cache",
    destLabel: "redis-cache",
    destNamespace: "checkout",
    destPod: "redis-cache-0",
    destPort: 6379,
    protocol: "TCP",
    tcpFlags: ["RST", "ACK"],
    verdict: "FORWARDED",
    dropReason: null,
    l7Summary: "Redis HGETALL session:cart -> TIMEOUT (256.2ms)",
    isAnomaly: true,
    isSystemNoise: false,
  },
  {
    id: "flow-8",
    displayTime: "07:08:41.615",
    timestamp: "2026-11-28T07:08:41.615Z",
    sourceId: "checkout/checkout-worker",
    sourceLabel: "checkout-worker",
    sourceNamespace: "checkout",
    sourcePod: "checkout-worker-6d81a-9q2w",
    destId: "payments/postgres-proxy",
    destLabel: "postgres-proxy",
    destNamespace: "payments",
    destPod: "postgres-proxy-4f18c-3m9t",
    destPort: 5432,
    protocol: "TCP",
    tcpFlags: ["ACK", "PSH"],
    verdict: "FORWARDED",
    dropReason: null,
    l7Summary: "PostgreSQL SELECT checkout.carts (118.4ms)",
    isAnomaly: false,
    isSystemNoise: false,
  },
  {
    id: "flow-9",
    displayTime: "07:14:04.220",
    timestamp: "2026-11-28T07:14:04.220Z",
    sourceId: "payments/payments-api",
    sourceLabel: "payments-api",
    sourceNamespace: "payments",
    sourcePod: "payments-api-7f9b4c-x2k9",
    destId: "kube-system/coredns",
    destLabel: "coredns",
    destNamespace: "kube-system",
    destPod: "coredns-5dd5756b68-k9x2p",
    destPort: 53,
    protocol: "UDP",
    tcpFlags: [],
    verdict: "FORWARDED",
    dropReason: null,
    l7Summary: "DNS A postgres-proxy.payments.svc -> NOERROR (1.8ms)",
    isAnomaly: false,
    isSystemNoise: true,
  },
  {
    id: "flow-10",
    displayTime: "07:14:00.008",
    timestamp: "2026-11-28T07:14:00.008Z",
    sourceId: "monitoring/prometheus",
    sourceLabel: "prometheus",
    sourceNamespace: "monitoring",
    sourcePod: "prometheus-k8s-0",
    destId: "checkout/checkout-worker",
    destLabel: "checkout-worker",
    destNamespace: "checkout",
    destPod: "checkout-worker-6d81a-9q2w",
    destPort: 9102,
    protocol: "TCP",
    tcpFlags: ["ACK", "PSH"],
    verdict: "FORWARDED",
    dropReason: null,
    l7Summary: "GET /metrics -> 200 (6.4ms)",
    isAnomaly: false,
    isSystemNoise: true,
  },
]

interface PrometheusRuleItem {
  id: string
  group: string
  name: string
  kind: "alerting" | "recording"
  state: "firing" | "pending" | "inactive" | "recording"
  severity: string
  durationLabel: string
  expr: string
  summary: string
  evalMs: number
}

const PROMETHEUS_RULES: PrometheusRuleItem[] = [
  {
    id: "r1",
    group: "kubernetes-apps",
    name: "KubePodCrashLooping",
    kind: "alerting",
    state: "firing",
    severity: "warning",
    durationLabel: "5m",
    expr: "sum by (pod) (increase(kube_pod_container_status_restarts_total[24h]))",
    summary: "Pod checkout/checkout-worker restarted after OOMKilled (exitCode 137).",
    evalMs: 4.2,
  },
  {
    id: "r2",
    group: "checkout-slo",
    name: "CheckoutMemoryPressure",
    kind: "alerting",
    state: "pending",
    severity: "warning",
    durationLabel: "2m",
    expr: 'sum by (pod) (container_memory_working_set_bytes{namespace="checkout"})',
    summary: "Container working set exceeded 90% memory limit in checkout.",
    evalMs: 3.1,
  },
  {
    id: "r3",
    group: "http-slo",
    name: "HighHttp5xxRatio",
    kind: "alerting",
    state: "inactive",
    severity: "critical",
    durationLabel: "5m",
    expr: 'sum by (service) (rate(http_requests_total{status=~"5.."}[5m]))',
    summary: "5xx error ratio above 1% SLO burn threshold.",
    evalMs: 2.8,
  },
  {
    id: "r4",
    group: "node-exporter",
    name: "NodeFilesystemAlmostOutOfSpace",
    kind: "alerting",
    state: "inactive",
    severity: "warning",
    durationLabel: "15m",
    expr: '100 * (1 - (node_filesystem_avail_bytes{mountpoint="/var/lib/longhorn"} / node_filesystem_size_bytes{mountpoint="/var/lib/longhorn"}))',
    summary: "Persistent storage volume utilization above 85%.",
    evalMs: 5.4,
  },
  {
    id: "r5",
    group: "kubernetes-resources",
    name: "namespace:container_cpu:rate5m",
    kind: "recording",
    state: "recording",
    severity: "—",
    durationLabel: "—",
    expr: 'sum by (pod) (rate(container_cpu_usage_seconds_total{namespace="payments"}[5m]))',
    summary: "Pre-aggregated 5m container CPU usage rate for payments.",
    evalMs: 1.9,
  },
  {
    id: "r6",
    group: "http-slo",
    name: "service:http_requests_5xx:rate5m",
    kind: "recording",
    state: "recording",
    severity: "—",
    durationLabel: "—",
    expr: 'sum by (service) (rate(http_requests_total{status=~"5.."}[5m]))',
    summary: "Pre-aggregated 5xx request rate per service.",
    evalMs: 2.1,
  },
]

const OBS_TEXT = {
  en: {
    title: "Observability",
    metrics: "Metrics",
    logs: "Logs",
    serviceMap: "Service Map",
    traces: "Traces",
    alerts: "Alerts",
    cpu: "Cluster CPU",
    memory: "Cluster Memory",
    errorRate: "Error Rate",
    topConsumersHeading: "Top Consumers",
    topMemoryPods: "Top Memory Pods",
    topCpuPods: "Top CPU Pods",
    topPodRestarts: "Pod Restarts (24h)",
    topFilesystemUsage: "Filesystem Usage",
    diagTitle: "Curated Diagnostic PromQL",
    readOnlyPromql: "Read-only PromQL",
    promqlHeading: "PromQL Explorer",
    promqlReadOnly: "Read-only",
    promqlQueryAria: "PromQL query expression",
    promqlRangeAria: "PromQL explorer time range",
    promqlModeRange: "Range",
    promqlModeInstant: "Instant",
    promqlRunBtn: "Run",
    promqlSeriesCol: "Series",
    promqlLabelsCol: "Labels",
    promqlMinCol: "Min",
    promqlMaxCol: "Max",
    promqlLastCol: "Last",
    promqlValueCol: "Value",
    promqlHoverHint: "Hover chart to inspect sample values",
    promqlEmptyTitle: "Enter a PromQL query",
    promqlEmptyDesc: "Choose a preset chip or type any PromQL expression to inspect time series.",
    targetsHeading: "Scrape Targets Health",
    filterAll: "All",
    filterDown: "Down",
    filterUp: "Up",
    colJob: "Job",
    colInstance: "Instance",
    colEndpoint: "Endpoint",
    colState: "State",
    colScrapeMs: "Scrape (ms)",
    stateUp: "Up",
    stateDown: "Down",
    logVolumeHeading: "Log Volume",
    logVolumeTotal: "Total",
    logVolumeErrors: "Errors",
    logVolumeWarns: "Warns",
    logClearBucket: "Clear bucket",
    logLevelAria: "Filter log level",
    logNamespaceAria: "Filter log namespace",
    logSearchAria: "Search log lines",
    logSearchPlaceholder: "Search logs, pods, fields...",
    logClearFilters: "Clear filters",
    logLabelsHeading: "Labels",
    logFieldsHeading: "Parsed Fields",
    logAddFilter: "+ Filter",
    logEmptyTitle: "No matching logs",
    logEmptyDesc: "Clear or relax one of the active log filters to view entries.",
    tracesHeading: "Distributed Traces",
    tracesServiceAria: "Filter trace service",
    tracesStatusAria: "Filter trace status",
    tracesMinMsAria: "Minimum trace duration ms",
    tracesMinMsPlaceholder: "Min ms",
    tracesLookupAria: "Lookup trace ID",
    tracesLookupPlaceholder: "Trace ID (hex)...",
    tracesInspectBtn: "Inspect",
    tracesAllServices: "All services",
    tracesStatusAll: "All statuses",
    tracesStatusError: "Error only",
    tracesStatusOk: "OK only",
    tracesNotFound: "No trace matched that Trace ID in the demo snapshot.",
    tracesEmptyTitle: "No matching traces",
    tracesEmptyDesc: "Adjust service, status, or duration filters.",
    colTraceId: "Trace ID",
    colService: "Root Service",
    colOperation: "Operation",
    colSpans: "Spans",
    colDuration: "Duration",
    colStatus: "Status",
    waterfallSpans: "spans",
    waterfallErrors: "errors",
    waterfallRulerLabel: "Service · Operation",
    waterfallAttrs: "OTel Span Attributes",
    waterfallCorrelatedLogs: "Correlated Logs",
    waterfallOffset: "Offset",
    waterfallParent: "Parent",
    waterfallRoot: "root",
    silenced: "Silenced",
    silenceMeta: "1h 40m left · created by oncall@example.com",
    silenceDesc: 'Matcher: alertname="NodeDiskMaintenance" · Scheduled NVMe firmware check window.',
    firingTitle: "KubePodCrashLooping",
    firingTarget: "checkout/checkout-worker · severity: warning",
    firingDesc: "Container checkout-worker restarted once after hitting 512Mi memory limit (exitCode 137 / OOMKilled).",
    triage: "Triage",
    triageTitle: "Incident Correlation",
    triageK8s: "Kubernetes Pod Diagnostics",
    triageK8sDesc: "checkout/checkout-worker lastState=OOMKilled (exitCode 137); readiness probe returned 503.",
    triageGitops: "Argo CD Manifest Drift",
    triageGitopsDesc: "checkout-worker is OutOfSync: memory bump 512Mi → 1Gi pending sync.",
    triageProxmox: "Proxmox Host Load",
    triageProxmoxDesc: "pve-prod-01 healthy (18% CPU · 41% Mem); k8s-node-02 running at 39% Mem.",
    openPlugin: "Open workspace",
    rulesHeading: "Prometheus Rule Defense Matrix",
    rulesAll: "All",
    rulesFiring: "Firing",
    rulesPending: "Pending",
    rulesHealthy: "Healthy",
    rulesRecording: "Recording",
    rulesSearchPlaceholder: "Filter rules or PromQL...",
    rulesColName: "Rule",
    rulesColGroup: "Group",
    rulesColKind: "Kind",
    rulesColState: "State",
    rulesColSeverity: "Severity",
    rulesColDuration: "For",
    rulesColExpr: "Expression",
    rulesColAction: "Explorer",
    rulesKindAlerting: "Alerting",
    rulesKindRecording: "Recording",
    rulesStateHealthy: "Healthy",
    rulesStateRecording: "Recording",
    runInPromql: "Run in PromQL Explorer",
    flowMapHeading: "Service Flow Map",
    flowSourceBadge: "Cilium Hubble eBPF",
    flowNamespaceAria: "Filter service map namespace",
    flowNamespaceLabel: "Namespace",
    flowWindowAria: "Service flow time window",
    flowWindowLabel: "Window",
    flowHideNoise: "Hide system noise",
    flowAnomaliesOnly: "Dropped & Errors Only",
    flowSearchPlaceholder: "Filter services, pods, ports...",
    flowSummaryFlows: "Flows",
    flowSummaryRate: "Rate",
    flowSummaryForwarded: "Forwarded",
    flowSummaryAnomalies: "Dropped / Errors",
    flowSummaryServices: "Services",
    flowClearSelection: "Clear selection",
    flowTierIngress: "External / Ingress / Gateway",
    flowTierService: "Cluster Services",
    flowTierExternal: "Data / Infra / DNS / External",
    flowUnitFlows: "flows",
    flowDroppedLabel: "drop",
    flowErrLabel: "err",
    flowEmptyGraph: "No matching service flows",
    flowEmptyRecords: "No matching flow records",
    flowEmptyTraces: "No correlated traces for this selection",
    flowSelectedAll: "Cluster-wide Live Traffic",
    flowSelectedNode: "Selected Service",
    flowSelectedEdge: "Selected Edge",
    flowInspectorFlowsTab: "Live Network Flows",
    flowInspectorLogsTab: "Pod Logs",
    flowInspectorTracesTab: "Correlated Traces",
    flowJumpLogs: "View Logs",
    flowJumpTraces: "View Traces",
    flowOpenPodLogs: "Open Pod Logs",
    flowOpenTracesTab: "Open in Traces tab",
    flowMetricProtocolPort: "Protocol / Port",
    flowMetricVerdict: "Verdict",
    flowMetricRps: "Throughput",
    flowMetricErrorRate: "Error / Drop Rate",
    flowMetricP99: "P99 Latency",
    flowPolicyLabel: "Policy",
    flowVerdictMixed: "FORWARDED · 5xx / Timeout",
    flowVerdictPartialDrop: "DROPPED (Partial)",
    flowColTime: "Timestamp",
    flowColRoute: "Source -> Dest:Port",
    flowColProto: "Protocol / Flags",
    flowColVerdict: "Verdict / Drop Reason / L7",
    flowLogsMatchHeading: "Matched Pods & Workloads",
    flowLegendForwarded: "Forwarded",
    flowLegendWarning: "Elevated 5xx / Timeout",
    flowLegendDropped: "Policy Dropped (eBPF)",
  },
  zh: {
    title: "可观测性",
    metrics: "指标趋势",
    logs: "日志查询",
    serviceMap: "服务链路",
    traces: "链路追踪",
    alerts: "告警与静默",
    cpu: "集群 CPU",
    memory: "集群内存",
    errorRate: "错误率",
    topConsumersHeading: "资源消耗排行",
    topMemoryPods: "内存消耗 Top Pods",
    topCpuPods: "CPU 消耗 Top Pods",
    topPodRestarts: "Pod 重启次数 (24h)",
    topFilesystemUsage: "节点磁盘使用率",
    diagTitle: "预设诊断 PromQL 查询",
    readOnlyPromql: "只读 PromQL",
    promqlHeading: "PromQL 即席查询",
    promqlReadOnly: "只读",
    promqlQueryAria: "PromQL 查询表达式",
    promqlRangeAria: "PromQL 即席查询时间窗",
    promqlModeRange: "区间",
    promqlModeInstant: "瞬时",
    promqlRunBtn: "执行",
    promqlSeriesCol: "时间序列",
    promqlLabelsCol: "标签",
    promqlMinCol: "最小",
    promqlMaxCol: "最大",
    promqlLastCol: "最新",
    promqlValueCol: "当前值",
    promqlHoverHint: "悬停图表查看采样点数值",
    promqlEmptyTitle: "请输入 PromQL 查询",
    promqlEmptyDesc: "点击预设模板或输入自定义表达式以查看时间序列。",
    targetsHeading: "抓取目标健康度",
    filterAll: "全部",
    filterDown: "异常",
    filterUp: "正常",
    colJob: "任务",
    colInstance: "实例",
    colEndpoint: "端点",
    colState: "状态",
    colScrapeMs: "耗时 (ms)",
    stateUp: "正常",
    stateDown: "异常",
    logVolumeHeading: "日志流量分布",
    logVolumeTotal: "总计",
    logVolumeErrors: "错误",
    logVolumeWarns: "警告",
    logClearBucket: "清除时段",
    logLevelAria: "筛选日志级别",
    logNamespaceAria: "筛选命名空间",
    logSearchAria: "搜索日志内容",
    logSearchPlaceholder: "搜索日志、Pod 或字段...",
    logClearFilters: "清除筛选",
    logLabelsHeading: "标签",
    logFieldsHeading: "解析字段",
    logAddFilter: "+ 筛选",
    logEmptyTitle: "无匹配日志",
    logEmptyDesc: "请调整或清除当前筛选条件以查看日志条目。",
    tracesHeading: "分布式链路列表",
    tracesServiceAria: "筛选链路服务",
    tracesStatusAria: "筛选链路状态",
    tracesMinMsAria: "最小耗时 ms",
    tracesMinMsPlaceholder: "最小 ms",
    tracesLookupAria: "按 Trace ID 查询",
    tracesLookupPlaceholder: "输入 Trace ID (hex)...",
    tracesInspectBtn: "查看",
    tracesAllServices: "全部服务",
    tracesStatusAll: "全部状态",
    tracesStatusError: "仅异常",
    tracesStatusOk: "仅正常",
    tracesNotFound: "演示快照中未找到匹配的 Trace ID。",
    tracesEmptyTitle: "无匹配链路",
    tracesEmptyDesc: "请放宽服务、状态或耗时筛选条件。",
    colTraceId: "Trace ID",
    colService: "入口服务",
    colOperation: "操作名",
    colSpans: "Span 数",
    colDuration: "耗时",
    colStatus: "状态",
    waterfallSpans: "个 Span",
    waterfallErrors: "个错误",
    waterfallRulerLabel: "服务 · 操作",
    waterfallAttrs: "OTel Span 属性",
    waterfallCorrelatedLogs: "查看关联日志",
    waterfallOffset: "偏移",
    waterfallParent: "父级",
    waterfallRoot: "根 Span",
    silenced: "已静默",
    silenceMeta: "剩余 1h 40m · 创建人 oncall@example.com",
    silenceDesc: '匹配规则：alertname="NodeDiskMaintenance" · 计划内 NVMe 固件检查窗口。',
    firingTitle: "KubePodCrashLooping",
    firingTarget: "checkout/checkout-worker · 级别: warning",
    firingDesc: "容器 checkout-worker 因触及 512Mi 内存上限触发 OOMKilled (退出码 137) 并重启 1 次。",
    triage: "关联排查",
    triageTitle: "跨插件故障关联",
    triageK8s: "Kubernetes Pod 诊断",
    triageK8sDesc: "checkout/checkout-worker 上次终止原因为 OOMKilled (退出码 137)，就绪探针曾返回 503。",
    triageGitops: "Argo CD 清单漂移",
    triageGitopsDesc: "checkout-worker 处于 OutOfSync：内存限额 512Mi → 1Gi 待同步。",
    triageProxmox: "Proxmox 宿主机负载",
    triageProxmoxDesc: "pve-prod-01 状态正常（CPU 18% · 内存 41%），k8s-node-02 内存占比 39%。",
    openPlugin: "进入工作台",
    rulesHeading: "Prometheus 规则防御矩阵",
    rulesAll: "全部",
    rulesFiring: "告警中",
    rulesPending: "等待中",
    rulesHealthy: "健康",
    rulesRecording: "记录规则",
    rulesSearchPlaceholder: "搜索规则名或 PromQL...",
    rulesColName: "规则名",
    rulesColGroup: "规则组",
    rulesColKind: "类型",
    rulesColState: "状态",
    rulesColSeverity: "级别",
    rulesColDuration: "持续时间",
    rulesColExpr: "表达式",
    rulesColAction: "指标联动",
    rulesKindAlerting: "告警规则",
    rulesKindRecording: "记录规则",
    rulesStateHealthy: "健康",
    rulesStateRecording: "记录规则",
    runInPromql: "在指标页运行",
    flowMapHeading: "服务链路与网络流拓扑",
    flowSourceBadge: "Cilium Hubble eBPF",
    flowNamespaceAria: "筛选服务链路命名空间",
    flowNamespaceLabel: "命名空间",
    flowWindowAria: "服务流量时间窗",
    flowWindowLabel: "时间窗",
    flowHideNoise: "隐藏系统采集噪音",
    flowAnomaliesOnly: "仅看异常",
    flowSearchPlaceholder: "筛选服务、Pod、端口…",
    flowSummaryFlows: "总流量",
    flowSummaryRate: "速率",
    flowSummaryForwarded: "放行",
    flowSummaryAnomalies: "丢包 / 异常",
    flowSummaryServices: "服务节点",
    flowClearSelection: "清除选中",
    flowTierIngress: "外部 / 入口 / 网关",
    flowTierService: "集群服务",
    flowTierExternal: "数据 / 基础设施 / DNS / 外部",
    flowUnitFlows: "条流",
    flowDroppedLabel: "丢包",
    flowErrLabel: "错误",
    flowEmptyGraph: "当前筛选条件下无匹配服务链路",
    flowEmptyRecords: "无匹配实时网络流记录",
    flowEmptyTraces: "当前选中服务暂无关联链路",
    flowSelectedAll: "全集群实时网络流",
    flowSelectedNode: "已选服务",
    flowSelectedEdge: "已选链路",
    flowInspectorFlowsTab: "实时网络流",
    flowInspectorLogsTab: "Pod 日志",
    flowInspectorTracesTab: "关联链路",
    flowJumpLogs: "查看日志",
    flowJumpTraces: "查看链路",
    flowOpenPodLogs: "查看 Pod 日志",
    flowOpenTracesTab: "在链路追踪页打开",
    flowMetricProtocolPort: "协议 / 端口",
    flowMetricVerdict: "裁决状态",
    flowMetricRps: "请求速率",
    flowMetricErrorRate: "错误 / 丢包率",
    flowMetricP99: "P99 延迟",
    flowPolicyLabel: "网络策略",
    flowVerdictMixed: "放行 · 存在 5xx / 超时",
    flowVerdictPartialDrop: "存在策略丢包",
    flowColTime: "时间戳",
    flowColRoute: "源 -> 目标:端口",
    flowColProto: "协议 / 标志",
    flowColVerdict: "判定 / 丢包原因 / L7",
    flowLogsMatchHeading: "匹配的命名空间与 Pod",
    flowLegendForwarded: "正常放行",
    flowLegendWarning: "5xx / 超时告警",
    flowLegendDropped: "策略丢包 (eBPF)",
  },
} as const

type ObsCopy = (typeof OBS_TEXT)["en"] | (typeof OBS_TEXT)["zh"]

interface LogFiltersState {
  level: string
  namespace: string
  app: string
  pod: string
  traceId: string
  bucketId: string
  search: string
}

const EMPTY_LOG_FILTERS: LogFiltersState = {
  level: "all",
  namespace: "all",
  app: "",
  pod: "",
  traceId: "",
  bucketId: "",
  search: "",
}

function topBarToneClass(tone: TopConsumerItem["tone"]): string {
  if (tone === "danger") return "bg-danger"
  if (tone === "warning") return "bg-warning"
  return "bg-accent"
}

function TopConsumerRow({
  item,
  linkToK8s,
  pathFor,
}: {
  item: TopConsumerItem
  linkToK8s: boolean
  pathFor: (path: string) => string
}) {
  const pct = Math.max(0, Math.min(100, Math.round(item.barRatio * 100)))
  return (
    <div data-top-consumer-row="" className="flex w-full items-center justify-between gap-3 px-3.5 py-2 text-xs">
      <div className="grid min-w-0 flex-1 grid-cols-[1.5rem_minmax(0,1fr)] items-center gap-2 sm:grid-cols-[1.5rem_5.25rem_minmax(0,1fr)]">
        <span className="font-mono text-[11px] tabular-nums text-muted">#{item.rank}</span>
        <span className="hidden truncate font-mono text-[11px] text-muted sm:block" title={item.namespace}>
          {item.namespace}
        </span>
        {linkToK8s ? (
          <Link
            to={pathFor("/p/kubernetes")}
            className="truncate font-mono font-medium text-ink hover:text-accent hover:underline"
            title={item.target}
            data-top-target=""
          >
            {item.target}
          </Link>
        ) : (
          <span className="truncate font-mono font-medium text-ink" title={item.target} data-top-target="">
            {item.target}
          </span>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <span className="hidden h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-neutral-soft sm:inline-block" data-top-bar="">
          <span className={`block h-full rounded-full ${topBarToneClass(item.tone)}`} style={{ width: `${pct}%` }} />
        </span>
        <span className="w-[4.75rem] shrink-0 text-right font-mono text-xs font-medium tabular-nums text-ink" data-top-value="">
          {item.displayValue}
        </span>
      </div>
    </div>
  )
}

function TopConsumersGrid({ copy, pathFor }: { copy: ObsCopy; pathFor: (path: string) => string }) {
  const cards = [
    { id: "memory", title: copy.topMemoryPods, items: TOP_MEMORY_PODS, linkToK8s: true },
    { id: "cpu", title: copy.topCpuPods, items: TOP_CPU_PODS, linkToK8s: true },
    { id: "restarts", title: copy.topPodRestarts, items: TOP_POD_RESTARTS, linkToK8s: true },
    { id: "fs", title: copy.topFilesystemUsage, items: TOP_FILESYSTEM_USAGE, linkToK8s: false },
  ]
  return (
    <section aria-label={copy.topConsumersHeading} data-testid="top-consumers-grid" className="grid gap-4 lg:grid-cols-2">
      {cards.map((card) => (
        <Card key={card.id} className="overflow-hidden" data-testid={`top-consumers-${card.id}`}>
          <CardHeader className="flex flex-row items-center justify-between gap-2 py-2.5">
            <h2 className="text-sm font-semibold text-ink">{card.title}</h2>
            <span className="text-xs text-muted tabular-nums">{card.items.length}</span>
          </CardHeader>
          <CardContent className="divide-y divide-line p-0">
            {card.items.map((item) => (
              <TopConsumerRow key={`${card.id}-${item.rank}`} item={item} linkToK8s={card.linkToK8s} pathFor={pathFor} />
            ))}
          </CardContent>
        </Card>
      ))}
    </section>
  )
}

function DiagnosticPromqlCard({ locale, copy }: { locale: "en" | "zh"; copy: ObsCopy }) {
  const [diagId, setDiagId] = useState<DiagnosticId>("memory_working_set")
  const [range, setRange] = useState<MetricRange>("1h")

  const spec = DIAGNOSTIC_SPECS.find((item) => item.id === diagId) ?? DIAGNOSTIC_SPECS[0]
  const point = spec.valuesByRange[range]

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-center justify-between gap-2 py-3">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-muted" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-ink">{copy.diagTitle}</h2>
          <Badge tone="neutral">{copy.readOnlyPromql}</Badge>
        </div>
        <div className="inline-flex rounded-md border border-line bg-panel-inset p-0.5">
          {(["15m", "1h", "6h", "24h"] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`rounded px-2 py-0.5 text-xs font-medium ${range === r ? "bg-panel text-accent" : "text-muted hover:text-ink"}`}
            >
              {r}
            </button>
          ))}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {DIAGNOSTIC_SPECS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setDiagId(item.id)}
              className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                diagId === item.id
                  ? "border-accent/40 bg-accent-soft text-accent"
                  : "border-line bg-panel-inset text-muted hover:text-ink"
              }`}
            >
              {locale === "zh" ? item.labelZh : item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-line bg-panel-inset px-4 py-3">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-2xl font-semibold tracking-tight text-ink tabular-nums">{point.current}</span>
              <Status value={spec.status} />
            </div>
            <p className="break-all font-mono text-[11px] text-muted">{spec.promql}</p>
          </div>
          <Sparkline values={point.series} color={spec.color} width={220} height={48} />
        </div>
      </CardContent>
    </Card>
  )
}

function resolveTemplateKey(query: string): keyof typeof KNOWN_SERIES_TEMPLATES | null {
  const lower = query.toLowerCase()
  if (lower.includes("memory") || lower.includes("working_set")) return "memory"
  if (lower.includes("http_requests") || lower.includes("5..")) return "http"
  if (lower.includes("restarts")) return "restarts"
  if (lower.includes("filesystem")) return "node"
  if (lower.includes("cpu")) return "cpu"
  return null
}

function buildCustomSeries(query: string): Omit<PromqlSeriesData, "color">[] {
  let seed = 7
  for (let i = 0; i < query.length; i += 1) {
    seed = (seed * 31 + query.charCodeAt(i)) % 97
  }
  const baseA = 12 + (seed % 25)
  const baseB = 6 + ((seed * 3) % 19)
  return [
    {
      id: "custom-a",
      name: 'job="cluster-metrics", instance="k8s-node-01"',
      labels: 'job="cluster-metrics", instance="k8s-node-01"',
      unit: "",
      points: [0, 1.4, -0.8, 2.2, 1.8, 3.1, 2.5, 2.9].map((d) => Number((baseA + d).toFixed(2))),
    },
    {
      id: "custom-b",
      name: 'job="cluster-metrics", instance="k8s-node-02"',
      labels: 'job="cluster-metrics", instance="k8s-node-02"',
      unit: "",
      points: [0, 0.9, 1.5, 0.7, 2.1, 1.6, 1.9, 2.2].map((d) => Number((baseB + d).toFixed(2))),
    },
  ]
}

function evaluatePromqlQuery(query: string, range: MetricRange): PromqlSeriesData[] {
  const trimmed = query.trim()
  if (!trimmed) return []
  const key = resolveTemplateKey(trimmed)
  const templates = key ? KNOWN_SERIES_TEMPLATES[key] : buildCustomSeries(trimmed)
  const factor = RANGE_SCALE[range].factor
  return templates.map((tpl, idx) => ({
    ...tpl,
    color: SERIES_COLORS[idx % SERIES_COLORS.length],
    points: tpl.points.map((val) => Number((val * factor).toFixed(2))),
  }))
}

function formatMetricValue(val: number, unit: string): string {
  const formatted = Math.abs(val) < 1 && val !== 0 ? val.toFixed(2) : val.toFixed(1)
  return unit ? `${formatted} ${unit}` : formatted
}

function buildChartGeometry(series: PromqlSeriesData[]) {
  const allVals = series.flatMap((s) => s.points)
  const minVal = allVals.length > 0 ? Math.min(...allVals) : 0
  const maxVal = allVals.length > 0 ? Math.max(...allVals) : 1
  const span = maxVal - minVal || 1
  const padT = 8
  const padB = 8
  const width = 640
  const height = 160
  const innerH = height - padT - padB
  const lines = series.map((item) => {
    const pts = item.points.map((val, idx) => {
      const x = item.points.length === 1 ? width / 2 : (idx / (item.points.length - 1)) * width
      const y = padT + (1 - (val - minVal) / span) * innerH
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    return { id: item.id, color: item.color, pointsAttr: pts.join(" ") }
  })
  return { minVal, maxVal, midVal: minVal + span / 2, padT, innerH, width, height, lines }
}

function pointStepLabel(range: MetricRange, index: number, total: number): string {
  const labels = RANGE_SCALE[range].labels
  if (total <= 1) return labels[labels.length - 1]
  const mapped = Math.min(labels.length - 1, Math.round((index / (total - 1)) * (labels.length - 1)))
  return labels[mapped]
}

function PromqlHoverReadout({
  series,
  range,
  hoveredIdx,
  pointCount,
  hoverHint,
}: {
  series: PromqlSeriesData[]
  range: MetricRange
  hoveredIdx: number | null
  pointCount: number
  hoverHint: string
}) {
  if (hoveredIdx === null) {
    return (
      <div
        data-testid="promql-hover-readout"
        className="mb-2 flex min-h-[1.5rem] items-center text-[11px] text-muted"
      >
        <span>{hoverHint}</span>
      </div>
    )
  }
  return (
    <div
      data-testid="promql-hover-readout"
      className="mb-2 flex min-h-[1.5rem] items-center justify-between gap-2 overflow-x-auto text-[11px] tabular-nums"
    >
      <span className="shrink-0 font-mono text-muted">
        {pointStepLabel(range, hoveredIdx, pointCount)}
      </span>
      <div className="flex min-w-0 items-center gap-3">
        {series.map((item) => (
          <span key={item.id} className="inline-flex shrink-0 items-center gap-1.5 font-mono text-ink">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: item.color }} aria-hidden="true" />
            <span>{formatMetricValue(item.points[hoveredIdx] ?? 0, item.unit)}</span>
          </span>
        ))}
      </div>
    </div>
  )
}

function PromqlMultiChart({
  series,
  range,
  highlightedId,
  hoverHint,
}: {
  series: PromqlSeriesData[]
  range: MetricRange
  highlightedId: string | null
  hoverHint: string
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null)
  const geom = buildChartGeometry(series)
  const timeLabels = RANGE_SCALE[range].labels
  const gridY = [geom.padT, geom.padT + geom.innerH / 2, geom.padT + geom.innerH]
  const yTicks = [geom.maxVal, geom.midVal, geom.minVal]
  const pointCount = series[0]?.points.length ?? 0
  const hoverIndices = Array.from({ length: pointCount }, (_, idx) => idx)

  return (
    <div className="w-full overflow-hidden rounded-md border border-line bg-panel-inset p-3" data-testid="promql-range-chart">
      <PromqlHoverReadout
        series={series}
        range={range}
        hoveredIdx={hoveredIdx}
        pointCount={pointCount}
        hoverHint={hoverHint}
      />
      <div className="flex items-stretch gap-2">
        <div className="flex w-10 shrink-0 flex-col justify-between py-0.5 text-right font-mono text-[10px] tabular-nums text-muted">
          {yTicks.map((tick, idx) => (
            <span key={idx}>{tick.toFixed(1)}</span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1" onMouseLeave={() => setHoveredIdx(null)}>
          <svg
            viewBox={`0 0 ${geom.width} ${geom.height}`}
            preserveAspectRatio="none"
            className="block h-40 w-full"
            role="img"
            aria-label="PromQL range chart"
          >
            {gridY.map((y) => (
              <line
                key={y}
                x1={0}
                y1={y}
                x2={geom.width}
                y2={y}
                stroke="rgb(var(--line))"
                strokeDasharray="3 3"
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {geom.lines.map((line) => {
              const dimmed = highlightedId !== null && highlightedId !== line.id
              return (
                <polyline
                  key={line.id}
                  fill="none"
                  stroke={line.color}
                  strokeWidth={highlightedId === line.id ? 2.6 : 1.9}
                  strokeOpacity={dimmed ? 0.25 : 1}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                  points={line.pointsAttr}
                />
              )
            })}
          </svg>
          {hoveredIdx !== null && pointCount > 1 ? (
            <div
              className="pointer-events-none absolute inset-y-1 w-px bg-accent/55"
              style={{ left: `${(hoveredIdx / (pointCount - 1)) * 100}%` }}
              aria-hidden="true"
            />
          ) : null}
          {pointCount > 0 ? (
            <div
              className="absolute inset-0 grid"
              style={{ gridTemplateColumns: `repeat(${pointCount}, minmax(0, 1fr))` }}
            >
              {hoverIndices.map((idx) => (
                <div
                  key={idx}
                  data-testid={`promql-point-${idx}`}
                  onMouseEnter={() => setHoveredIdx(idx)}
                />
              ))}
            </div>
          ) : null}
        </div>
      </div>
      <div className="mt-1.5 flex justify-between pl-12 font-mono text-[10px] tabular-nums text-muted">
        {timeLabels.map((lbl) => (
          <span key={lbl}>{lbl}</span>
        ))}
      </div>
    </div>
  )
}

function PromqlSeriesTable({
  series,
  copy,
  highlightedId,
  onHover,
}: {
  series: PromqlSeriesData[]
  copy: ObsCopy
  highlightedId: string | null
  onHover: (id: string | null) => void
}) {
  return (
    <div className="overflow-x-auto rounded-md border border-line" data-testid="promql-series-table">
      <table className="w-full border-collapse text-left text-xs">
        <thead>
          <tr className="border-b border-line bg-panel-inset text-muted">
            <th className="px-3 py-2 font-medium">{copy.promqlSeriesCol}</th>
            <th className="px-3 py-2 text-right font-medium">{copy.promqlMinCol}</th>
            <th className="px-3 py-2 text-right font-medium">{copy.promqlMaxCol}</th>
            <th className="px-3 py-2 text-right font-medium">{copy.promqlLastCol}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {series.map((item) => {
            const minV = Math.min(...item.points)
            const maxV = Math.max(...item.points)
            const lastV = item.points[item.points.length - 1] ?? 0
            return (
              <tr
                key={item.id}
                onMouseEnter={() => onHover(item.id)}
                onMouseLeave={() => onHover(null)}
                className={highlightedId === item.id ? "bg-panel-inset" : undefined}
              >
                <td className="px-3 py-2 font-mono text-ink">
                  <span className="inline-flex items-center gap-2">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: item.color }} aria-hidden="true" />
                    <span className="break-all">{item.name}</span>
                  </span>
                </td>
                <td className="px-3 py-2 text-right font-mono tabular-nums text-muted">{formatMetricValue(minV, item.unit)}</td>
                <td className="px-3 py-2 text-right font-mono tabular-nums text-muted">{formatMetricValue(maxV, item.unit)}</td>
                <td className="px-3 py-2 text-right font-mono font-medium tabular-nums text-ink">{formatMetricValue(lastV, item.unit)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function PromqlExplorerPanel({
  locale,
  copy,
  query,
  submittedQuery,
  mode,
  range,
  onQueryChange,
  onSubmitQuery,
  onModeChange,
  onRangeChange,
}: {
  locale: "en" | "zh"
  copy: ObsCopy
  query: string
  submittedQuery: string
  mode: PromqlExploreMode
  range: MetricRange
  onQueryChange: (val: string) => void
  onSubmitQuery: (val: string) => void
  onModeChange: (val: PromqlExploreMode) => void
  onRangeChange: (val: MetricRange) => void
}) {
  const [highlightedId, setHighlightedId] = useState<string | null>(null)
  const series = useMemo(() => evaluatePromqlQuery(submittedQuery, range), [range, submittedQuery])

  const instantColumns: DataTableColumn<PromqlSeriesData>[] = [
    {
      id: "series",
      header: copy.promqlSeriesCol,
      accessor: (r) => r.name,
      cell: (r) => <span className="font-mono text-xs font-medium text-ink">{r.name}</span>,
    },
    {
      id: "labels",
      header: copy.promqlLabelsCol,
      hideBelow: "md",
      accessor: (r) => r.labels,
      cell: (r) => <span className="font-mono text-xs text-muted">{r.labels}</span>,
    },
    {
      id: "value",
      header: copy.promqlValueCol,
      align: "right",
      numeric: true,
      accessor: (r) => r.points[r.points.length - 1] ?? 0,
      cell: (r) => (
        <span className="font-mono text-xs font-semibold tabular-nums text-ink">
          {formatMetricValue(r.points[r.points.length - 1] ?? 0, r.unit)}
        </span>
      ),
    },
  ]

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    onSubmitQuery(query)
  }

  return (
    <Card data-testid="promql-explorer-panel">
      <CardHeader className="flex flex-wrap items-center justify-between gap-2 py-3">
        <div className="flex items-center gap-2">
          <Terminal className="h-4 w-4 text-muted" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-ink">{copy.promqlHeading}</h2>
          <Badge tone="neutral">{copy.promqlReadOnly}</Badge>
        </div>
        <span className="font-mono text-[11px] tabular-nums text-muted">12.4 ms</span>
      </CardHeader>
      <CardContent className="space-y-3">
        <form onSubmit={handleSubmit} className="flex flex-col gap-2 lg:flex-row lg:items-center">
          <input
            type="text"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            aria-label={copy.promqlQueryAria}
            data-testid="promql-query-input"
            className="min-w-0 flex-1 rounded-md border border-line bg-panel-inset px-3 py-1.5 font-mono text-xs text-ink focus:outline-none focus:ring-2 focus:ring-accent"
          />
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-md border border-line bg-panel-inset p-0.5">
              {(["range", "instant"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={mode === m}
                  onClick={() => onModeChange(m)}
                  className={`rounded px-2 py-1 text-xs font-medium ${mode === m ? "bg-panel text-accent" : "text-muted hover:text-ink"}`}
                >
                  {m === "range" ? copy.promqlModeRange : copy.promqlModeInstant}
                </button>
              ))}
            </div>
            <select
              value={range}
              onChange={(e) => onRangeChange(e.target.value as MetricRange)}
              aria-label={copy.promqlRangeAria}
              data-testid="promql-range-select"
              className="rounded-md border border-line bg-panel px-2.5 py-1.5 text-xs font-medium text-ink focus:outline-none focus:ring-2 focus:ring-accent"
            >
              <option value="15m">15m</option>
              <option value="1h">1h</option>
              <option value="6h">6h</option>
              <option value="24h">24h</option>
            </select>
            <Button type="submit" size="small">
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              {copy.promqlRunBtn}
            </Button>
          </div>
        </form>

        <div className="flex flex-wrap gap-1.5">
          {PROMQL_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                onQueryChange(preset.expr)
                onSubmitQuery(preset.expr)
              }}
              className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                submittedQuery === preset.expr
                  ? "border-accent/40 bg-accent-soft text-accent"
                  : "border-line bg-panel-inset text-muted hover:text-ink"
              }`}
            >
              {locale === "zh" ? preset.labelZh : preset.label}
            </button>
          ))}
        </div>

        {series.length === 0 ? (
          <StatePanel kind="empty" title={copy.promqlEmptyTitle} description={copy.promqlEmptyDesc} />
        ) : mode === "range" ? (
          <div className="space-y-3">
            <PromqlMultiChart
              series={series}
              range={range}
              highlightedId={highlightedId}
              hoverHint={copy.promqlHoverHint}
            />
            <PromqlSeriesTable series={series} copy={copy} highlightedId={highlightedId} onHover={setHighlightedId} />
          </div>
        ) : (
          <DataTable
            columns={instantColumns}
            rows={series}
            rowKey={(r) => r.id}
            data-testid="promql-instant-table"
          />
        )}
      </CardContent>
    </Card>
  )
}

function ScrapeTargetsPanel({ copy }: { copy: ObsCopy }) {
  const [filter, setFilter] = useState<TargetFilter>("all")
  const filteredTargets = useMemo(() => {
    if (filter === "all") return SCRAPE_TARGETS
    return SCRAPE_TARGETS.filter((t) => t.state === filter)
  }, [filter])

  const upCount = SCRAPE_TARGETS.filter((t) => t.state === "up").length
  const downCount = SCRAPE_TARGETS.length - upCount

  const columns: DataTableColumn<ScrapeTargetItem>[] = [
    { id: "job", header: copy.colJob, accessor: (r) => r.job, cell: (r) => <span className="font-mono text-xs font-medium text-ink">{r.job}</span> },
    { id: "instance", header: copy.colInstance, accessor: (r) => r.instance, cell: (r) => <span className="font-mono text-xs text-muted">{r.instance}</span> },
    {
      id: "endpoint",
      header: copy.colEndpoint,
      hideBelow: "md",
      truncate: true,
      accessor: (r) => r.endpoint,
      cell: (r) => <span className="font-mono text-xs text-muted">{r.endpoint}</span>,
    },
    {
      id: "state",
      header: copy.colState,
      accessor: (r) => r.state,
      cell: (r) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <Status
            value={r.state === "up" ? "healthy" : "error"}
            label={r.state === "up" ? copy.stateUp : copy.stateDown}
          />
          {r.lastError ? <span className="text-[11px] text-danger-ink">{r.lastError}</span> : null}
        </div>
      ),
    },
    {
      id: "scrape_ms",
      header: copy.colScrapeMs,
      align: "right",
      numeric: true,
      accessor: (r) => r.scrapeMs ?? 0,
      cell: (r) => <span className="font-mono text-xs tabular-nums text-ink">{r.scrapeMs !== null ? r.scrapeMs.toFixed(1) : "—"}</span>,
    },
  ]

  return (
    <Card data-testid="scrape-targets-panel">
      <CardHeader className="flex flex-wrap items-center justify-between gap-2 py-3">
        <div className="flex items-center gap-2">
          <Server className="h-4 w-4 text-muted" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-ink">{copy.targetsHeading}</h2>
          <Badge tone="success">{upCount} {copy.stateUp}</Badge>
          <Badge tone="danger">{downCount} {copy.stateDown}</Badge>
        </div>
        <div className="inline-flex rounded-md border border-line bg-panel-inset p-0.5">
          {([
            ["all", copy.filterAll],
            ["down", copy.filterDown],
            ["up", copy.filterUp],
          ] as Array<[TargetFilter, string]>).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={filter === id}
              onClick={() => setFilter(id)}
              className={`rounded px-2.5 py-0.5 text-xs font-medium ${filter === id ? "bg-panel text-accent" : "text-muted hover:text-ink"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <DataTable columns={columns} rows={filteredTargets} rowKey={(r) => r.id} data-testid="scrape-targets-table" />
      </CardContent>
    </Card>
  )
}

function LogVolumeHistogram({
  copy,
  activeBucketId,
  onToggleBucket,
}: {
  copy: ObsCopy
  activeBucketId: string
  onToggleBucket: (bucketId: string) => void
}) {
  const [hoveredBucket, setHoveredBucket] = useState<LogHistogramBucket | null>(null)
  const totals = useMemo(() => {
    return LOG_BUCKETS.reduce(
      (acc, b) => ({
        total: acc.total + b.error + b.warn + b.info,
        error: acc.error + b.error,
        warn: acc.warn + b.warn,
      }),
      { total: 0, error: 0, warn: 0 },
    )
  }, [])
  const maxBucket = Math.max(...LOG_BUCKETS.map((b) => b.error + b.warn + b.info), 1)
  const inspected = hoveredBucket ?? (activeBucketId ? LOG_BUCKETS.find((b) => b.id === activeBucketId) ?? null : null)

  return (
    <Card data-testid="log-volume-histogram">
      <CardHeader className="flex flex-wrap items-center justify-between gap-2 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-semibold text-ink">{copy.logVolumeHeading}</h2>
          <Badge tone="neutral">{copy.logVolumeTotal}: {totals.total}</Badge>
          <Badge tone="danger">{copy.logVolumeErrors}: {totals.error}</Badge>
          <Badge tone="warning">{copy.logVolumeWarns}: {totals.warn}</Badge>
        </div>
        <div className="flex min-h-[1.5rem] flex-wrap items-center gap-2 text-[11px] text-muted">
          {inspected ? (
            <span className="font-mono tabular-nums text-ink" data-testid="log-histogram-tooltip">
              {inspected.label} · E:{inspected.error} W:{inspected.warn} I:{inspected.info}
            </span>
          ) : null}
          {activeBucketId ? (
            <Button type="button" variant="secondary" size="small" onClick={() => onToggleBucket(activeBucketId)}>
              {copy.logClearBucket}
            </Button>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="space-y-2 py-3">
        <div className="grid h-24 grid-cols-12 items-end gap-1.5 rounded-md border border-line bg-panel-inset px-2.5 pt-3 pb-2">
          {LOG_BUCKETS.map((b) => {
            const sum = b.error + b.warn + b.info
            const pct = Math.max(8, Math.round((sum / maxBucket) * 100))
            const errPct = sum > 0 ? Math.round((b.error / sum) * 100) : 0
            const warnPct = sum > 0 ? Math.round((b.warn / sum) * 100) : 0
            const infoPct = Math.max(0, 100 - errPct - warnPct)
            const selected = activeBucketId === b.id
            return (
              <button
                key={b.id}
                type="button"
                aria-label={`${b.label} (${sum})`}
                aria-pressed={selected}
                data-testid={`log-bucket-${b.id}`}
                onMouseEnter={() => setHoveredBucket(b)}
                onMouseLeave={() => setHoveredBucket(null)}
                onFocus={() => setHoveredBucket(b)}
                onClick={() => onToggleBucket(b.id)}
                className={`flex h-full flex-col justify-end rounded-sm p-0.5 transition-colors ${
                  selected ? "bg-accent-soft ring-1 ring-accent" : "hover:bg-neutral-soft"
                }`}
              >
                <span className="flex w-full flex-col overflow-hidden rounded-xs" style={{ height: `${pct}%` }}>
                  {b.error > 0 ? <span className="w-full bg-danger" style={{ height: `${Math.max(errPct, 6)}%` }} /> : null}
                  {b.warn > 0 ? <span className="w-full bg-warning" style={{ height: `${Math.max(warnPct, 6)}%` }} /> : null}
                  <span className="w-full bg-info/75" style={{ height: `${infoPct}%` }} />
                </span>
              </button>
            )
          })}
        </div>
        <div className="flex justify-between font-mono text-[10px] tabular-nums text-muted">
          <span>{LOG_BUCKETS[0].label}</span>
          <span>{LOG_BUCKETS[5].label}</span>
          <span>{LOG_BUCKETS[LOG_BUCKETS.length - 1].label}</span>
        </div>
      </CardContent>
    </Card>
  )
}

function activeFilterChips(filters: LogFiltersState): Array<{ key: keyof LogFiltersState; label: string; resetValue: string }> {
  const chips: Array<{ key: keyof LogFiltersState; label: string; resetValue: string }> = []
  if (filters.level !== "all") chips.push({ key: "level", label: `level=${filters.level}`, resetValue: "all" })
  if (filters.namespace !== "all") chips.push({ key: "namespace", label: `namespace=${filters.namespace}`, resetValue: "all" })
  if (filters.app) chips.push({ key: "app", label: `app=${filters.app}`, resetValue: "" })
  if (filters.pod) chips.push({ key: "pod", label: `pod=${filters.pod}`, resetValue: "" })
  if (filters.traceId) chips.push({ key: "traceId", label: `trace_id=${filters.traceId}`, resetValue: "" })
  if (filters.bucketId) chips.push({ key: "bucketId", label: `bucket=${filters.bucketId}`, resetValue: "" })
  if (filters.search.trim()) chips.push({ key: "search", label: `q=${filters.search.trim()}`, resetValue: "" })
  return chips
}

function matchesLogSelects(entry: StructuredLogEntry, filters: LogFiltersState): boolean {
  const checks: Array<[string, string | undefined, string]> = [
    [filters.level, entry.level, "all"],
    [filters.namespace, entry.namespace, "all"],
    [filters.app, entry.app, ""],
    [filters.pod, entry.pod, ""],
    [filters.traceId, entry.traceId, ""],
    [filters.bucketId, entry.bucketId, ""],
  ]
  return checks.every(([expected, actual, wildcard]) => !expected || expected === wildcard || actual === expected)
}

function matchesLogText(entry: StructuredLogEntry, query: string): boolean {
  if (!query) return true
  const haystack = `${entry.pod} ${entry.namespace} ${entry.app} ${entry.message} ${Object.entries(entry.fields).map(([k, v]) => `${k}=${v}`).join(" ")}`.toLowerCase()
  return haystack.includes(query)
}

function logLevelBadgeTone(level: StructuredLogEntry["level"]): NonNullable<BadgeProps["tone"]> {
  if (level === "ERROR") return "danger"
  if (level === "WARN") return "warning"
  return "info"
}

function StructuredLogRow({
  entry,
  expanded,
  copy,
  onToggleExpand,
  onApplyLabelFilter,
  onApplyFieldFilter,
  onOpenTrace,
}: {
  entry: StructuredLogEntry
  expanded: boolean
  copy: ObsCopy
  onToggleExpand: () => void
  onApplyLabelFilter: (patch: Partial<LogFiltersState>) => void
  onApplyFieldFilter: (keyword: string) => void
  onOpenTrace: (traceId: string) => void
}) {
  const labelsList: Array<{ key: string; value: string; patch: Partial<LogFiltersState> }> = [
    { key: "namespace", value: entry.namespace, patch: { namespace: entry.namespace } },
    { key: "app", value: entry.app, patch: { app: entry.app } },
    { key: "pod", value: entry.pod, patch: { pod: entry.pod } },
    { key: "level", value: entry.level, patch: { level: entry.level } },
  ]

  return (
    <div className="border-b border-line last:border-b-0" data-testid={`log-row-${entry.id}`}>
      <div className="flex flex-wrap items-center gap-2 px-3.5 py-2 text-xs hover:bg-panel-inset/70">
        <button
          type="button"
          onClick={onToggleExpand}
          aria-expanded={expanded}
          data-testid={`log-expand-${entry.id}`}
          className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-left"
        >
          {expanded ? <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />}
          <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted">{entry.displayTime}</span>
          <Badge tone={logLevelBadgeTone(entry.level)}>{entry.level}</Badge>
          <span className="shrink-0 font-mono text-[11px] text-muted">{entry.pod}</span>
          <span className="min-w-0 flex-1 break-all font-mono text-xs text-ink">{entry.message}</span>
        </button>
        {entry.traceId ? (
          <button
            type="button"
            onClick={() => onOpenTrace(entry.traceId!)}
            data-testid={`log-trace-pill-${entry.id}`}
            className="inline-flex shrink-0 items-center gap-1 rounded border border-info/30 bg-info-soft px-2 py-0.5 font-mono text-[11px] font-medium text-info-ink hover:brightness-95"
            title={entry.traceId}
          >
            <GitBranch className="h-3 w-3" aria-hidden="true" />
            trace:{entry.traceId.slice(0, 8)}
          </button>
        ) : null}
      </div>

      {expanded ? (
        <div className="space-y-2.5 border-t border-line/70 bg-panel-inset px-4 py-3 text-xs" data-testid={`log-detail-${entry.id}`}>
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-muted">{copy.logLabelsHeading}</div>
            <div className="flex flex-wrap gap-1.5">
              {labelsList.map((lbl) => (
                <button
                  key={lbl.key}
                  type="button"
                  onClick={() => onApplyLabelFilter(lbl.patch)}
                  className="inline-flex items-center gap-1 rounded border border-line bg-panel px-2 py-0.5 font-mono text-[11px] text-ink hover:border-accent/50 hover:text-accent"
                >
                  <span>{lbl.key}={lbl.value}</span>
                  <Plus className="h-3 w-3 text-accent" aria-hidden="true" />
                  <span className="text-accent">{copy.logAddFilter}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-muted">{copy.logFieldsHeading}</div>
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(entry.fields).map(([k, v]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => onApplyFieldFilter(v)}
                  className="inline-flex items-center gap-1 rounded border border-line bg-panel px-2 py-0.5 font-mono text-[11px] text-ink hover:border-accent/50 hover:text-accent"
                >
                  <span className="text-muted">{k}=</span>
                  <span>{v}</span>
                  <span className="text-accent">{copy.logAddFilter}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

function LogsExplorerPanel({
  copy,
  filters,
  onFiltersChange,
  onOpenTrace,
}: {
  copy: ObsCopy
  filters: LogFiltersState
  onFiltersChange: (next: LogFiltersState) => void
  onOpenTrace: (traceId: string) => void
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const chips = activeFilterChips(filters)
  const q = filters.search.trim().toLowerCase()

  const visibleLogs = useMemo(
    () => DEMO_LOGS.filter((entry) => matchesLogSelects(entry, filters) && matchesLogText(entry, q)),
    [filters, q],
  )

  return (
    <div className="space-y-4">
      <LogVolumeHistogram
        copy={copy}
        activeBucketId={filters.bucketId}
        onToggleBucket={(id) => onFiltersChange({ ...filters, bucketId: filters.bucketId === id ? "" : id })}
      />

      <Card>
        <CardHeader className="space-y-2.5 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filters.level}
              onChange={(e) => onFiltersChange({ ...filters, level: e.target.value })}
              aria-label={copy.logLevelAria}
              className="rounded-md border border-line bg-panel px-2.5 py-1 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-accent"
            >
              <option value="all">{copy.filterAll}</option>
              <option value="ERROR">ERROR</option>
              <option value="WARN">WARN</option>
              <option value="INFO">INFO</option>
            </select>
            <select
              value={filters.namespace}
              onChange={(e) => onFiltersChange({ ...filters, namespace: e.target.value })}
              aria-label={copy.logNamespaceAria}
              className="rounded-md border border-line bg-panel px-2.5 py-1 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-accent"
            >
              <option value="all">{copy.filterAll}</option>
              {["checkout", "payments", "platform", "monitoring"].map((ns) => (
                <option key={ns} value={ns}>{ns}</option>
              ))}
            </select>
            <div className="flex min-w-[11rem] flex-1 items-center gap-1.5 rounded-md border border-line bg-panel-inset px-2.5 py-1">
              <Search className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
              <input
                type="search"
                value={filters.search}
                onChange={(e) => onFiltersChange({ ...filters, search: e.target.value })}
                placeholder={copy.logSearchPlaceholder}
                aria-label={copy.logSearchAria}
                className="w-full bg-transparent text-xs text-ink placeholder:text-muted focus:outline-none"
              />
            </div>
            <span className="text-xs font-medium tabular-nums text-muted" data-testid="logs-count">
              {visibleLogs.length} / {DEMO_LOGS.length}
            </span>
          </div>

          {chips.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5" data-testid="log-active-filters">
              {chips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => onFiltersChange({ ...filters, [chip.key]: chip.resetValue })}
                  className="inline-flex items-center gap-1 rounded border border-accent/35 bg-accent-soft px-2 py-0.5 font-mono text-[11px] font-medium text-accent"
                >
                  <span>{chip.label}</span>
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              ))}
              <Button type="button" variant="ghost" size="small" onClick={() => onFiltersChange(EMPTY_LOG_FILTERS)}>
                {copy.logClearFilters}
              </Button>
            </div>
          ) : null}
        </CardHeader>
        <CardContent className="p-0" data-testid="logs-list">
          {visibleLogs.length === 0 ? (
            <div className="p-4">
              <StatePanel
                kind="empty"
                title={copy.logEmptyTitle}
                description={copy.logEmptyDesc}
                action={
                  <Button type="button" variant="secondary" size="small" onClick={() => onFiltersChange(EMPTY_LOG_FILTERS)}>
                    {copy.logClearFilters}
                  </Button>
                }
              />
            </div>
          ) : (
            visibleLogs.map((entry) => (
              <StructuredLogRow
                key={entry.id}
                entry={entry}
                expanded={expandedId === entry.id}
                copy={copy}
                onToggleExpand={() => setExpandedId((prev) => (prev === entry.id ? null : entry.id))}
                onApplyLabelFilter={(patch) => onFiltersChange({ ...filters, ...patch })}
                onApplyFieldFilter={(keyword) => onFiltersChange({ ...filters, search: keyword })}
                onOpenTrace={onOpenTrace}
              />
            ))
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function SpanGanttRow({
  span,
  totalMs,
  selected,
  onSelect,
}: {
  span: DemoTraceSpan
  totalMs: number
  selected: boolean
  onSelect: () => void
}) {
  const safeTotal = totalMs > 0 ? totalMs : 1
  const leftPct = Math.min(98, Math.max(0, (span.startOffsetMs / safeTotal) * 100))
  const widthPct = Math.max(2, Math.min(100 - leftPct, (span.durationMs / safeTotal) * 100))
  const barColor = span.status === "error" ? "bg-danger" : (SERVICE_COLOR_PALETTE[span.serviceName] ?? "bg-accent")
  const dotColor = SERVICE_COLOR_PALETTE[span.serviceName] ?? "bg-accent"

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      data-testid={`waterfall-span-${span.spanId}`}
      className={`grid w-full grid-cols-1 items-center gap-2 border-b border-line px-3.5 py-2 text-left text-xs transition-colors last:border-b-0 sm:grid-cols-[16rem_minmax(0,1fr)] ${
        selected ? "bg-accent-soft/45" : "hover:bg-panel-inset"
      }`}
    >
      <div className="flex min-w-0 items-center gap-1.5" style={{ paddingLeft: `${span.depth * 14}px` }}>
        <span className={`h-2 w-2 shrink-0 rounded-full ${dotColor}`} aria-hidden="true" />
        <span className="shrink-0 font-semibold text-ink">{span.serviceName}</span>
        <span className="shrink-0 text-muted" aria-hidden="true">·</span>
        <span className="min-w-0 truncate font-mono text-muted" title={span.operationName}>
          {span.operationName}
        </span>
        {span.status === "error" ? <Badge tone="danger">err</Badge> : null}
      </div>

      <div className="flex min-w-0 items-center gap-2.5">
        <div className="relative h-4 min-w-0 flex-1 overflow-hidden rounded bg-panel-inset">
          <span className="absolute inset-y-0 left-1/4 border-l border-line/60" aria-hidden="true" />
          <span className="absolute inset-y-0 left-1/2 border-l border-line/60" aria-hidden="true" />
          <span className="absolute inset-y-0 left-3/4 border-l border-line/60" aria-hidden="true" />
          <span
            className={`absolute top-1 bottom-1 rounded-sm ${barColor}`}
            style={{ left: `${leftPct.toFixed(1)}%`, width: `${widthPct.toFixed(1)}%` }}
          />
        </div>
        <span className="w-[4.5rem] shrink-0 text-right font-mono text-[11px] tabular-nums text-ink">
          {span.durationMs.toFixed(1)} ms
        </span>
      </div>
    </button>
  )
}

function SpanInspectorCard({
  span,
  traceId,
  copy,
  onCorrelatedLogs,
}: {
  span: DemoTraceSpan
  traceId: string
  copy: ObsCopy
  onCorrelatedLogs: (span: DemoTraceSpan, traceId: string) => void
}) {
  return (
    <Card data-testid="span-inspector-panel">
      <CardHeader className="flex flex-wrap items-center justify-between gap-2 py-2.5">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-ink">{span.serviceName}</span>
            <span className="font-mono text-xs text-muted">{span.operationName}</span>
            <Status value={span.status === "error" ? "error" : "ok"} />
          </div>
          <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] tabular-nums text-muted">
            <span>span={span.spanId}</span>
            <span>{copy.waterfallParent}={span.parentSpanId ?? copy.waterfallRoot}</span>
            <span>{copy.waterfallOffset}={span.startOffsetMs.toFixed(1)} ms</span>
            <span>{span.durationMs.toFixed(1)} ms</span>
          </div>
        </div>
        <Button type="button" variant="secondary" size="small" onClick={() => onCorrelatedLogs(span, traceId)}>
          <Layers className="h-3.5 w-3.5" aria-hidden="true" />
          {copy.waterfallCorrelatedLogs}
        </Button>
      </CardHeader>
      <CardContent className="space-y-2.5 py-3 text-xs">
        {span.statusMessage ? (
          <p className="rounded border border-danger/25 bg-danger-soft px-2.5 py-1.5 font-mono text-danger-ink">
            {span.statusMessage}
          </p>
        ) : null}
        <div className="text-[11px] font-semibold text-muted">{copy.waterfallAttrs}</div>
        <dl className="divide-y divide-line rounded-md border border-line bg-panel-inset">
          {Object.entries(span.attributes).map(([k, v]) => (
            <div key={k} className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 font-mono text-[11px]">
              <dt className="text-muted">{k}</dt>
              <dd className="break-all text-ink">{v}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  )
}

function TraceWaterfallSheet({
  trace,
  selectedSpanId,
  copy,
  onSelectSpan,
  onCorrelatedLogs,
  onClose,
}: {
  trace: DemoTrace | null
  selectedSpanId: string | null
  copy: ObsCopy
  onSelectSpan: (spanId: string) => void
  onCorrelatedLogs: (span: DemoTraceSpan, traceId: string) => void
  onClose: () => void
}) {
  const activeSpan = trace ? (trace.spans.find((s) => s.spanId === selectedSpanId) ?? trace.spans[0] ?? null) : null

  return (
    <Sheet
      open={trace !== null}
      onClose={onClose}
      title={trace ? `${trace.rootService} · ${trace.rootOperation}` : ""}
      meta={
        trace
          ? `${trace.traceId} · ${trace.durationMs.toFixed(1)} ms · ${trace.spanCount} ${copy.waterfallSpans} · ${trace.errorCount} ${copy.waterfallErrors}`
          : undefined
      }
      size="xl"
      data-testid="trace-waterfall-sheet"
    >
      {trace ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {trace.services.map((svc) => (
              <span key={svc} className="inline-flex items-center gap-1.5 rounded border border-line bg-panel-inset px-2 py-0.5 text-[11px] font-medium text-ink">
                <span className={`h-2 w-2 rounded-full ${SERVICE_COLOR_PALETTE[svc] ?? "bg-accent"}`} aria-hidden="true" />
                {svc}
              </span>
            ))}
          </div>

          <div className="overflow-hidden rounded-lg border border-line bg-panel" data-testid="trace-waterfall-gantt">
            <div className="hidden grid-cols-[16rem_minmax(0,1fr)] items-center gap-2 border-b border-line bg-panel-inset px-3.5 py-2 text-[11px] font-medium text-muted sm:grid">
              <span>{copy.waterfallRulerLabel}</span>
              <div className="flex items-center justify-between pr-[5rem] font-mono tabular-nums">
                <span>0 ms</span>
                <span>{(trace.durationMs * 0.25).toFixed(0)} ms</span>
                <span>{(trace.durationMs * 0.5).toFixed(0)} ms</span>
                <span>{(trace.durationMs * 0.75).toFixed(0)} ms</span>
                <span>{trace.durationMs.toFixed(1)} ms</span>
              </div>
            </div>
            {trace.spans.map((span) => (
              <SpanGanttRow
                key={span.spanId}
                span={span}
                totalMs={trace.durationMs}
                selected={activeSpan?.spanId === span.spanId}
                onSelect={() => onSelectSpan(span.spanId)}
              />
            ))}
          </div>

          {activeSpan ? (
            <SpanInspectorCard span={activeSpan} traceId={trace.traceId} copy={copy} onCorrelatedLogs={onCorrelatedLogs} />
          ) : null}
        </div>
      ) : null}
    </Sheet>
  )
}

function TracesPanel({
  copy,
  serviceFilter,
  onServiceFilterChange,
  onSelectTrace,
}: {
  copy: ObsCopy
  serviceFilter: string
  onServiceFilterChange: (service: string) => void
  onSelectTrace: (traceId: string) => void
}) {
  const [status, setStatus] = useState<"all" | "error" | "ok">("all")
  const [minDuration, setMinDuration] = useState("")
  const [lookupId, setLookupId] = useState("")
  const [lookupMissing, setLookupMissing] = useState(false)

  const services = useMemo(() => {
    const all = new Set<string>()
    for (const trace of DEMO_TRACES) {
      for (const svc of trace.services) all.add(svc)
    }
    return Array.from(all).sort()
  }, [])

  const minMs = Number(minDuration)
  const filteredTraces = useMemo(() => {
    return DEMO_TRACES.filter((trace) => {
      if (serviceFilter !== "all" && !trace.services.includes(serviceFilter)) return false
      if (status === "error" && trace.errorCount === 0) return false
      if (status === "ok" && trace.errorCount > 0) return false
      if (minDuration.trim() && Number.isFinite(minMs) && trace.durationMs < minMs) return false
      return true
    })
  }, [minDuration, minMs, serviceFilter, status])

  const maxDuration = Math.max(...DEMO_TRACES.map((t) => t.durationMs), 1)
  const columns: DataTableColumn<DemoTrace>[] = [
    {
      id: "trace_id",
      header: copy.colTraceId,
      accessor: (r) => r.traceId,
      cell: (r) => <span className="font-mono text-xs font-medium text-accent">{r.traceId.slice(0, 12)}</span>,
    },
    {
      id: "service",
      header: copy.colService,
      accessor: (r) => r.rootService,
      cell: (r) => (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink">
          <span className={`h-2 w-2 rounded-full ${SERVICE_COLOR_PALETTE[r.rootService] ?? "bg-accent"}`} aria-hidden="true" />
          {r.rootService}
        </span>
      ),
    },
    {
      id: "operation",
      header: copy.colOperation,
      truncate: true,
      accessor: (r) => r.rootOperation,
      cell: (r) => <span className="font-mono text-xs text-ink">{r.rootOperation}</span>,
    },
    {
      id: "spans",
      header: copy.colSpans,
      hideBelow: "sm",
      numeric: true,
      accessor: (r) => r.spanCount,
      cell: (r) => (
        <span className="inline-flex items-center gap-1.5 font-mono text-xs tabular-nums">
          <span>{r.spanCount}</span>
          {r.errorCount > 0 ? <Badge tone="danger">{r.errorCount} err</Badge> : null}
        </span>
      ),
    },
    {
      id: "duration",
      header: copy.colDuration,
      align: "right",
      numeric: true,
      accessor: (r) => r.durationMs,
      cell: (r) => {
        const pct = Math.max(6, Math.round((r.durationMs / maxDuration) * 100))
        return (
          <div className="inline-flex items-center justify-end gap-2">
            <span className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-neutral-soft md:inline-block">
              <span className={`block h-full rounded-full ${r.errorCount > 0 ? "bg-danger" : "bg-accent"}`} style={{ width: `${pct}%` }} />
            </span>
            <span className="font-mono text-xs font-medium tabular-nums text-ink">{r.durationMs.toFixed(1)} ms</span>
          </div>
        )
      },
    },
    {
      id: "status",
      header: copy.colStatus,
      accessor: (r) => (r.errorCount > 0 ? "error" : "ok"),
      cell: (r) => <Status value={r.errorCount > 0 ? "error" : "ok"} />,
    },
  ]

  const handleLookup = (event: FormEvent) => {
    event.preventDefault()
    const trimmed = lookupId.trim().toLowerCase()
    const match = DEMO_TRACES.find((t) => t.traceId.toLowerCase().startsWith(trimmed))
    if (!trimmed || !match) {
      setLookupMissing(true)
      return
    }
    setLookupMissing(false)
    onSelectTrace(match.traceId)
  }

  return (
    <div className="space-y-4">
      <Card data-testid="traces-filter-bar">
        <CardHeader className="flex flex-row items-center justify-between gap-2 py-2.5">
          <h2 className="text-sm font-semibold text-ink">{copy.tracesHeading}</h2>
          <span className="text-xs text-muted tabular-nums">{filteredTraces.length}</span>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-2.5 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={serviceFilter}
              onChange={(e) => onServiceFilterChange(e.target.value)}
              aria-label={copy.tracesServiceAria}
              className="rounded-md border border-line bg-panel px-2.5 py-1.5 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-accent"
            >
              <option value="all">{copy.tracesAllServices}</option>
              {services.map((svc) => (
                <option key={svc} value={svc}>{svc}</option>
              ))}
            </select>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as "all" | "error" | "ok")}
              aria-label={copy.tracesStatusAria}
              className="rounded-md border border-line bg-panel px-2.5 py-1.5 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-accent"
            >
              <option value="all">{copy.tracesStatusAll}</option>
              <option value="error">{copy.tracesStatusError}</option>
              <option value="ok">{copy.tracesStatusOk}</option>
            </select>
            <input
              type="number"
              min={0}
              value={minDuration}
              onChange={(e) => setMinDuration(e.target.value)}
              placeholder={copy.tracesMinMsPlaceholder}
              aria-label={copy.tracesMinMsAria}
              className="w-24 rounded-md border border-line bg-panel-inset px-2.5 py-1.5 font-mono text-xs tabular-nums text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </div>

          <form onSubmit={handleLookup} className="flex items-center gap-1.5">
            <input
              type="text"
              value={lookupId}
              onChange={(e) => {
                setLookupId(e.target.value)
                setLookupMissing(false)
              }}
              placeholder={copy.tracesLookupPlaceholder}
              aria-label={copy.tracesLookupAria}
              className="w-40 rounded-md border border-line bg-panel-inset px-2.5 py-1.5 font-mono text-xs text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent"
            />
            <Button type="submit" variant="secondary" size="small">
              {copy.tracesInspectBtn}
            </Button>
          </form>
        </CardContent>
      </Card>

      {lookupMissing ? (
        <p role="status" className="rounded-md border border-warning/30 bg-warning-soft px-3 py-2 text-xs text-warning-ink">
          {copy.tracesNotFound}
        </p>
      ) : null}

      <DataTable
        columns={columns}
        rows={filteredTraces}
        rowKey={(r) => r.traceId}
        onRowClick={(row) => onSelectTrace(row.traceId)}
        emptyTitle={copy.tracesEmptyTitle}
        emptyDescription={copy.tracesEmptyDesc}
        data-testid="traces-table"
      />
    </div>
  )
}

function matchesRuleFilter(rule: PrometheusRuleItem, filter: RuleFilter): boolean {
  if (filter === "all") return true
  if (filter === "healthy") return rule.state === "inactive"
  return rule.state === filter
}

function ruleStateNode(rule: PrometheusRuleItem, copy: ObsCopy) {
  if (rule.state === "firing") return <Status value="firing" />
  if (rule.state === "pending") return <Status value="pending" />
  if (rule.state === "recording") return <Status value="ok" tone="info" label={copy.rulesStateRecording} />
  return <Status value="healthy" label={copy.rulesStateHealthy} />
}

function PrometheusRulesMatrix({
  copy,
  onRunPromql,
}: {
  copy: ObsCopy
  onRunPromql: (expr: string) => void
}) {
  const [filter, setFilter] = useState<RuleFilter>("all")
  const filteredRules = useMemo(() => PROMETHEUS_RULES.filter((r) => matchesRuleFilter(r, filter)), [filter])

  const columns: DataTableColumn<PrometheusRuleItem>[] = [
    {
      id: "name",
      header: copy.rulesColName,
      accessor: (r) => r.name,
      cell: (r) => <span className="font-semibold text-ink">{r.name}</span>,
    },
    {
      id: "group",
      header: copy.rulesColGroup,
      hideBelow: "md",
      accessor: (r) => r.group,
      cell: (r) => <span className="font-mono text-xs text-muted">{r.group}</span>,
    },
    {
      id: "kind",
      header: copy.rulesColKind,
      accessor: (r) => r.kind,
      cell: (r) => <Badge tone={r.kind === "alerting" ? "warning" : "info"}>{r.kind === "alerting" ? copy.rulesKindAlerting : copy.rulesKindRecording}</Badge>,
    },
    {
      id: "state",
      header: copy.rulesColState,
      accessor: (r) => r.state,
      cell: (r) => ruleStateNode(r, copy),
    },
    {
      id: "severity",
      header: copy.rulesColSeverity,
      hideBelow: "sm",
      accessor: (r) => r.severity,
      cell: (r) => <span className="font-mono text-xs text-muted">{r.severity}</span>,
    },
    {
      id: "duration",
      header: copy.rulesColDuration,
      hideBelow: "lg",
      numeric: true,
      accessor: (r) => r.durationLabel,
      cell: (r) => <span className="font-mono text-xs tabular-nums text-muted">{r.durationLabel}</span>,
    },
    {
      id: "expr",
      header: copy.rulesColExpr,
      hideBelow: "xl",
      truncate: true,
      accessor: (r) => r.expr,
      cell: (r) => <span className="font-mono text-xs text-muted">{r.expr}</span>,
    },
    {
      id: "action",
      header: copy.rulesColAction,
      align: "right",
      nowrap: true,
      cell: (r) => (
        <Button type="button" variant="secondary" size="small" onClick={() => onRunPromql(r.expr)}>
          <Play className="h-3 w-3" aria-hidden="true" />
          {copy.runInPromql}
        </Button>
      ),
    },
  ]

  const filterButtons: Array<[RuleFilter, string]> = [
    ["all", copy.rulesAll],
    ["firing", copy.rulesFiring],
    ["pending", copy.rulesPending],
    ["healthy", copy.rulesHealthy],
    ["recording", copy.rulesRecording],
  ]

  return (
    <Card data-testid="rules-matrix-panel">
      <CardHeader className="flex flex-wrap items-center justify-between gap-2 py-3">
        <h2 className="text-sm font-semibold text-ink">{copy.rulesHeading}</h2>
        <div className="flex flex-wrap gap-1 rounded-md border border-line bg-panel-inset p-0.5">
          {filterButtons.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={filter === id}
              onClick={() => setFilter(id)}
              className={`rounded px-2 py-0.5 text-xs font-medium ${filter === id ? "bg-panel text-accent" : "text-muted hover:text-ink"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <DataTable
          columns={columns}
          rows={filteredRules}
          rowKey={(r) => r.id}
          searchable
          searchPlaceholder={copy.rulesSearchPlaceholder}
          data-testid="rules-matrix-table"
        />
      </CardContent>
    </Card>
  )
}

function IncidentTriageSheet({
  open,
  copy,
  pathFor,
  onClose,
}: {
  open: boolean
  copy: ObsCopy
  pathFor: (path: string) => string
  onClose: () => void
}) {
  const correlations = [
    { id: "k8s", title: copy.triageK8s, desc: copy.triageK8sDesc, badge: "OOMKilled · 137", tone: "danger" as const, to: "/p/kubernetes" },
    { id: "gitops", title: copy.triageGitops, desc: copy.triageGitopsDesc, badge: "OutOfSync", tone: "warning" as const, to: "/p/gitops_argocd" },
    { id: "proxmox", title: copy.triageProxmox, desc: copy.triageProxmoxDesc, badge: "pve-prod-01", tone: "success" as const, to: "/p/proxmox" },
  ]
  return (
    <Sheet open={open} onClose={onClose} title={`${copy.firingTitle} · ${copy.triageTitle}`} meta={copy.firingTarget} size="lg">
      <div className="space-y-3">
        {correlations.map((entry) => (
          <Card key={entry.id}>
            <CardContent className="space-y-2 py-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-ink">{entry.title}</span>
                <Badge tone={entry.tone}>{entry.badge}</Badge>
              </div>
              <p className="text-muted">{entry.desc}</p>
              <Link to={pathFor(entry.to)} className="inline-flex items-center gap-1 font-medium text-accent hover:underline">
                {copy.openPlugin}
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            </CardContent>
          </Card>
        ))}
      </div>
    </Sheet>
  )
}

function AlertsAndRulesPanel({
  copy,
  onOpenTriage,
  onRunPromql,
}: {
  copy: ObsCopy
  onOpenTriage: () => void
  onRunPromql: (expr: string) => void
}) {
  return (
    <div className="space-y-4">
      <Card className="border-warning/30">
        <CardContent className="space-y-2 py-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Status value="firing" />
              <span className="font-semibold text-ink">{copy.firingTitle}</span>
              <Badge tone="warning">warning</Badge>
            </div>
            <Button type="button" variant="secondary" size="small" onClick={onOpenTriage}>
              <Bell className="h-3.5 w-3.5" aria-hidden="true" />
              {copy.triage}
            </Button>
          </div>
          <p className="font-mono text-muted">{copy.firingTarget}</p>
          <p className="text-ink">{copy.firingDesc}</p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-2 py-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Badge tone="neutral">{copy.silenced}</Badge>
              <span className="font-semibold text-ink">NodeDiskMaintenance</span>
            </div>
            <span className="text-muted">{copy.silenceMeta}</span>
          </div>
          <p className="text-muted">{copy.silenceDesc}</p>
        </CardContent>
      </Card>

      <PrometheusRulesMatrix copy={copy} onRunPromql={onRunPromql} />
    </div>
  )
}

const FLOW_GRAPH_WIDTH = 980
const FLOW_NODE_W = 224
const FLOW_NODE_H = 88
const FLOW_NODE_GAP_Y = 24
const FLOW_HEADER_TOP = 42
const FLOW_BOTTOM_PAD = 24

const FLOW_COL_INDEX: Record<FlowNodeRole, number> = {
  ingress: 0,
  service: 1,
  external: 2,
}

const FLOW_COL_X: Record<FlowNodeRole, number> = {
  ingress: 24,
  service: 378,
  external: 732,
}

interface PositionedFlowNode {
  node: DemoFlowNode
  x: number
  y: number
  cx: number
  cy: number
  colIdx: number
}

interface ComputedFlowEdgeGeometry {
  edge: DemoFlowEdge
  path: string
  labelX: number
  labelY: number
}

interface FlowPodLogCard {
  key: string
  namespace: string
  app?: string
  pod?: string
  search?: string
  title: string
}

function cubicFlowPoint(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const u = 1 - t
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3
}

function flowNodeMatchesQuery(node: DemoFlowNode, q: string): boolean {
  return [node.label, node.namespace, node.workload, node.ports.join(" "), node.podNames.join(" ")]
    .join(" ")
    .toLowerCase()
    .includes(q)
}

function flowEdgeMatchesQuery(edge: DemoFlowEdge, q: string): boolean {
  return [
    edge.source,
    edge.target,
    edge.protocol,
    edge.topDropReason ?? "",
    edge.policyName ?? "",
    edge.ports.join(" "),
    edge.l7Protocols.join(" "),
  ]
    .join(" ")
    .toLowerCase()
    .includes(q)
}

function flowRecordMatchesQuery(flow: DemoFlowRecord, q: string): boolean {
  return [
    flow.sourceLabel,
    flow.sourceNamespace,
    flow.sourcePod ?? "",
    flow.destLabel,
    flow.destNamespace,
    flow.destPod ?? "",
    String(flow.destPort),
    flow.protocol,
    flow.verdict,
    flow.dropReason ?? "",
    flow.l7Summary ?? "",
  ]
    .join(" ")
    .toLowerCase()
    .includes(q)
}

function flowNodeHealthDotClass(node: DemoFlowNode): string {
  if (node.dropped > 0) return "bg-danger"
  if (node.error > 0) return "bg-warning"
  return "bg-success"
}

function flowEdgeColorClass(health: FlowEdgeHealth): string {
  if (health === "dropped") return "text-danger"
  if (health === "warning") return "text-warning"
  return "text-success"
}

function flowEdgePillToneClass(health: FlowEdgeHealth, selected: boolean): string {
  if (health === "dropped") {
    return selected
      ? "border-danger bg-danger text-danger-button-ink"
      : "border-danger/50 bg-danger-soft text-danger-ink"
  }
  if (health === "warning") {
    return selected
      ? "border-warning bg-warning-soft text-warning-ink ring-2 ring-warning/40"
      : "border-warning/50 bg-warning-soft text-warning-ink"
  }
  return selected
    ? "border-accent bg-accent text-accent-ink"
    : "border-line bg-panel text-ink"
}

function flowVerdictBadgeClass(verdict: FlowVerdict, isAnomaly: boolean): string {
  if (verdict === "DROPPED") return "border-danger/40 bg-danger-soft text-danger-ink"
  if (isAnomaly) return "border-warning/40 bg-warning-soft text-warning-ink"
  return "border-success/40 bg-success-soft text-success-ink"
}

function buildFlowGraphLayout(
  nodes: readonly DemoFlowNode[],
  edges: readonly DemoFlowEdge[],
): {
  positions: Map<string, PositionedFlowNode>
  geometries: ComputedFlowEdgeGeometry[]
  graphHeight: number
} {
  const byRole: Record<FlowNodeRole, DemoFlowNode[]> = {
    ingress: [],
    service: [],
    external: [],
  }
  for (const node of nodes) {
    byRole[node.role].push(node)
  }

  const positions = new Map<string, PositionedFlowNode>()
  let maxRows = 1
  for (const role of ["ingress", "service", "external"] as const) {
    const sorted = [...byRole[role]].sort((a, b) => {
      const anomDiff = b.dropped + b.error - (a.dropped + a.error)
      if (anomDiff !== 0) return anomDiff
      if (b.totalFlows !== a.totalFlows) return b.totalFlows - a.totalFlows
      return a.label.localeCompare(b.label)
    })
    maxRows = Math.max(maxRows, sorted.length)
    sorted.forEach((node, idx) => {
      const x = FLOW_COL_X[role]
      const y = FLOW_HEADER_TOP + idx * (FLOW_NODE_H + FLOW_NODE_GAP_Y)
      positions.set(node.id, {
        node,
        x,
        y,
        cx: x + FLOW_NODE_W / 2,
        cy: y + FLOW_NODE_H / 2,
        colIdx: FLOW_COL_INDEX[role],
      })
    })
  }

  const graphHeight = Math.max(256, FLOW_HEADER_TOP + maxRows * (FLOW_NODE_H + FLOW_NODE_GAP_Y) - FLOW_NODE_GAP_Y + FLOW_BOTTOM_PAD)
  const geometries: ComputedFlowEdgeGeometry[] = []
  let sameColCounter = 0

  edges.forEach((edge, idx) => {
    const src = positions.get(edge.source)
    const dst = positions.get(edge.target)
    if (!src || !dst) return

    const tLabel = edge.labelT ?? 0.44 + (idx % 3) * 0.08
    if (src.colIdx < dst.colIdx) {
      const x1 = src.x + FLOW_NODE_W
      const y1 = src.cy
      const x2 = dst.x
      const y2 = dst.cy
      const dx = Math.max(48, (x2 - x1) * 0.48)
      const cx1 = x1 + dx
      const cx2 = x2 - dx
      geometries.push({
        edge,
        path: `M ${x1} ${y1} C ${cx1} ${y1}, ${cx2} ${y2}, ${x2} ${y2}`,
        labelX: cubicFlowPoint(x1, cx1, cx2, x2, tLabel),
        labelY: cubicFlowPoint(y1, y1, y2, y2, tLabel),
      })
      return
    }

    if (src.colIdx > dst.colIdx) {
      const x1 = src.x
      const y1 = src.cy + 12
      const x2 = dst.x + FLOW_NODE_W
      const y2 = dst.cy + 12
      const dx = Math.max(52, (x1 - x2) * 0.48)
      const cx1 = x1 - dx
      const cx2 = x2 + dx
      const cy1 = y1 + 32
      const cy2 = y2 + 32
      geometries.push({
        edge,
        path: `M ${x1} ${y1} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${x2} ${y2}`,
        labelX: cubicFlowPoint(x1, cx1, cx2, x2, tLabel),
        labelY: cubicFlowPoint(y1, cy1, cy2, y2, tLabel),
      })
      return
    }

    const laneOffset = 46 + (sameColCounter % 3) * 18
    sameColCounter += 1
    const curveLeft = src.node.role !== "ingress"
    const x1 = curveLeft ? src.x : src.x + FLOW_NODE_W
    const x2 = curveLeft ? dst.x : dst.x + FLOW_NODE_W
    const y1 = src.cy
    const y2 = dst.cy
    const cx1 = curveLeft ? x1 - laneOffset : x1 + laneOffset
    const cx2 = curveLeft ? x2 - laneOffset : x2 + laneOffset
    geometries.push({
      edge,
      path: `M ${x1} ${y1} C ${cx1} ${y1}, ${cx2} ${y2}, ${x2} ${y2}`,
      labelX: cubicFlowPoint(x1, cx1, cx2, x2, tLabel),
      labelY: cubicFlowPoint(y1, y1, y2, y2, tLabel),
    })
  })

  return { positions, geometries, graphHeight }
}

function buildFlowPodCard(
  node: DemoFlowNode | undefined,
  fallbackNs: string,
  podName: string,
): FlowPodLogCard {
  const filter = node?.logFilter
  return {
    key: `pod:${fallbackNs}:${podName}`,
    namespace: filter?.namespace ?? fallbackNs,
    app: filter?.app,
    pod: filter?.search ? undefined : podName,
    search: filter?.search,
    title: podName,
  }
}

function collectFlowPodTargets(
  selectedNode: DemoFlowNode | null,
  selectedEdge: DemoFlowEdge | null,
  visibleNodes: readonly DemoFlowNode[],
  filteredFlows: readonly DemoFlowRecord[],
): FlowPodLogCard[] {
  const byKey = new Map<string, FlowPodLogCard>()
  const addCard = (card: FlowPodLogCard) => {
    if (!byKey.has(card.key)) byKey.set(card.key, card)
  }

  const nodeTargets = selectedNode
    ? [selectedNode]
    : selectedEdge
      ? visibleNodes.filter((n) => n.id === selectedEdge.source || n.id === selectedEdge.target)
      : visibleNodes

  for (const node of nodeTargets) {
    for (const pod of node.podNames) {
      addCard(buildFlowPodCard(node, node.namespace, pod))
    }
  }

  const visibleById = new Map(visibleNodes.map((n) => [n.id, n]))
  for (const flow of filteredFlows) {
    if (flow.sourcePod) addCard(buildFlowPodCard(visibleById.get(flow.sourceId), flow.sourceNamespace, flow.sourcePod))
    if (flow.destPod) addCard(buildFlowPodCard(visibleById.get(flow.destId), flow.destNamespace, flow.destPod))
  }

  return Array.from(byKey.values())
}

interface FlowFilterCriteria {
  namespaceFilter: string
  hideSystemNoise: boolean
  anomaliesOnly: boolean
  normalizedSearch: string
}

function edgeMatchesNamespace(edge: DemoFlowEdge, namespaceFilter: string, nodeById: Map<string, DemoFlowNode>): boolean {
  if (!namespaceFilter) return true
  return nodeById.get(edge.source)?.namespace === namespaceFilter || nodeById.get(edge.target)?.namespace === namespaceFilter
}

function edgeMatchesBaseFilters(
  edge: DemoFlowEdge,
  criteria: FlowFilterCriteria,
  nodeById: Map<string, DemoFlowNode>,
): boolean {
  if (criteria.hideSystemNoise && edge.isSystemNoise) return false
  if (criteria.anomaliesOnly && edge.dropped === 0 && edge.error === 0) return false
  return edgeMatchesNamespace(edge, criteria.namespaceFilter, nodeById)
}

function nodeMatchesBaseFilters(
  node: DemoFlowNode,
  activeNodeIds: Set<string>,
  criteria: FlowFilterCriteria,
): boolean {
  if (criteria.hideSystemNoise && node.isSystem) return false
  if (activeNodeIds.has(node.id)) return true
  if (criteria.anomaliesOnly && node.dropped === 0 && node.error === 0) return false
  if (criteria.namespaceFilter && node.namespace !== criteria.namespaceFilter) return false
  return !criteria.anomaliesOnly && !criteria.namespaceFilter
}

function filterFlowGraph(
  scaledNodes: readonly DemoFlowNode[],
  scaledEdges: readonly DemoFlowEdge[],
  criteria: FlowFilterCriteria,
  nodeById: Map<string, DemoFlowNode>,
): { visibleNodes: DemoFlowNode[]; visibleEdges: DemoFlowEdge[] } {
  const baseEdges = scaledEdges.filter((edge) => edgeMatchesBaseFilters(edge, criteria, nodeById))
  const activeNodeIds = new Set(baseEdges.flatMap((edge) => [edge.source, edge.target]))
  const baseNodes = scaledNodes.filter((node) => nodeMatchesBaseFilters(node, activeNodeIds, criteria))

  if (!criteria.normalizedSearch) {
    return { visibleNodes: baseNodes, visibleEdges: baseEdges }
  }

  const directNodeIds = new Set(
    baseNodes.filter((n) => flowNodeMatchesQuery(n, criteria.normalizedSearch)).map((n) => n.id),
  )
  const matchingEdges = baseEdges.filter(
    (e) =>
      flowEdgeMatchesQuery(e, criteria.normalizedSearch)
      || directNodeIds.has(e.source)
      || directNodeIds.has(e.target),
  )
  const keepNodeIds = new Set([...directNodeIds, ...matchingEdges.flatMap((e) => [e.source, e.target])])
  return {
    visibleNodes: baseNodes.filter((n) => keepNodeIds.has(n.id)),
    visibleEdges: matchingEdges.filter((e) => keepNodeIds.has(e.source) && keepNodeIds.has(e.target)),
  }
}

function recordMatchesSelection(
  flow: DemoFlowRecord,
  selectedNode: DemoFlowNode | null,
  selectedEdge: DemoFlowEdge | null,
): boolean {
  if (selectedNode) return flow.sourceId === selectedNode.id || flow.destId === selectedNode.id
  if (selectedEdge) return flow.sourceId === selectedEdge.source && flow.destId === selectedEdge.target
  return true
}

function filterFlowRecords(
  records: readonly DemoFlowRecord[],
  criteria: FlowFilterCriteria,
  selectedNode: DemoFlowNode | null,
  selectedEdge: DemoFlowEdge | null,
): DemoFlowRecord[] {
  return records.filter((flow) => {
    if (criteria.hideSystemNoise && flow.isSystemNoise) return false
    if (criteria.anomaliesOnly && !flow.isAnomaly) return false
    if (criteria.namespaceFilter && flow.sourceNamespace !== criteria.namespaceFilter && flow.destNamespace !== criteria.namespaceFilter) {
      return false
    }
    if (!recordMatchesSelection(flow, selectedNode, selectedEdge)) return false
    return !criteria.normalizedSearch || flowRecordMatchesQuery(flow, criteria.normalizedSearch)
  })
}

interface FlowInspectorMetrics {
  protocolPort: string
  verdictLabel: string
  verdictTone: NonNullable<BadgeProps["tone"]>
  policyName: string | null
  rps: string
  errorRate: string
  errorToneClass: string
  p99Latency: string
  logTarget: FlowLogJumpTarget
  traceService: string
}

function resolveVerdictAppearance(
  dropped: number,
  error: number,
  droppedLabel: string,
  mixedLabel: string,
): { label: string; tone: NonNullable<BadgeProps["tone"]>; errorToneClass: string } {
  if (dropped > 0) {
    return { label: droppedLabel, tone: "danger", errorToneClass: "text-danger-ink" }
  }
  if (error > 0) {
    return { label: mixedLabel, tone: "warning", errorToneClass: "text-warning-ink" }
  }
  return { label: "FORWARDED", tone: "success", errorToneClass: "text-success-ink" }
}

function buildFlowInspectorMetrics({
  copy,
  selectedEdge,
  selectedNode,
  summary,
  namespaceFilter,
}: {
  copy: ObsCopy
  selectedEdge: DemoFlowEdge | null
  selectedNode: DemoFlowNode | null
  summary: { totalFlows: number; forwarded: number; dropped: number; error: number; anomalies: number; rps: number }
  namespaceFilter: string
}): FlowInspectorMetrics {
  if (selectedEdge) {
    const dropLabel = selectedEdge.topDropReason
      ? `${selectedEdge.verdict} (${selectedEdge.topDropReason})`
      : selectedEdge.verdict
    const verdict = resolveVerdictAppearance(selectedEdge.dropped, selectedEdge.error, dropLabel, copy.flowVerdictMixed)
    return {
      protocolPort: `${selectedEdge.protocol} ${selectedEdge.ports.map((p) => `:${p}`).join(", ")} · ${selectedEdge.l7Protocols.join(" / ")}`,
      verdictLabel: verdict.label,
      verdictTone: verdict.tone,
      policyName: selectedEdge.policyName,
      rps: `${selectedEdge.rps.toFixed(1)} req/s`,
      errorRate: `${selectedEdge.errorRatePct.toFixed(1)}%`,
      errorToneClass: verdict.errorToneClass,
      p99Latency: `${selectedEdge.p99LatencyMs.toFixed(1)} ms`,
      logTarget: selectedEdge.logFilter,
      traceService: selectedEdge.traceService ?? "all",
    }
  }

  if (selectedNode) {
    const dropLabel = `${copy.flowVerdictPartialDrop} (${selectedNode.dropped})`
    const verdict = resolveVerdictAppearance(selectedNode.dropped, selectedNode.error, dropLabel, copy.flowVerdictMixed)
    return {
      protocolPort: `${selectedNode.protocol} ${selectedNode.ports.map((p) => `:${p}`).join(", ")} · ${selectedNode.l7Protocols.join(" / ")}`,
      verdictLabel: verdict.label,
      verdictTone: verdict.tone,
      policyName: null,
      rps: `${selectedNode.rps.toFixed(1)} req/s`,
      errorRate: `${selectedNode.errorRatePct.toFixed(1)}%`,
      errorToneClass: verdict.errorToneClass,
      p99Latency: `${selectedNode.p99LatencyMs.toFixed(1)} ms`,
      logTarget: selectedNode.logFilter,
      traceService: selectedNode.traceService ?? "all",
    }
  }

  const total = Math.max(1, summary.totalFlows)
  const errPct = ((summary.dropped + summary.error) / total) * 100
  return {
    protocolPort: "TCP / UDP · HTTP/1.1, gRPC, PostgreSQL, Redis",
    verdictLabel: summary.dropped > 0 ? `${summary.forwarded} FORWARDED · ${summary.dropped} DROPPED` : "FORWARDED",
    verdictTone: summary.dropped > 0 ? "warning" : "success",
    policyName: null,
    rps: `${summary.rps.toFixed(1)} req/s`,
    errorRate: `${errPct.toFixed(1)}%`,
    errorToneClass: summary.anomalies > 0 ? "text-warning-ink" : "text-success-ink",
    p99Latency: "246.4 ms",
    logTarget: namespaceFilter ? { namespace: namespaceFilter } : {},
    traceService: "all",
  }
}

function FlowMapEdgePill({
  edge,
  labelX,
  labelY,
  srcName,
  dstName,
  selected,
  highlighted,
  onSelect,
}: {
  edge: DemoFlowEdge
  labelX: number
  labelY: number
  srcName: string
  dstName: string
  selected: boolean
  highlighted: boolean
  onSelect: () => void
}) {
  const anomalyTag = edge.dropped > 0 ? `· ${edge.dropped}✕` : edge.error > 0 ? `· ${edge.error}!` : null
  return (
    <button
      type="button"
      data-testid={`flow-edge-pill-${edge.id}`}
      aria-pressed={selected}
      aria-label={`${srcName} -> ${dstName} (${edge.totalFlows})`}
      title={edge.topDropReason || `${edge.protocol} :${edge.ports.join(",")} · ${edge.totalFlows}`}
      onClick={onSelect}
      style={{ left: labelX, top: labelY, transform: "translate(-50%, -50%)" }}
      className={`absolute z-10 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums shadow-sm transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${flowEdgePillToneClass(edge.health, selected)} ${
        highlighted ? "opacity-100" : "opacity-30 hover:opacity-80"
      }`}
    >
      <span>{edge.totalFlows}</span>
      {anomalyTag ? <span>{anomalyTag}</span> : null}
    </button>
  )
}

function flowNodeBorderClass(node: DemoFlowNode, selected: boolean): string {
  if (selected) return "border-accent ring-2 ring-accent/25"
  if (node.dropped > 0) return "border-danger/45 hover:border-danger"
  if (node.error > 0) return "border-warning/45 hover:border-warning"
  return "border-line hover:border-accent/60"
}

function FlowMapNodeCard({
  node,
  x,
  y,
  selected,
  highlighted,
  copy,
  onSelect,
}: {
  node: DemoFlowNode
  x: number
  y: number
  selected: boolean
  highlighted: boolean
  copy: ObsCopy
  onSelect: () => void
}) {
  const portsPreview = node.ports.slice(0, 2).map((p) => `:${p}`).join(" ")
  return (
    <button
      type="button"
      data-testid={`flow-node-${node.id}`}
      aria-pressed={selected}
      onClick={onSelect}
      style={{ left: x, top: y, width: FLOW_NODE_W, height: FLOW_NODE_H }}
      className={`absolute z-10 flex flex-col justify-between rounded-lg border bg-panel p-2.5 text-left shadow-panel transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${flowNodeBorderClass(node, selected)} ${
        highlighted ? "opacity-100" : "opacity-45 hover:opacity-90"
      }`}
    >
      <div className="flex items-center justify-between gap-1.5">
        <span className="inline-flex min-w-0 items-center gap-1.5 text-[11px] text-muted">
          <span className={`h-2 w-2 shrink-0 rounded-full ${flowNodeHealthDotClass(node)}`} aria-hidden="true" />
          <span className="truncate font-mono">{node.namespace}</span>
        </span>
        <span className="shrink-0 rounded bg-panel-inset px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums text-muted">
          {node.totalFlows} {copy.flowUnitFlows}
        </span>
      </div>

      <div className="truncate font-mono text-xs font-semibold text-ink" title={node.label}>
        {node.label}
      </div>

      <div className="flex items-center justify-between gap-1.5 font-mono text-[10px] tabular-nums">
        <span className="truncate text-muted">{portsPreview}</span>
        {node.dropped > 0 ? (
          <span className="shrink-0 font-semibold text-danger-ink">
            {node.dropped} {copy.flowDroppedLabel}
          </span>
        ) : node.error > 0 ? (
          <span className="shrink-0 font-semibold text-warning-ink">
            {node.error} {copy.flowErrLabel}
          </span>
        ) : null}
      </div>
    </button>
  )
}

function FlowRecordsTable({
  copy,
  flows,
}: {
  copy: ObsCopy
  flows: readonly DemoFlowRecord[]
}) {
  if (flows.length === 0) {
    return <div className="py-6 text-center text-xs text-muted">{copy.flowEmptyRecords}</div>
  }
  return (
    <div data-testid="flow-records-table" className="max-h-[340px] overflow-auto rounded-md border border-line">
      <table className="w-full border-collapse text-left text-xs">
        <thead className="sticky top-0 bg-panel-inset text-[11px] font-medium text-muted">
          <tr className="border-b border-line">
            <th className="whitespace-nowrap px-3 py-2">{copy.flowColTime}</th>
            <th className="px-3 py-2">{copy.flowColRoute}</th>
            <th className="whitespace-nowrap px-3 py-2">{copy.flowColProto}</th>
            <th className="px-3 py-2">{copy.flowColVerdict}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {flows.map((flow) => (
            <tr key={flow.id} className="hover:bg-panel-inset/60">
              <td className="whitespace-nowrap px-3 py-1.5 font-mono text-[11px] tabular-nums text-muted" title={flow.timestamp}>
                {flow.displayTime}
              </td>
              <td className="px-3 py-1.5 font-mono text-xs text-ink">
                <span className="inline-flex flex-wrap items-center gap-1">
                  <span>{flow.sourcePod || flow.sourceLabel}</span>
                  <ArrowRight className="h-3 w-3 text-muted" aria-hidden="true" />
                  <span>{`${flow.destPod || flow.destLabel}:${flow.destPort}`}</span>
                </span>
              </td>
              <td className="whitespace-nowrap px-3 py-1.5 font-mono text-[11px] text-muted">
                <span>{flow.protocol}</span>
                {flow.tcpFlags.length > 0 ? <span className="ml-1.5 text-ink">[{flow.tcpFlags.join(",")}]</span> : null}
              </td>
              <td className="px-3 py-1.5 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={`inline-flex rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium ${flowVerdictBadgeClass(flow.verdict, flow.isAnomaly)}`}>
                    {flow.verdict}
                  </span>
                  {flow.dropReason ? <span className="font-mono text-[11px] text-danger-ink">{flow.dropReason}</span> : null}
                  {flow.l7Summary ? (
                    <span className="max-w-[20rem] truncate font-mono text-[11px] text-muted" title={flow.l7Summary}>
                      {flow.l7Summary}
                    </span>
                  ) : null}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function FlowSelectionHeading({
  copy,
  selectedNode,
  selectedEdge,
  nodeById,
}: {
  copy: ObsCopy
  selectedNode: DemoFlowNode | null
  selectedEdge: DemoFlowEdge | null
  nodeById: Map<string, DemoFlowNode>
}) {
  if (selectedNode) {
    return (
      <>
        <span className="font-semibold text-muted">{copy.flowSelectedNode}:</span>
        <Badge tone="info" className="font-mono">{`${selectedNode.namespace}/${selectedNode.label}`}</Badge>
      </>
    )
  }
  if (selectedEdge) {
    const src = nodeById.get(selectedEdge.source)?.label ?? selectedEdge.source
    const dst = nodeById.get(selectedEdge.target)?.label ?? selectedEdge.target
    return (
      <>
        <span className="font-semibold text-muted">{copy.flowSelectedEdge}:</span>
        <Badge tone={selectedEdge.health === "dropped" ? "danger" : "neutral"} className="font-mono">
          {`${src} -> ${dst}`}
        </Badge>
        {selectedEdge.topDropReason ? (
          <Badge tone="danger" className="font-mono">{selectedEdge.topDropReason}</Badge>
        ) : null}
      </>
    )
  }
  return <span className="font-semibold text-ink">{copy.flowSelectedAll}</span>
}

function scaleFlowNodes(factor: number): DemoFlowNode[] {
  return DEMO_FLOW_NODES.map((n) => ({
    ...n,
    totalFlows: n.totalFlows * factor,
    forwarded: n.forwarded * factor,
    dropped: n.dropped * factor,
    error: n.error * factor,
  }))
}

function scaleFlowEdges(factor: number): DemoFlowEdge[] {
  return DEMO_FLOW_EDGES.map((e) => ({
    ...e,
    totalFlows: e.totalFlows * factor,
    forwarded: e.forwarded * factor,
    dropped: e.dropped * factor,
    error: e.error * factor,
  }))
}

function computeFlowSummary(edges: readonly DemoFlowEdge[]) {
  return edges.reduce(
    (acc, edge) => ({
      totalFlows: acc.totalFlows + edge.totalFlows,
      forwarded: acc.forwarded + edge.forwarded,
      dropped: acc.dropped + edge.dropped,
      error: acc.error + edge.error,
      anomalies: acc.anomalies + edge.dropped + edge.error,
      rps: Number((acc.rps + edge.rps).toFixed(1)),
    }),
    { totalFlows: 0, forwarded: 0, dropped: 0, error: 0, anomalies: 0, rps: 0 },
  )
}

function computeHighlightedIds(
  selectedNode: DemoFlowNode | null,
  selectedEdge: DemoFlowEdge | null,
  visibleEdges: readonly DemoFlowEdge[],
): { nodeIds: Set<string> | null; edgeIds: Set<string> | null } {
  if (selectedEdge) {
    return {
      nodeIds: new Set([selectedEdge.source, selectedEdge.target]),
      edgeIds: new Set([selectedEdge.id]),
    }
  }
  if (!selectedNode) {
    return { nodeIds: null, edgeIds: null }
  }
  const connectedEdges = visibleEdges.filter((e) => e.source === selectedNode.id || e.target === selectedNode.id)
  return {
    nodeIds: new Set([selectedNode.id, ...connectedEdges.flatMap((e) => [e.source, e.target])]),
    edgeIds: new Set(connectedEdges.map((e) => e.id)),
  }
}

function FlowFilterToolbar({
  copy,
  namespaceFilter,
  namespaceOptions,
  timeWindow,
  hideSystemNoise,
  hiddenNoiseFlows,
  anomaliesOnly,
  searchQuery,
  visibleNodesCount,
  summary,
  onNamespaceChange,
  onTimeWindowChange,
  onToggleHideNoise,
  onToggleAnomalies,
  onSearchChange,
}: {
  copy: ObsCopy
  namespaceFilter: string
  namespaceOptions: readonly string[]
  timeWindow: FlowWindow
  hideSystemNoise: boolean
  hiddenNoiseFlows: number
  anomaliesOnly: boolean
  searchQuery: string
  visibleNodesCount: number
  summary: { totalFlows: number; forwarded: number; dropped: number; error: number; anomalies: number; rps: number }
  onNamespaceChange: (ns: string) => void
  onTimeWindowChange: (win: FlowWindow) => void
  onToggleHideNoise: () => void
  onToggleAnomalies: () => void
  onSearchChange: (q: string) => void
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-panel p-2.5 shadow-panel">
      <div className="flex w-full min-w-0 flex-wrap items-center gap-2 xl:w-auto xl:flex-1">
        <div className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-panel-inset px-2 text-xs">
          <span className="shrink-0 text-[11px] text-muted">{copy.flowNamespaceLabel}</span>
          <select
            aria-label={copy.flowNamespaceAria}
            data-testid="flow-namespace-select"
            value={namespaceFilter}
            onChange={(e) => onNamespaceChange(e.target.value)}
            className="max-w-[9.5rem] bg-transparent text-xs text-ink focus:outline-none"
          >
            <option value="">{copy.filterAll}</option>
            {namespaceOptions.map((ns) => (
              <option key={ns} value={ns}>
                {ns}
              </option>
            ))}
          </select>
        </div>

        <div className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-panel-inset px-2 text-xs">
          <span className="shrink-0 text-[11px] text-muted">{copy.flowWindowLabel}</span>
          <select
            aria-label={copy.flowWindowAria}
            data-testid="flow-window-select"
            value={timeWindow}
            onChange={(e) => onTimeWindowChange(e.target.value as FlowWindow)}
            className="bg-transparent font-mono text-xs text-ink focus:outline-none"
          >
            <option value="5m">5m</option>
            <option value="15m">15m</option>
            <option value="1h">1h</option>
          </select>
        </div>

        <button
          type="button"
          aria-pressed={hideSystemNoise}
          data-testid="flow-hide-noise-pill"
          onClick={onToggleHideNoise}
          className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors ${
            hideSystemNoise
              ? "border-accent bg-accent-soft text-accent"
              : "border-line bg-panel-inset text-muted hover:text-ink"
          }`}
        >
          <span>{copy.flowHideNoise}</span>
          {hideSystemNoise && hiddenNoiseFlows > 0 ? (
            <span className="rounded bg-panel px-1 py-0.2 font-mono text-[10px] tabular-nums text-muted">
              {hiddenNoiseFlows}
            </span>
          ) : null}
        </button>

        <button
          type="button"
          aria-pressed={anomaliesOnly}
          data-testid="flow-anomalies-pill"
          onClick={onToggleAnomalies}
          className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors ${
            anomaliesOnly
              ? "border-danger/50 bg-danger-soft text-danger-ink"
              : "border-line bg-panel-inset text-muted hover:text-ink"
          }`}
        >
          <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{copy.flowAnomaliesOnly}</span>
        </button>

        <div className="inline-flex h-8 w-full min-w-0 items-center gap-1.5 rounded-md border border-line bg-panel-inset px-2.5 text-xs sm:w-52 sm:min-w-[170px] sm:flex-none">
          <Search className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
          <input
            type="search"
            data-testid="flow-search-input"
            aria-label={copy.flowSearchPlaceholder}
            placeholder={copy.flowSearchPlaceholder}
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className="w-full min-w-0 bg-transparent text-xs text-ink placeholder:text-muted focus:outline-none"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2" data-testid="flow-summary-stats">
        <div className="flex flex-wrap items-center gap-2 text-[11px] tabular-nums text-muted">
          <span>
            {copy.flowSummaryServices}: <strong className="text-ink">{visibleNodesCount}</strong>
          </span>
          <span>·</span>
          <span>
            {copy.flowSummaryFlows}: <strong className="text-ink">{summary.totalFlows}</strong>
          </span>
          <span>·</span>
          <span>
            {copy.flowSummaryRate}: <strong className="font-mono text-ink">{summary.rps.toFixed(1)} /s</strong>
          </span>
          <span>·</span>
          <span className="text-success-ink">
            {copy.flowSummaryForwarded}: <strong>{summary.forwarded}</strong>
          </span>
          {summary.anomalies > 0 ? (
            <>
              <span>·</span>
              <span className="text-danger-ink">
                {copy.flowSummaryAnomalies}: <strong>{summary.anomalies}</strong>
              </span>
            </>
          ) : null}
        </div>
        <Badge tone="success" data-testid="flow-source-badge">
          {copy.flowSourceBadge}
        </Badge>
      </div>
    </div>
  )
}

function FlowGraphCard({
  copy,
  visibleNodes,
  positions,
  geometries,
  graphHeight,
  nodeById,
  selectedNodeId,
  selectedEdgeId,
  highlightedNodeIds,
  highlightedEdgeIds,
  onSelectNode,
  onSelectEdge,
  onClearSelection,
}: {
  copy: ObsCopy
  visibleNodes: readonly DemoFlowNode[]
  positions: Map<string, PositionedFlowNode>
  geometries: ComputedFlowEdgeGeometry[]
  graphHeight: number
  nodeById: Map<string, DemoFlowNode>
  selectedNodeId: string | null
  selectedEdgeId: string | null
  highlightedNodeIds: Set<string> | null
  highlightedEdgeIds: Set<string> | null
  onSelectNode: (nodeId: string) => void
  onSelectEdge: (edgeId: string) => void
  onClearSelection: () => void
}) {
  const hasSelection = Boolean(selectedNodeId || selectedEdgeId)
  return (
    <Card className="overflow-hidden border-line bg-panel shadow-panel">
      <CardHeader className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <GitBranch className="h-4 w-4 text-accent" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-ink">{copy.flowMapHeading}</h2>
          <span className="hidden items-center gap-3 pl-2 text-[11px] text-muted md:inline-flex">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-success" aria-hidden="true" />
              {copy.flowLegendForwarded}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-warning" aria-hidden="true" />
              {copy.flowLegendWarning}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-danger" aria-hidden="true" />
              {copy.flowLegendDropped}
            </span>
          </span>
        </div>
        {hasSelection ? (
          <Button type="button" variant="ghost" size="small" onClick={onClearSelection}>
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            {copy.flowClearSelection}
          </Button>
        ) : null}
      </CardHeader>

      <CardContent className="p-0">
        {visibleNodes.length === 0 ? (
          <div className="px-4 py-10 text-center text-xs text-muted">{copy.flowEmptyGraph}</div>
        ) : (
          <div data-testid="flow-graph-container" className="max-h-[540px] w-full overflow-auto bg-panel-inset/40">
            <div className="relative mx-auto" style={{ width: FLOW_GRAPH_WIDTH, height: graphHeight }}>
              {(
                [
                  { role: "ingress" as const, title: copy.flowTierIngress },
                  { role: "service" as const, title: copy.flowTierService },
                  { role: "external" as const, title: copy.flowTierExternal },
                ] as const
              ).map((col) => (
                <div
                  key={col.role}
                  style={{ left: FLOW_COL_X[col.role], top: 10, width: FLOW_NODE_W }}
                  className="pointer-events-none absolute truncate text-[11px] font-semibold uppercase tracking-wide text-muted"
                >
                  {col.title}
                </div>
              ))}

              <svg
                width={FLOW_GRAPH_WIDTH}
                height={graphHeight}
                viewBox={`0 0 ${FLOW_GRAPH_WIDTH} ${graphHeight}`}
                className="pointer-events-none absolute inset-0"
                aria-hidden="true"
              >
                <defs>
                  {(
                    [
                      { id: "healthy", cls: "text-success" },
                      { id: "warning", cls: "text-warning" },
                      { id: "dropped", cls: "text-danger" },
                    ] as const
                  ).map((marker) => (
                    <marker
                      key={marker.id}
                      id={`demo-flow-arrow-${marker.id}`}
                      viewBox="0 0 10 10"
                      refX="8"
                      refY="5"
                      markerWidth="6"
                      markerHeight="6"
                      orient="auto-start-reverse"
                      className={marker.cls}
                    >
                      <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="currentColor" />
                    </marker>
                  ))}
                </defs>

                {geometries.map(({ edge, path }) => {
                  const isEdgeSelected = selectedEdgeId === edge.id
                  const isHighlighted = !highlightedEdgeIds || highlightedEdgeIds.has(edge.id)
                  return (
                    <path
                      key={edge.id}
                      data-testid={`flow-edge-path-${edge.id}`}
                      d={path}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={isEdgeSelected ? 3 : highlightedEdgeIds && isHighlighted ? 2.5 : 1.75}
                      strokeOpacity={isHighlighted ? 0.92 : 0.2}
                      strokeDasharray={edge.health === "dropped" ? "6 4" : undefined}
                      strokeLinecap="round"
                      markerEnd={`url(#demo-flow-arrow-${edge.health})`}
                      className={flowEdgeColorClass(edge.health)}
                    />
                  )
                })}
              </svg>

              {geometries.map(({ edge, labelX, labelY }) => (
                <FlowMapEdgePill
                  key={`pill-${edge.id}`}
                  edge={edge}
                  labelX={labelX}
                  labelY={labelY}
                  srcName={nodeById.get(edge.source)?.label ?? edge.source}
                  dstName={nodeById.get(edge.target)?.label ?? edge.target}
                  selected={selectedEdgeId === edge.id}
                  highlighted={!highlightedEdgeIds || highlightedEdgeIds.has(edge.id)}
                  onSelect={() => onSelectEdge(edge.id)}
                />
              ))}

              {Array.from(positions.values()).map(({ node, x, y }) => (
                <FlowMapNodeCard
                  key={node.id}
                  node={node}
                  x={x}
                  y={y}
                  selected={selectedNodeId === node.id}
                  highlighted={!highlightedNodeIds || highlightedNodeIds.has(node.id)}
                  copy={copy}
                  onSelect={() => onSelectNode(node.id)}
                />
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function FlowInspectorPanel({
  copy,
  selectedNode,
  selectedEdge,
  nodeById,
  inspectorMetrics,
  inspectorTab,
  filteredFlows,
  podTargets,
  correlatedTraces,
  onSelectInspectorTab,
  onJumpToLogs,
  onJumpToTraces,
  onOpenTrace,
}: {
  copy: ObsCopy
  selectedNode: DemoFlowNode | null
  selectedEdge: DemoFlowEdge | null
  nodeById: Map<string, DemoFlowNode>
  inspectorMetrics: FlowInspectorMetrics
  inspectorTab: FlowInspectorTab
  filteredFlows: readonly DemoFlowRecord[]
  podTargets: readonly FlowPodLogCard[]
  correlatedTraces: readonly DemoTrace[]
  onSelectInspectorTab: (tab: FlowInspectorTab) => void
  onJumpToLogs: (target: FlowLogJumpTarget) => void
  onJumpToTraces: (serviceName: string) => void
  onOpenTrace: (traceId: string) => void
}) {
  return (
    <Card data-testid="flow-inspector-panel" className="border-line bg-panel shadow-panel">
      <CardHeader className="flex flex-col gap-2.5 border-b border-line px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
          <FlowSelectionHeading
            copy={copy}
            selectedNode={selectedNode}
            selectedEdge={selectedEdge}
            nodeById={nodeById}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="small"
            data-testid="flow-jump-logs-btn"
            onClick={() => onJumpToLogs(inspectorMetrics.logTarget)}
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            {copy.flowJumpLogs}
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="small"
            data-testid="flow-jump-traces-btn"
            onClick={() => onJumpToTraces(inspectorMetrics.traceService)}
          >
            <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
            {copy.flowJumpTraces}
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-4 p-4">
        <div
          data-testid="flow-inspector-summary"
          className="grid gap-2 rounded-md border border-line bg-panel-inset p-3 text-xs sm:grid-cols-2 lg:grid-cols-5"
        >
          <div className="min-w-0 space-y-0.5">
            <div className="text-[11px] text-muted">{copy.flowMetricProtocolPort}</div>
            <div className="truncate font-mono font-medium text-ink" title={inspectorMetrics.protocolPort}>
              {inspectorMetrics.protocolPort}
            </div>
          </div>
          <div className="min-w-0 space-y-0.5">
            <div className="text-[11px] text-muted">{copy.flowMetricVerdict}</div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone={inspectorMetrics.verdictTone} className="font-mono">
                {inspectorMetrics.verdictLabel}
              </Badge>
              {inspectorMetrics.policyName ? (
                <span className="truncate font-mono text-[11px] text-danger-ink" title={inspectorMetrics.policyName}>
                  {copy.flowPolicyLabel}: {inspectorMetrics.policyName}
                </span>
              ) : null}
            </div>
          </div>
          <div className="space-y-0.5">
            <div className="text-[11px] text-muted">{copy.flowMetricRps}</div>
            <div className="font-mono font-semibold tabular-nums text-ink">{inspectorMetrics.rps}</div>
          </div>
          <div className="space-y-0.5">
            <div className="text-[11px] text-muted">{copy.flowMetricErrorRate}</div>
            <div className={`font-mono font-semibold tabular-nums ${inspectorMetrics.errorToneClass}`}>
              {inspectorMetrics.errorRate}
            </div>
          </div>
          <div className="space-y-0.5">
            <div className="text-[11px] text-muted">{copy.flowMetricP99}</div>
            <div className="font-mono font-semibold tabular-nums text-ink">{inspectorMetrics.p99Latency}</div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label={copy.flowMapHeading}>
          {(
            [
              { id: "flows" as const, label: copy.flowInspectorFlowsTab, icon: Activity, count: filteredFlows.length },
              { id: "logs" as const, label: copy.flowInspectorLogsTab, icon: FileText, count: podTargets.length },
              { id: "traces" as const, label: copy.flowInspectorTracesTab, icon: AlertTriangle, count: correlatedTraces.length },
            ] as const
          ).map(({ id, label, icon: Icon, count }) => {
            const active = inspectorTab === id
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`flow-inspector-tab-${id}`}
                onClick={() => onSelectInspectorTab(id)}
                className={`inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors ${
                  active
                    ? "border-accent bg-accent-soft text-accent"
                    : "border-line bg-panel-inset text-muted hover:text-ink"
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{label}</span>
                <span className="font-mono text-[11px] tabular-nums opacity-80">{count}</span>
              </button>
            )
          })}
        </div>

        {inspectorTab === "flows" ? <FlowRecordsTable copy={copy} flows={filteredFlows} /> : null}

        {inspectorTab === "logs" ? (
          <div data-testid="flow-inspector-logs" className="space-y-3">
            <div className="text-xs font-semibold text-ink">{copy.flowLogsMatchHeading}</div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {podTargets.map((target) => (
                <div
                  key={target.key}
                  className="flex items-center justify-between gap-2 rounded-md border border-line bg-panel-inset px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="truncate font-mono text-xs font-medium text-ink" title={target.title}>
                      {target.title}
                    </div>
                    <div className="truncate text-[11px] text-muted">{target.namespace}</div>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="small"
                    onClick={() =>
                      onJumpToLogs({
                        namespace: target.namespace,
                        app: target.app,
                        pod: target.pod,
                        search: target.search,
                      })
                    }
                  >
                    {copy.flowOpenPodLogs}
                  </Button>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {inspectorTab === "traces" ? (
          <div data-testid="flow-inspector-traces" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-ink">{copy.tracesHeading}</span>
              <Button
                type="button"
                variant="secondary"
                size="small"
                onClick={() => onJumpToTraces(inspectorMetrics.traceService)}
              >
                {copy.flowOpenTracesTab}
              </Button>
            </div>
            {correlatedTraces.length === 0 ? (
              <div className="py-4 text-center text-xs text-muted">{copy.flowEmptyTraces}</div>
            ) : (
              <div className="divide-y divide-line rounded-md border border-line">
                {correlatedTraces.map((trace) => (
                  <button
                    key={trace.traceId}
                    type="button"
                    onClick={() => onOpenTrace(trace.traceId)}
                    className="flex w-full flex-wrap items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-panel-inset"
                  >
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="font-mono font-medium text-accent">{trace.traceId.slice(0, 12)}</span>
                      <Badge tone="neutral" className="font-mono">{trace.rootService}</Badge>
                      <span className="truncate font-mono text-ink">{trace.rootOperation}</span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono tabular-nums text-ink">{trace.durationMs.toFixed(1)} ms</span>
                      <Status value={trace.errorCount > 0 ? "error" : "ok"} />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}

function DemoServiceFlowMapPanel({
  copy,
  onJumpToLogs,
  onJumpToTraces,
  onOpenTrace,
}: {
  copy: ObsCopy
  onJumpToLogs: (target: FlowLogJumpTarget) => void
  onJumpToTraces: (serviceName: string) => void
  onOpenTrace: (traceId: string) => void
}) {
  const [namespaceFilter, setNamespaceFilter] = useState("")
  const [hideSystemNoise, setHideSystemNoise] = useState(true)
  const [anomaliesOnly, setAnomaliesOnly] = useState(false)
  const [timeWindow, setTimeWindow] = useState<FlowWindow>("5m")
  const [searchQuery, setSearchQuery] = useState("")
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null)
  const [inspectorTab, setInspectorTab] = useState<FlowInspectorTab>("flows")

  const factor = FLOW_WINDOW_FACTORS[timeWindow]
  const nodeById = useMemo(() => new Map(DEMO_FLOW_NODES.map((n) => [n.id, n])), [])
  const scaledNodes = useMemo(() => scaleFlowNodes(factor), [factor])
  const scaledEdges = useMemo(() => scaleFlowEdges(factor), [factor])

  const namespaceOptions = useMemo(
    () =>
      Array.from(
        new Set(DEMO_FLOW_NODES.filter((n) => !hideSystemNoise || !n.isSystem).map((n) => n.namespace)),
      ).sort(),
    [hideSystemNoise],
  )

  const hiddenNoiseFlows = useMemo(
    () =>
      hideSystemNoise
        ? scaledEdges.filter((e) => e.isSystemNoise).reduce((acc, e) => acc + e.totalFlows, 0)
        : 0,
    [hideSystemNoise, scaledEdges],
  )

  const criteria: FlowFilterCriteria = useMemo(
    () => ({
      namespaceFilter,
      hideSystemNoise,
      anomaliesOnly,
      normalizedSearch: searchQuery.trim().toLowerCase(),
    }),
    [anomaliesOnly, hideSystemNoise, namespaceFilter, searchQuery],
  )

  const { visibleNodes, visibleEdges } = useMemo(
    () => filterFlowGraph(scaledNodes, scaledEdges, criteria, nodeById),
    [criteria, nodeById, scaledEdges, scaledNodes],
  )

  const selectedNode = useMemo(
    () => visibleNodes.find((n) => n.id === selectedNodeId) ?? null,
    [selectedNodeId, visibleNodes],
  )
  const selectedEdge = useMemo(
    () => visibleEdges.find((e) => e.id === selectedEdgeId) ?? null,
    [selectedEdgeId, visibleEdges],
  )

  const highlights = useMemo(
    () => computeHighlightedIds(selectedNode, selectedEdge, visibleEdges),
    [selectedEdge, selectedNode, visibleEdges],
  )

  const { positions, geometries, graphHeight } = useMemo(
    () => buildFlowGraphLayout(visibleNodes, visibleEdges),
    [visibleEdges, visibleNodes],
  )

  const summary = useMemo(() => computeFlowSummary(visibleEdges), [visibleEdges])

  const filteredFlows = useMemo(
    () => filterFlowRecords(DEMO_FLOW_RECORDS, criteria, selectedNode, selectedEdge),
    [criteria, selectedEdge, selectedNode],
  )

  const podTargets = useMemo(
    () => collectFlowPodTargets(selectedNode, selectedEdge, visibleNodes, filteredFlows),
    [filteredFlows, selectedEdge, selectedNode, visibleNodes],
  )

  const correlatedTraces = useMemo(() => {
    const svc = selectedNode?.traceService ?? selectedEdge?.traceService
    return svc ? DEMO_TRACES.filter((t) => t.services.includes(svc)) : DEMO_TRACES
  }, [selectedEdge, selectedNode])

  const inspectorMetrics = useMemo(
    () => buildFlowInspectorMetrics({ copy, selectedEdge, selectedNode, summary, namespaceFilter }),
    [copy, namespaceFilter, selectedEdge, selectedNode, summary],
  )

  const handleToggleHideNoise = () => {
    const nextHide = !hideSystemNoise
    setHideSystemNoise(nextHide)
    if (nextHide && (namespaceFilter === "kube-system" || namespaceFilter === "monitoring")) {
      setNamespaceFilter("")
    }
  }

  return (
    <div data-testid="service-flow-map-panel" className="space-y-4">
      <FlowFilterToolbar
        copy={copy}
        namespaceFilter={namespaceFilter}
        namespaceOptions={namespaceOptions}
        timeWindow={timeWindow}
        hideSystemNoise={hideSystemNoise}
        hiddenNoiseFlows={hiddenNoiseFlows}
        anomaliesOnly={anomaliesOnly}
        searchQuery={searchQuery}
        visibleNodesCount={visibleNodes.length}
        summary={summary}
        onNamespaceChange={(ns) => {
          setSelectedNodeId(null)
          setSelectedEdgeId(null)
          setNamespaceFilter(ns)
        }}
        onTimeWindowChange={setTimeWindow}
        onToggleHideNoise={handleToggleHideNoise}
        onToggleAnomalies={() => setAnomaliesOnly((prev) => !prev)}
        onSearchChange={setSearchQuery}
      />

      <FlowGraphCard
        copy={copy}
        visibleNodes={visibleNodes}
        positions={positions}
        geometries={geometries}
        graphHeight={graphHeight}
        nodeById={nodeById}
        selectedNodeId={selectedNodeId}
        selectedEdgeId={selectedEdgeId}
        highlightedNodeIds={highlights.nodeIds}
        highlightedEdgeIds={highlights.edgeIds}
        onSelectNode={(nodeId) => {
          setSelectedNodeId((prev) => (prev === nodeId ? null : nodeId))
          setSelectedEdgeId(null)
        }}
        onSelectEdge={(edgeId) => {
          setSelectedEdgeId((prev) => (prev === edgeId ? null : edgeId))
          setSelectedNodeId(null)
        }}
        onClearSelection={() => {
          setSelectedNodeId(null)
          setSelectedEdgeId(null)
        }}
      />

      <FlowInspectorPanel
        copy={copy}
        selectedNode={selectedNode}
        selectedEdge={selectedEdge}
        nodeById={nodeById}
        inspectorMetrics={inspectorMetrics}
        inspectorTab={inspectorTab}
        filteredFlows={filteredFlows}
        podTargets={podTargets}
        correlatedTraces={correlatedTraces}
        onSelectInspectorTab={setInspectorTab}
        onJumpToLogs={onJumpToLogs}
        onJumpToTraces={onJumpToTraces}
        onOpenTrace={onOpenTrace}
      />
    </div>
  )
}

const VALID_OBS_TABS = new Set<ObsTab>(["metrics", "logs", "service_map", "traces", "alerts"])

function resolveObsTab(raw: string | null): ObsTab {
  if (!raw) return "metrics"
  const normalized = raw.trim().toLowerCase()
  if (normalized === "flows" || normalized === "service-map" || normalized === "servicemap") {
    return "service_map"
  }
  return VALID_OBS_TABS.has(normalized as ObsTab) ? (normalized as ObsTab) : "metrics"
}

function ObservabilityTabBody({
  tab,
  locale,
  copy,
  pathFor,
  promqlQuery,
  submittedPromql,
  promqlMode,
  promqlRange,
  logFilters,
  traceServiceFilter,
  onQueryChange,
  onSubmitQuery,
  onModeChange,
  onRangeChange,
  onLogFiltersChange,
  onTraceServiceFilterChange,
  onJumpToLogsFromFlow,
  onJumpToTracesFromFlow,
  onOpenTrace,
  onOpenTriage,
  onRunRuleInPromql,
}: {
  tab: ObsTab
  locale: "en" | "zh"
  copy: ObsCopy
  pathFor: (path: string) => string
  promqlQuery: string
  submittedPromql: string
  promqlMode: PromqlExploreMode
  promqlRange: MetricRange
  logFilters: LogFiltersState
  traceServiceFilter: string
  onQueryChange: (val: string) => void
  onSubmitQuery: (val: string) => void
  onModeChange: (val: PromqlExploreMode) => void
  onRangeChange: (val: MetricRange) => void
  onLogFiltersChange: (next: LogFiltersState) => void
  onTraceServiceFilterChange: (service: string) => void
  onJumpToLogsFromFlow: (target: FlowLogJumpTarget) => void
  onJumpToTracesFromFlow: (serviceName: string) => void
  onOpenTrace: (traceId: string) => void
  onOpenTriage: () => void
  onRunRuleInPromql: (expr: string) => void
}) {
  if (tab === "logs") {
    return (
      <LogsExplorerPanel
        copy={copy}
        filters={logFilters}
        onFiltersChange={onLogFiltersChange}
        onOpenTrace={onOpenTrace}
      />
    )
  }
  if (tab === "service_map") {
    return (
      <DemoServiceFlowMapPanel
        copy={copy}
        onJumpToLogs={onJumpToLogsFromFlow}
        onJumpToTraces={onJumpToTracesFromFlow}
        onOpenTrace={onOpenTrace}
      />
    )
  }
  if (tab === "traces") {
    return (
      <TracesPanel
        copy={copy}
        serviceFilter={traceServiceFilter}
        onServiceFilterChange={onTraceServiceFilterChange}
        onSelectTrace={onOpenTrace}
      />
    )
  }
  if (tab === "alerts") {
    return <AlertsAndRulesPanel copy={copy} onOpenTriage={onOpenTriage} onRunPromql={onRunRuleInPromql} />
  }
  return (
    <div className="space-y-4">
      <StatGrid>
        <StatTile label={copy.cpu} value="18.4%" chart={<Sparkline values={[15, 17, 16, 19, 18, 20, 18]} color="accent" />} />
        <StatTile label={copy.memory} value="44.8%" chart={<Sparkline values={[42, 43, 44, 44, 45, 45, 45]} color="accent" />} />
        <StatTile label="P95 Latency" value="14.2 ms" chart={<Sparkline values={[12, 14, 15, 13, 14, 15, 14]} color="info" />} />
        <StatTile label={copy.errorRate} value="0.02%" tone="success" chart={<Sparkline values={[0.02, 0.01, 0.03, 0.02, 0.02, 0.01, 0.02]} color="success" />} />
      </StatGrid>
      <TopConsumersGrid copy={copy} pathFor={pathFor} />
      <DiagnosticPromqlCard locale={locale} copy={copy} />
      <PromqlExplorerPanel
        locale={locale}
        copy={copy}
        query={promqlQuery}
        submittedQuery={submittedPromql}
        mode={promqlMode}
        range={promqlRange}
        onQueryChange={onQueryChange}
        onSubmitQuery={onSubmitQuery}
        onModeChange={onModeChange}
        onRangeChange={onRangeChange}
      />
      <ScrapeTargetsPanel copy={copy} />
    </div>
  )
}

export function DemoObservabilityWorkspace() {
  const { locale, pathFor } = useLocale()
  const copy = OBS_TEXT[locale]
  const [searchParams, setSearchParams] = useSearchParams()
  const tab = resolveObsTab(searchParams.get("tab"))
  const [triageOpen, setTriageOpen] = useState(false)

  const [promqlQuery, setPromqlQuery] = useState(PROMQL_PRESETS[0].expr)
  const [submittedPromql, setSubmittedPromql] = useState(PROMQL_PRESETS[0].expr)
  const [promqlMode, setPromqlMode] = useState<PromqlExploreMode>("range")
  const [promqlRange, setPromqlRange] = useState<MetricRange>("1h")

  const [logFilters, setLogFilters] = useState<LogFiltersState>(EMPTY_LOG_FILTERS)
  const [traceServiceFilter, setTraceServiceFilter] = useState("all")
  const [selectedTraceId, setSelectedTraceId] = useState<string | null>(null)
  const [selectedSpanId, setSelectedSpanId] = useState<string | null>(null)

  const selectedTrace = useMemo(
    () => (selectedTraceId ? DEMO_TRACES.find((t) => t.traceId === selectedTraceId) ?? null : null),
    [selectedTraceId],
  )

  const selectTab = (nextTab: ObsTab) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.set("tab", nextTab)
        return next
      },
      { replace: true },
    )
  }

  const openTraceWaterfall = (traceId: string) => {
    const match = DEMO_TRACES.find((t) => t.traceId === traceId)
    if (!match) return
    const preferredSpan = match.spans.find((s) => s.status === "error") ?? match.spans[0]
    setSelectedTraceId(match.traceId)
    setSelectedSpanId(preferredSpan?.spanId ?? null)
    selectTab("traces")
  }

  const handleJumpToLogsFromFlow = ({ namespace, app, pod, search }: FlowLogJumpTarget) => {
    const validLogNamespaces = new Set(["checkout", "payments", "platform", "monitoring"])
    setLogFilters({
      ...EMPTY_LOG_FILTERS,
      namespace: namespace && validLogNamespaces.has(namespace) ? namespace : "all",
      app: app ?? "",
      pod: pod ?? "",
      search: search ?? "",
    })
    selectTab("logs")
  }

  const handleJumpToTracesFromFlow = (serviceName: string) => {
    setTraceServiceFilter(serviceName || "all")
    selectTab("traces")
  }

  const handleCorrelatedLogs = (span: DemoTraceSpan, traceId: string) => {
    const podHasLogs = Boolean(span.k8sPod && DEMO_LOGS.some((l) => l.traceId === traceId && l.pod === span.k8sPod))
    setLogFilters({
      ...EMPTY_LOG_FILTERS,
      traceId,
      pod: podHasLogs && span.k8sPod ? span.k8sPod : "",
    })
    setSelectedTraceId(null)
    setSelectedSpanId(null)
    selectTab("logs")
  }

  const handleRunRuleInPromql = (expr: string) => {
    setPromqlQuery(expr)
    setSubmittedPromql(expr)
    setPromqlMode("range")
    selectTab("metrics")
  }

  const tabs: Array<[ObsTab, string]> = [
    ["metrics", copy.metrics],
    ["logs", copy.logs],
    ["service_map", copy.serviceMap],
    ["traces", copy.traces],
    ["alerts", copy.alerts],
  ]

  return (
    <div className="space-y-4">
      <PageHeader
        title={copy.title}
        meta={
          <span className="inline-flex flex-wrap items-center gap-3" data-testid="observability-connectors">
            <Status value="healthy" label="Prometheus" />
            <Status value="healthy" label="Loki" />
            <Status value="healthy" label="Tempo" />
            <Status value="healthy" label="Hubble" />
            <Status value="healthy" label="Alertmanager" />
          </span>
        }
      />

      <div className="flex flex-wrap gap-2 border-b border-line pb-2">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => selectTab(id)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === id ? "bg-accent-soft text-accent" : "text-muted hover:text-ink"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <ObservabilityTabBody
        tab={tab}
        locale={locale}
        copy={copy}
        pathFor={pathFor}
        promqlQuery={promqlQuery}
        submittedPromql={submittedPromql}
        promqlMode={promqlMode}
        promqlRange={promqlRange}
        logFilters={logFilters}
        traceServiceFilter={traceServiceFilter}
        onQueryChange={setPromqlQuery}
        onSubmitQuery={setSubmittedPromql}
        onModeChange={setPromqlMode}
        onRangeChange={setPromqlRange}
        onLogFiltersChange={setLogFilters}
        onTraceServiceFilterChange={setTraceServiceFilter}
        onJumpToLogsFromFlow={handleJumpToLogsFromFlow}
        onJumpToTracesFromFlow={handleJumpToTracesFromFlow}
        onOpenTrace={openTraceWaterfall}
        onOpenTriage={() => setTriageOpen(true)}
        onRunRuleInPromql={handleRunRuleInPromql}
      />

      <IncidentTriageSheet open={triageOpen} copy={copy} pathFor={pathFor} onClose={() => setTriageOpen(false)} />

      <TraceWaterfallSheet
        trace={selectedTrace}
        selectedSpanId={selectedSpanId}
        copy={copy}
        onSelectSpan={setSelectedSpanId}
        onCorrelatedLogs={handleCorrelatedLogs}
        onClose={() => {
          setSelectedTraceId(null)
          setSelectedSpanId(null)
        }}
      />
    </div>
  )
}

interface DemoAuditRow {
  id: string
  time: string
  ageHours: number
  actor: string
  plugin: string
  action: string
  target: string
  risk: "safe" | "reversible" | "sensitive" | "destructive"
  outcome: string
  summary: string
  sessionDetail?: { duration: string; txBytes: string; rxBytes: string }
}

const AUDIT_ROWS: DemoAuditRow[] = [
  { id: "4825", time: "2m ago", ageHours: 0.03, actor: "oncall@example.com", plugin: "kubernetes", action: "k8s.rollout_restart", target: "payments/payments-api", risk: "reversible", outcome: "succeeded", summary: "Rolling restart completed across 3/3 pods." },
  { id: "4824", time: "12m ago", ageHours: 0.2, actor: "oncall@example.com", plugin: "ops_runbooks", action: "runbook.execute", target: "cache.purge_namespace (edge-api)", risk: "reversible", outcome: "succeeded", summary: "Purged 412 stale cache entries in edge-api." },
  { id: "4823", time: "18m ago", ageHours: 0.3, actor: "oncall@example.com", plugin: "proxmox", action: "proxmox.lxc_terminal", target: "pve-prod-01/lxc/201", risk: "sensitive", outcome: "succeeded", summary: "Interactive LXC shell session audited.", sessionDetail: { duration: "4m 18s", txBytes: "1.4 KiB", rxBytes: "18.6 KiB" } },
  { id: "4822", time: "35m ago", ageHours: 0.58, actor: "sre-bot@example.com", plugin: "edge_health", action: "edge.probe_run", target: "https://api.example.com/healthz", risk: "safe", outcome: "succeeded", summary: "Manual synthetic edge probe verified 200 OK (18 ms)." },
  { id: "4821", time: "45m ago", ageHours: 0.75, actor: "sre-bot@example.com", plugin: "gitops_argocd", action: "argocd.sync", target: "payments-api@8f4c2a1", risk: "reversible", outcome: "succeeded", summary: "Synced Argo CD application payments-api to revision 8f4c2a1." },
  { id: "4820", time: "3h ago", ageHours: 3, actor: "oncall@example.com", plugin: "docker_compose", action: "docker.stack_inspect", target: "media-pipeline", risk: "safe", outcome: "succeeded", summary: "Collected compose drift diff and transcoder restart diagnostics." },
  { id: "4819", time: "6h ago", ageHours: 6, actor: "admin@example.com", plugin: "proxmox", action: "proxmox.power_stop", target: "pve-prod-01/qemu/999", risk: "destructive", outcome: "denied", summary: "Blocked by read-only policy and typed target check." },
  { id: "4818", time: "18h ago", ageHours: 18, actor: "oncall@example.com", plugin: "observability", action: "observability.silence_create", target: "NodeDiskMaintenance (2h)", risk: "reversible", outcome: "succeeded", summary: "Created Alertmanager silence for planned NVMe maintenance." },
  { id: "4817", time: "2d ago", ageHours: 48, actor: "sre-bot@example.com", plugin: "storage_backup", action: "storage.backup_verify", target: "offsite-restic-media", risk: "safe", outcome: "failed", summary: "SLA check detected backup snapshot age exceeding 48h target." },
]

type AuditRange = "all" | "1h" | "24h" | "7d"

const AUDIT_TEXT = {
  en: {
    title: "Operations Audit",
    webhookBadge: "Webhook active (Slack)",
    meta: "Append-only SQLite audit log (demo data)",
    time: "Time",
    actor: "Actor",
    plugin: "Plugin",
    action: "Action",
    target: "Target",
    outcome: "Outcome",
    search: "Search actor, action, or target...",
    all: "All",
    detailTitle: "Audit Event Detail",
    riskLabel: "Risk",
    summaryLabel: "Summary",
    terminalSession: "Terminal Session Telemetry",
    duration: "Duration",
    bytesTx: "Bytes Sent",
    bytesRx: "Bytes Received",
    copyId: "Copy ID",
    copyJson: "Copy JSON",
    copied: "Copied",
  },
  zh: {
    title: "运维审计",
    webhookBadge: "Webhook 已启用 (Slack)",
    meta: "本地 SQLite 只追加日志（演示数据）",
    time: "时间",
    actor: "操作人",
    plugin: "插件",
    action: "动作",
    target: "目标资源",
    outcome: "结果",
    search: "搜索操作人、动作或目标...",
    all: "全部",
    detailTitle: "审计事件详情",
    riskLabel: "风险级别",
    summaryLabel: "执行摘要",
    terminalSession: "终端会话统计",
    duration: "会话时长",
    bytesTx: "上行字节",
    bytesRx: "下行字节",
    copyId: "复制 ID",
    copyJson: "复制 JSON",
    copied: "已复制",
  },
} as const

type AuditCopy = (typeof AUDIT_TEXT)["en"] | (typeof AUDIT_TEXT)["zh"]

const RISK_TONES: Record<DemoAuditRow["risk"], NonNullable<BadgeProps["tone"]>> = {
  safe: "success",
  reversible: "warning",
  sensitive: "danger",
  destructive: "danger",
}

function filterAuditRows(rows: DemoAuditRow[], range: AuditRange): DemoAuditRow[] {
  if (range === "all") return rows
  const limit = range === "1h" ? 1 : range === "24h" ? 24 : 168
  return rows.filter((row) => row.ageHours <= limit)
}

async function copyAuditText(text: string): Promise<boolean> {
  const writeText = navigator?.clipboard?.writeText
  if (typeof writeText !== "function") return false
  try {
    await writeText.call(navigator.clipboard, text)
    return true
  } catch {
    return false
  }
}

function AuditDetailContent({
  row,
  copy,
  t,
}: {
  row: DemoAuditRow
  copy: AuditCopy
  t: Translator
}) {
  const [copiedKind, setCopiedKind] = useState<"id" | "json" | null>(null)
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    }
  }, [])

  const handleCopy = async (kind: "id" | "json", text: string) => {
    if (!(await copyAuditText(text))) return
    setCopiedKind(kind)
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => setCopiedKind(null), 1500)
  }

  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button type="button" variant="secondary" size="small" onClick={() => void handleCopy("id", row.id)}>
          {copiedKind === "id" ? <Check className="h-3.5 w-3.5 text-accent" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
          {copiedKind === "id" ? copy.copied : copy.copyId}
        </Button>
        <Button type="button" variant="secondary" size="small" onClick={() => void handleCopy("json", JSON.stringify(row, null, 2))}>
          {copiedKind === "json" ? <Check className="h-3.5 w-3.5 text-accent" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
          {copiedKind === "json" ? copy.copied : copy.copyJson}
        </Button>
      </div>

      <dl className="space-y-2 rounded-md border border-line bg-panel-inset p-3">
        <div className="flex items-center justify-between gap-2"><dt className="text-muted">{copy.actor}</dt><dd className="font-mono text-ink">{row.actor}</dd></div>
        <div className="flex items-center justify-between gap-2"><dt className="text-muted">{copy.action}</dt><dd className="font-mono font-semibold text-ink">{row.action}</dd></div>
        <div className="flex items-center justify-between gap-2"><dt className="text-muted">{copy.target}</dt><dd className="font-mono text-ink">{row.target}</dd></div>
        <div className="flex items-center justify-between gap-2"><dt className="text-muted">{copy.riskLabel}</dt><dd><Badge tone={RISK_TONES[row.risk]}>{t(`ops.risk.${row.risk}`)}</Badge></dd></div>
        <div className="flex items-center justify-between gap-2"><dt className="text-muted">{copy.outcome}</dt><dd><Status value={row.outcome} /></dd></div>
      </dl>

      <div className="space-y-1">
        <div className="font-medium text-muted">{copy.summaryLabel}</div>
        <p className="text-ink">{row.summary}</p>
      </div>

      {row.sessionDetail ? (
        <Card>
          <CardHeader className="py-2.5">
            <span className="font-semibold text-ink">{copy.terminalSession}</span>
          </CardHeader>
          <CardContent className="space-y-1.5 py-3 font-mono">
            <div className="flex justify-between"><span className="text-muted">{copy.duration}</span><span className="text-ink">{row.sessionDetail.duration}</span></div>
            <div className="flex justify-between"><span className="text-muted">{copy.bytesTx}</span><span className="text-ink">{row.sessionDetail.txBytes}</span></div>
            <div className="flex justify-between"><span className="text-muted">{copy.bytesRx}</span><span className="text-ink">{row.sessionDetail.rxBytes}</span></div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  )
}

export function DemoAuditWorkspace() {
  const { locale, t } = useLocale()
  const copy = AUDIT_TEXT[locale]
  const [range, setRange] = useState<AuditRange>("all")
  const [selectedRow, setSelectedRow] = useState<DemoAuditRow | null>(null)

  const filtered = filterAuditRows(AUDIT_ROWS, range)

  const columns: DataTableColumn<DemoAuditRow>[] = [
    { id: "time", header: copy.time, accessor: (r) => r.time, nowrap: true, cell: (r) => <span className="font-mono text-xs text-muted">{r.time}</span> },
    { id: "actor", header: copy.actor, accessor: (r) => r.actor, cell: (r) => <span className="font-mono text-xs text-ink">{r.actor}</span> },
    { id: "plugin", header: copy.plugin, accessor: (r) => r.plugin, cell: (r) => <Badge>{r.plugin}</Badge> },
    { id: "action", header: copy.action, accessor: (r) => r.action, cell: (r) => <span className="font-mono text-xs font-medium text-ink">{r.action}</span> },
    { id: "target", header: copy.target, accessor: (r) => r.target, cell: (r) => <span className="font-mono text-xs text-muted">{r.target}</span> },
    { id: "outcome", header: copy.outcome, accessor: (r) => r.outcome, cell: (r) => <Status value={r.outcome} /> },
  ]

  return (
    <div className="space-y-4">
      <PageHeader
        title={copy.title}
        meta={
          <>
            <Badge tone="info" className="gap-1">
              <Webhook className="h-3 w-3" aria-hidden="true" />
              {copy.webhookBadge}
            </Badge>
            <span>{copy.meta}</span>
          </>
        }
      />

      <DataTable
        columns={columns}
        rows={filtered}
        rowKey={(r) => r.id}
        searchable
        searchPlaceholder={copy.search}
        onRowClick={setSelectedRow}
        toolbar={
          <div className="inline-flex rounded-md border border-line bg-panel p-0.5">
            {(["all", "1h", "24h", "7d"] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className={`rounded px-2 py-0.5 text-xs font-medium ${range === r ? "bg-accent-soft text-accent" : "text-muted hover:text-ink"}`}
              >
                {r === "all" ? copy.all : r}
              </button>
            ))}
          </div>
        }
      />

      <Sheet
        open={selectedRow !== null}
        onClose={() => setSelectedRow(null)}
        title={selectedRow ? `${copy.detailTitle} · #${selectedRow.id}` : ""}
        meta={selectedRow ? `${selectedRow.plugin} · ${selectedRow.time}` : undefined}
        size="md"
      >
        {selectedRow ? <AuditDetailContent key={selectedRow.id} row={selectedRow} copy={copy} t={t} /> : null}
      </Sheet>
    </div>
  )
}
