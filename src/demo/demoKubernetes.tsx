import { Activity, GitBranch, HardDrive, ScrollText, ShieldAlert } from "lucide-react"
import { useEffect, useState } from "react"
import { Link } from "react-router-dom"
import type { ConfirmActionRequest, DataTableColumn, LogLine, TargetSwitcherItem } from "@reliaforge/plugin-sdk"
import { PageHeader } from "@/components/common/PageHeader"
import { ConfirmActionDialog } from "@/components/ops/ConfirmActionDialog"
import { DataTable } from "@/components/ops/DataTable"
import { LogViewer } from "@/components/ops/LogViewer"
import { Sheet } from "@/components/ops/Sheet"
import { StatGrid, StatTile } from "@/components/ops/StatGrid"
import { Status } from "@/components/ops/Status"
import { TargetSwitcher } from "@/components/ops/TargetSwitcher"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { useLocale } from "@/i18n/useLocale"

interface DemoWorkload {
  id: string
  kind: string
  namespace: string
  name: string
  ready: string
  status: string
  gitops: string
  image: string
  pod: string
  restarts?: number
  oomCrash?: boolean
}

interface DemoClusterNode {
  name: string
  role: string
  version: string
  cpu: string
  cpuPct: number
  mem: string
  memPct: number
  taints: string
  pods: string
}

interface DemoPvc {
  name: string
  namespace: string
  storageClass: string
  usedGiB: number
  capGiB: number
  pct: number
}

interface ClusterSnapshot {
  version: string
  meta: string
  namespacesCount: string
  podsValue: string
  podsDetail: string
  deploymentsCount: string
  warningsCount: string
  nodes: DemoClusterNode[]
  workloads: DemoWorkload[]
  pvcs: DemoPvc[]
}

const CLUSTER_TARGETS: TargetSwitcherItem[] = [
  { id: "prod-us-east", label: "prod-us-east", status: "healthy", meta: "v1.32.2 · 2 nodes" },
  { id: "staging-eu", label: "staging-eu", status: "degraded", meta: "v1.31.6 · 2 nodes" },
]

const PROD_WORKLOADS: DemoWorkload[] = [
  { id: "argocd", kind: "Deployment", namespace: "argocd", name: "argocd-server", ready: "2/2", status: "healthy", gitops: "argocd-server", image: "quay.io/argoproj/argocd:v2.13.2", pod: "argocd-server-6b94c-7d2a" },
  { id: "checkout", kind: "Deployment", namespace: "checkout", name: "checkout-worker", ready: "2/2", status: "warning", gitops: "checkout-worker", image: "registry.example.com/checkout-worker:1.14.0", pod: "checkout-worker-6d81a-9q2w", restarts: 1, oomCrash: true },
  { id: "grafana", kind: "Deployment", namespace: "monitoring", name: "grafana", ready: "1/1", status: "healthy", gitops: "grafana", image: "grafana/grafana:11.4.0", pod: "grafana-55c1d-k8n3" },
  { id: "ledger", kind: "Deployment", namespace: "payments", name: "ledger-sync", ready: "2/2", status: "healthy", gitops: "ledger-sync", image: "registry.example.com/ledger-sync:1.9.4", pod: "ledger-sync-5c22e-7b1z" },
  { id: "payments", kind: "Deployment", namespace: "payments", name: "payments-api", ready: "3/3", status: "healthy", gitops: "payments-api", image: "registry.example.com/payments-api:2.8.1", pod: "payments-api-7f9b4c-x2k9" },
  { id: "ingress", kind: "Deployment", namespace: "platform", name: "ingress-gateway", ready: "2/2", status: "healthy", gitops: "ingress-gateway", image: "envoyproxy/envoy:v1.32.0", pod: "ingress-gateway-88fa1-2v4r" },
]

const STAGING_WORKLOADS: DemoWorkload[] = [
  { id: "st-checkout", kind: "Deployment", namespace: "checkout", name: "checkout-worker", ready: "1/2", status: "degraded", gitops: "checkout-worker", image: "registry.example.com/checkout-worker:1.14.1-rc2", pod: "checkout-worker-4a10f-3m8q", restarts: 1, oomCrash: true },
  { id: "st-payments", kind: "Deployment", namespace: "payments", name: "payments-api", ready: "2/2", status: "healthy", gitops: "payments-api", image: "registry.example.com/payments-api:2.8.2-rc1", pod: "payments-api-9b11a-5t7k" },
  { id: "st-ingress", kind: "Deployment", namespace: "platform", name: "ingress-gateway", ready: "1/1", status: "healthy", gitops: "ingress-gateway", image: "envoyproxy/envoy:v1.32.0", pod: "ingress-gateway-41cd8-8n2p" },
  { id: "st-grafana", kind: "Deployment", namespace: "monitoring", name: "grafana", ready: "1/1", status: "healthy", gitops: "grafana", image: "grafana/grafana:11.4.0", pod: "grafana-72ab3-1v5x" },
]

const CLUSTERS: Record<string, ClusterSnapshot> = {
  "prod-us-east": {
    version: "v1.32.2",
    meta: "prod-us-east · v1.32.2 · 2/2 nodes",
    namespacesCount: "5",
    podsValue: "24 running",
    podsDetail: "4 completed · 1 OOM restart",
    deploymentsCount: "6",
    warningsCount: "1",
    nodes: [
      { name: "k8s-node-01", role: "control-plane,worker", version: "v1.32.2", cpu: "1.9/12c (15%)", cpuPct: 15, mem: "11.5 GiB/24.0 GiB (48%)", memPct: 48, taints: "control-plane:NoSchedule", pods: "12 / 12" },
      { name: "k8s-node-02", role: "worker", version: "v1.32.2", cpu: "1.4/12c (12%)", cpuPct: 12, mem: "9.4 GiB/24.0 GiB (39%)", memPct: 39, taints: "none", pods: "12 / 16" },
    ],
    workloads: PROD_WORKLOADS,
    pvcs: [
      { name: "pg-data-0", namespace: "payments", storageClass: "longhorn-nvme", usedGiB: 68, capGiB: 100, pct: 68 },
      { name: "loki-chunks-0", namespace: "monitoring", storageClass: "longhorn-nvme", usedGiB: 84, capGiB: 200, pct: 42 },
      { name: "prometheus-tsdb-0", namespace: "monitoring", storageClass: "longhorn-nvme", usedGiB: 111, capGiB: 150, pct: 74 },
    ],
  },
  "staging-eu": {
    version: "v1.31.6",
    meta: "staging-eu · v1.31.6 · 1/2 nodes degraded",
    namespacesCount: "4",
    podsValue: "14 running",
    podsDetail: "1 CrashLoopBackOff",
    deploymentsCount: "4",
    warningsCount: "2",
    nodes: [
      { name: "eu-node-01", role: "control-plane,worker", version: "v1.31.6", cpu: "2.4/8c (30%)", cpuPct: 30, mem: "10.2 GiB/16.0 GiB (64%)", memPct: 64, taints: "control-plane:NoSchedule", pods: "8 / 12" },
      { name: "eu-node-02", role: "worker", version: "v1.31.6", cpu: "5.9/8c (74%)", cpuPct: 74, mem: "14.1 GiB/16.0 GiB (88%)", memPct: 88, taints: "memory-pressure:NoSchedule", pods: "6 / 12" },
    ],
    workloads: STAGING_WORKLOADS,
    pvcs: [
      { name: "pg-data-staging-0", namespace: "payments", storageClass: "ceph-rbd", usedGiB: 24, capGiB: 50, pct: 48 },
      { name: "loki-chunks-staging-0", namespace: "monitoring", storageClass: "ceph-rbd", usedGiB: 32, capGiB: 100, pct: 32 },
    ],
  },
}

const SAMPLE_EVENTS = [
  "POST /v1/charges status=200 latency_ms=11.4 pool=6/32",
  "GET /readyz status=200 active_conns=18",
  "ledger.checkpoint lag_ms=4 committed_offset=1849201",
  "POST /v1/refunds status=200 latency_ms=8.2 trace=9f42a0",
  "metrics.flush exported=42 series duration_ms=3.1",
]

const PREVIOUS_CRASH_LOGS: LogLine[] = [
  { id: "p0", timestamp: "2026-11-28T07:08:39Z", level: "INFO", source: "[checkout-worker-6d81a]", message: "worker.pool started concurrency=8 mem_limit=512Mi" },
  { id: "p1", timestamp: "2026-11-28T07:08:41Z", level: "WARN", source: "[checkout-worker-6d81a]", message: "batch.hydrate payload_mb=184 heap_inuse_mb=478" },
  { id: "p2", timestamp: "2026-11-28T07:08:42Z", level: "ERROR", source: "[checkout-worker-6d81a]", message: "fatal error: runtime: out of memory (limit 512Mi exceeded)" },
  { id: "p3", timestamp: "2026-11-28T07:08:42Z", level: "ERROR", source: "[checkout-worker-6d81a]", message: "container terminated reason=OOMKilled exitCode=137" },
]

const CURRENT_RECOVERY_LOGS: LogLine[] = [
  { id: "c0", timestamp: "2026-11-28T07:08:50Z", level: "INFO", source: "[checkout-worker-6d81a]", message: "listening=0.0.0.0:8080 image=registry.example.com/checkout-worker:1.14.0" },
  { id: "c1", timestamp: "2026-11-28T07:08:54Z", level: "WARN", source: "[checkout-worker-6d81a]", message: "GET /readyz status=503 warming_cache=true" },
  { id: "c2", timestamp: "2026-11-28T07:09:04Z", level: "INFO", source: "[checkout-worker-6d81a]", message: "GET /readyz status=200 queue_depth=3" },
]

type K8sTab = "workloads" | "nodes"

const TEXT = {
  en: {
    workloadsTab: "Workloads",
    nodesTab: "Nodes & Storage",
    clusterLabel: "Cluster",
    kind: "Kind",
    namespace: "Namespace",
    name: "Name",
    ready: "Ready",
    status: "Status",
    image: "Image",
    actions: "Actions",
    logs: "Logs",
    diagnostics: "Diagnostics",
    liveLogs: "Multi-Pod Aggregated Logs",
    crashInspector: "Pod Crash & Probe Inspector",
    previousToggle: "Show --previous crash logs",
    currentToggle: "Showing current container logs",
    lastState: "Container lastState",
    probeEvent: "Readiness Probe Event",
    probeEventDetail: "Warning Unhealthy — Readiness probe failed: HTTP probe failed with statuscode: 503",
    namespaces: "Namespaces",
    podsRunning: "Pods Running",
    warnings: "Warning Events",
    search: "Search workloads, images...",
    filterNs: "Filter namespace",
    allNs: "All namespaces",
    restartsBadge: "1 restart",
    taints: "Taints",
    pods: "Pods",
    cordon: "Cordon",
    uncordon: "Uncordon",
    schedulingDisabled: "Ready,SchedulingDisabled",
    pvcTitle: "Persistent Volume Claims",
    confirmCordonTitle: "Cordon Kubernetes node",
    confirmCordonDesc: "Marks the node unschedulable so new pods are placed elsewhere (simulated demo).",
    confirmUncordonTitle: "Uncordon Kubernetes node",
    confirmUncordonDesc: "Re-enables pod scheduling on this node (simulated demo).",
  },
  zh: {
    workloadsTab: "工作负载",
    nodesTab: "节点与存储",
    clusterLabel: "集群",
    kind: "类型",
    namespace: "命名空间",
    name: "名称",
    ready: "就绪",
    status: "状态",
    image: "镜像",
    actions: "操作",
    logs: "实时日志",
    diagnostics: "崩溃诊断",
    liveLogs: "多 Pod 聚合实时日志",
    crashInspector: "Pod 崩溃与探针诊断",
    previousToggle: "查看 --previous 崩溃前日志",
    currentToggle: "当前容器运行日志",
    lastState: "容器上次退出状态 (lastState)",
    probeEvent: "就绪探针事件",
    probeEventDetail: "Warning Unhealthy — 就绪探针失败：HTTP 状态码 503",
    namespaces: "命名空间",
    podsRunning: "运行中 Pod",
    warnings: "警告事件",
    search: "搜索工作负载或镜像...",
    filterNs: "筛选命名空间",
    allNs: "全部命名空间",
    restartsBadge: "1 次重启",
    taints: "污点",
    pods: "Pod 数",
    cordon: "设为不可调度",
    uncordon: "恢复调度",
    schedulingDisabled: "就绪 (不可调度)",
    pvcTitle: "持久卷声明 (PVC) 用量",
    confirmCordonTitle: "隔离调度节点 (Cordon)",
    confirmCordonDesc: "将节点标记为不可调度，新 Pod 将调度至其他节点（模拟演示）。",
    confirmUncordonTitle: "恢复节点调度 (Uncordon)",
    confirmUncordonDesc: "重新允许在该节点调度 Pod（模拟演示）。",
  },
} as const

type K8sCopy = (typeof TEXT)["en"] | (typeof TEXT)["zh"]

function buildPodSources(workloadName: string): [string, string] {
  return [`[${workloadName}-7f9b]`, `[${workloadName}-9c1d]`]
}

function StreamingDemoLogs({ workload }: { workload: DemoWorkload }) {
  const [podA, podB] = buildPodSources(workload.name)
  const [lines, setLines] = useState<LogLine[]>(() => [
    { id: "0", timestamp: new Date(Date.now() - 8000).toISOString(), level: "INFO", source: podA, message: `listening=0.0.0.0:8080 image=${workload.image}` },
    { id: "1", timestamp: new Date(Date.now() - 5000).toISOString(), level: "INFO", source: podB, message: SAMPLE_EVENTS[0] },
    { id: "2", timestamp: new Date(Date.now() - 2000).toISOString(), level: "INFO", source: podA, message: SAMPLE_EVENTS[1] },
  ])

  useEffect(() => {
    let seq = 3
    const timer = window.setInterval(() => {
      const msg = SAMPLE_EVENTS[seq % SAMPLE_EVENTS.length]
      const source = seq % 2 === 0 ? podA : podB
      setLines((prev) => [
        ...prev.slice(-80),
        { id: String(seq), timestamp: new Date().toISOString(), level: "INFO", source, message: msg },
      ])
      seq += 1
    }, 2200)
    return () => window.clearInterval(timer)
  }, [podA, podB])

  return (
    <LogViewer
      title={`${workload.namespace}/${workload.name} (2 pods)`}
      lines={lines}
      downloadFileName={`${workload.name}-aggregated.log`}
    />
  )
}

function PodCrashSheet({
  workload,
  copy,
  onClose,
}: {
  workload: DemoWorkload | null
  copy: K8sCopy
  onClose: () => void
}) {
  const [showPrevious, setShowPrevious] = useState(true)

  return (
    <Sheet
      open={workload !== null}
      onClose={onClose}
      title={workload ? `${workload.name} · ${copy.crashInspector}` : ""}
      meta={workload ? `${workload.namespace} / ${workload.pod}` : undefined}
      size="xl"
    >
      {workload ? (
        <div className="space-y-4">
          <div className="grid gap-3 md:grid-cols-2">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2 py-2.5">
                <span className="text-xs font-semibold text-ink">{copy.lastState}</span>
                <Badge tone="danger">OOMKilled · 137</Badge>
              </CardHeader>
              <CardContent className="space-y-1.5 text-xs font-mono">
                <div className="flex justify-between gap-2"><span className="text-muted">reason</span><span className="text-danger-ink">OOMKilled</span></div>
                <div className="flex justify-between gap-2"><span className="text-muted">exitCode</span><span className="text-ink">137</span></div>
                <div className="flex justify-between gap-2"><span className="text-muted">finishedAt</span><span className="text-ink">2026-11-28T07:08:42Z</span></div>
                <div className="flex justify-between gap-2"><span className="text-muted">memory.limit</span><span className="text-warning-ink">512Mi</span></div>
              </CardContent>
            </Card>
            <Card className="border-warning/30">
              <CardHeader className="flex flex-row items-center justify-between gap-2 py-2.5">
                <span className="text-xs font-semibold text-ink">{copy.probeEvent}</span>
                <Badge tone="warning">503</Badge>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                <p className="text-warning-ink">{copy.probeEventDetail}</p>
                <p className="font-mono text-muted">k8s-node-02 · Back-off restarting failed container</p>
              </CardContent>
            </Card>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-muted">
              {showPrevious ? copy.previousToggle : copy.currentToggle}
            </span>
            <Button
              type="button"
              variant={showPrevious ? "primary" : "secondary"}
              size="small"
              aria-pressed={showPrevious}
              onClick={() => setShowPrevious((prev) => !prev)}
            >
              <Activity className="h-3.5 w-3.5" aria-hidden="true" />
              --previous
            </Button>
          </div>

          <LogViewer
            title={showPrevious ? `${workload.pod} (--previous)` : workload.pod}
            lines={showPrevious ? PREVIOUS_CRASH_LOGS : CURRENT_RECOVERY_LOGS}
            downloadFileName={`${workload.pod}-${showPrevious ? "previous" : "current"}.log`}
          />
        </div>
      ) : null}
    </Sheet>
  )
}

function buildWorkloadColumns(
  copy: K8sCopy,
  pathFor: (path: string) => string,
  onOpenLogs: (workload: DemoWorkload) => void,
  onOpenCrash: (workload: DemoWorkload) => void,
): DataTableColumn<DemoWorkload>[] {
  return [
    { id: "kind", header: copy.kind, accessor: (r) => r.kind, cell: (r) => <Badge>{r.kind}</Badge> },
    { id: "namespace", header: copy.namespace, accessor: (r) => r.namespace, cell: (r) => <span className="font-mono text-xs text-muted">{r.namespace}</span> },
    {
      id: "name",
      header: copy.name,
      accessor: (r) => r.name,
      cell: (r) => (
        <span className="inline-flex flex-wrap items-center gap-1.5">
          <span className="font-semibold text-ink">{r.name}</span>
          {r.restarts ? <Badge tone="warning">{copy.restartsBadge}</Badge> : null}
          {r.gitops ? (
            <Link
              to={pathFor("/p/gitops_argocd")}
              title={`Argo CD: ${r.gitops}`}
              className="inline-flex items-center gap-1 rounded border border-info/25 bg-info-soft px-1.5 py-0.5 text-[11px] font-medium text-info-ink hover:brightness-95"
            >
              <GitBranch className="h-3 w-3" aria-hidden="true" />
              GitOps
            </Link>
          ) : null}
        </span>
      ),
    },
    { id: "ready", header: copy.ready, accessor: (r) => r.ready, numeric: true, cell: (r) => <span className="font-mono text-xs">{r.ready}</span> },
    { id: "status", header: copy.status, accessor: (r) => r.status, cell: (r) => <Status value={r.status} /> },
    { id: "image", header: copy.image, accessor: (r) => r.image, truncate: true, hideBelow: "lg", cell: (r) => <span className="font-mono text-xs text-muted">{r.image}</span> },
    {
      id: "actions",
      header: copy.actions,
      align: "right",
      nowrap: true,
      cell: (r) => (
        <span className="inline-flex items-center justify-end gap-1.5">
          {r.oomCrash ? (
            <Button type="button" variant="secondary" size="small" onClick={() => onOpenCrash(r)}>
              <ShieldAlert className="h-3.5 w-3.5 text-warning-ink" aria-hidden="true" />
              {copy.diagnostics}
            </Button>
          ) : null}
          <Button type="button" variant="secondary" size="small" onClick={() => onOpenLogs(r)}>
            <ScrollText className="h-3.5 w-3.5" aria-hidden="true" />
            {copy.logs}
          </Button>
        </span>
      ),
    },
  ]
}

function ClusterNodeGrid({ nodes, readyLabel }: { nodes: DemoClusterNode[]; readyLabel: string }) {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {nodes.map((node) => (
        <Card key={node.name}>
          <CardContent className="space-y-2 py-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-mono text-xs text-muted">{node.name}</div>
                <div className="text-base font-semibold text-ink">{node.version}</div>
              </div>
              <Status value="healthy" label={readyLabel} />
            </div>
            <div className="space-y-1 text-xs text-muted tabular-nums">
              <div className="flex items-center justify-between">
                <span>CPU</span>
                <span>{node.cpu}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-neutral-soft">
                <div className="h-full rounded-full bg-accent" style={{ width: `${node.cpuPct}%` }} />
              </div>
              <div className="flex items-center justify-between pt-1">
                <span>Mem</span>
                <span>{node.mem}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-neutral-soft">
                <div className="h-full rounded-full bg-accent" style={{ width: `${node.memPct}%` }} />
              </div>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

function NodesStorageTab({
  nodes,
  pvcs,
  cordoned,
  copy,
  onToggleCordon,
}: {
  nodes: DemoClusterNode[]
  pvcs: DemoPvc[]
  cordoned: Record<string, boolean>
  copy: K8sCopy
  onToggleCordon: (node: DemoClusterNode, isCordoned: boolean) => void
}) {
  const columns: DataTableColumn<DemoClusterNode>[] = [
    { id: "name", header: copy.name, accessor: (r) => r.name, cell: (r) => <span className="font-mono font-semibold text-ink">{r.name}</span> },
    {
      id: "status",
      header: copy.status,
      accessor: (r) => (cordoned[r.name] ? copy.schedulingDisabled : copy.ready),
      cell: (r) => (
        cordoned[r.name]
          ? <Status value="warning" label={copy.schedulingDisabled} />
          : <Status value="healthy" label={copy.ready} />
      ),
    },
    { id: "taints", header: copy.taints, accessor: (r) => r.taints, cell: (r) => <span className="font-mono text-xs text-muted">{r.taints}</span> },
    { id: "pods", header: copy.pods, accessor: (r) => r.pods, numeric: true, cell: (r) => <span className="font-mono text-xs">{r.pods}</span> },
    {
      id: "actions",
      header: copy.actions,
      align: "right",
      nowrap: true,
      cell: (r) => {
        const isCordoned = Boolean(cordoned[r.name])
        return (
          <Button type="button" variant="secondary" size="small" onClick={() => onToggleCordon(r, isCordoned)}>
            {isCordoned ? copy.uncordon : copy.cordon}
          </Button>
        )
      },
    },
  ]

  return (
    <div className="space-y-4">
      <DataTable columns={columns} rows={nodes} rowKey={(r) => r.name} />
      <Card>
        <CardHeader className="flex flex-row items-center gap-2 py-3">
          <HardDrive className="h-4 w-4 text-muted" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-ink">{copy.pvcTitle}</h2>
        </CardHeader>
        <CardContent className="divide-y divide-line p-0">
          {pvcs.map((pvc) => (
            <div key={pvc.name} className="space-y-1.5 px-4 py-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-semibold text-ink">{pvc.name}</span>
                  <Badge>{pvc.namespace}</Badge>
                  <span className="font-mono text-muted">{pvc.storageClass}</span>
                </div>
                <span className="font-mono text-muted tabular-nums">
                  {pvc.pct}% · {pvc.usedGiB} / {pvc.capGiB} GiB
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-neutral-soft">
                <div
                  className={`h-full rounded-full ${pvc.pct >= 70 ? "bg-warning" : "bg-accent"}`}
                  style={{ width: `${pvc.pct}%` }}
                />
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}

function buildCordonRequest(
  cordonConfirm: { node: DemoClusterNode; nextCordoned: boolean } | null,
  copy: K8sCopy,
): ConfirmActionRequest | null {
  if (!cordonConfirm) return null
  return {
    title: cordonConfirm.nextCordoned ? copy.confirmCordonTitle : copy.confirmUncordonTitle,
    description: cordonConfirm.nextCordoned ? copy.confirmCordonDesc : copy.confirmUncordonDesc,
    risk: "reversible",
    targetLabel: "Node",
    targetValue: cordonConfirm.node.name,
    confirmButtonLabel: cordonConfirm.nextCordoned ? copy.cordon : copy.uncordon,
  }
}

function WorkloadsTabContent({
  cluster,
  filtered,
  columns,
  ns,
  copy,
  onNsChange,
}: {
  cluster: ClusterSnapshot
  filtered: DemoWorkload[]
  columns: DataTableColumn<DemoWorkload>[]
  ns: string
  copy: K8sCopy
  onNsChange: (value: string) => void
}) {
  return (
    <div className="space-y-4">
      <ClusterNodeGrid nodes={cluster.nodes} readyLabel={copy.ready} />
      <DataTable
        columns={columns}
        rows={filtered}
        rowKey={(r) => r.id}
        searchable
        searchPlaceholder={copy.search}
        toolbar={
          <select
            value={ns}
            onChange={(e) => onNsChange(e.target.value)}
            aria-label={copy.filterNs}
            className="rounded-md border border-line bg-panel px-2.5 py-1 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-accent"
          >
            <option value="all">{copy.allNs}</option>
            {["payments", "checkout", "platform", "monitoring", "argocd"].map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
        }
      />
    </div>
  )
}

export function DemoKubernetesWorkspace() {
  const { locale, pathFor } = useLocale()
  const copy = TEXT[locale]
  const [clusterId, setClusterId] = useState("prod-us-east")
  const [tab, setTab] = useState<K8sTab>("workloads")
  const [ns, setNs] = useState("all")
  const [logTarget, setLogTarget] = useState<DemoWorkload | null>(null)
  const [crashTarget, setCrashTarget] = useState<DemoWorkload | null>(null)
  const [cordoned, setCordoned] = useState<Record<string, boolean>>({})
  const [cordonConfirm, setCordonConfirm] = useState<{ node: DemoClusterNode; nextCordoned: boolean } | null>(null)

  const cluster = CLUSTERS[clusterId] ?? CLUSTERS["prod-us-east"]
  const filtered = ns === "all" ? cluster.workloads : cluster.workloads.filter((w) => w.namespace === ns)
  const columns = buildWorkloadColumns(copy, pathFor, setLogTarget, setCrashTarget)
  const confirmRequest = buildCordonRequest(cordonConfirm, copy)

  const handleConfirmCordon = () => {
    if (!cordonConfirm) return
    setCordoned((prev) => ({ ...prev, [cordonConfirm.node.name]: cordonConfirm.nextCordoned }))
    setCordonConfirm(null)
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Kubernetes"
        meta={cluster.meta}
        actions={
          <TargetSwitcher
            label={copy.clusterLabel}
            targets={CLUSTER_TARGETS}
            value={clusterId}
            onChange={(nextId) => {
              setClusterId(nextId)
              setNs("all")
            }}
          />
        }
      />

      <StatGrid>
        <StatTile label={copy.namespaces} value={cluster.namespacesCount} />
        <StatTile label={copy.podsRunning} value={cluster.podsValue} detail={cluster.podsDetail} />
        <StatTile label="Deployments" value={cluster.deploymentsCount} />
        <StatTile label={copy.warnings} value={cluster.warningsCount} tone="warning" />
      </StatGrid>

      <div className="flex flex-wrap gap-2 border-b border-line pb-2">
        {([["workloads", copy.workloadsTab], ["nodes", copy.nodesTab]] as Array<[K8sTab, string]>).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === id ? "bg-accent-soft text-accent" : "text-muted hover:text-ink"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "workloads" ? (
        <WorkloadsTabContent
          cluster={cluster}
          filtered={filtered}
          columns={columns}
          ns={ns}
          copy={copy}
          onNsChange={setNs}
        />
      ) : (
        <NodesStorageTab
          nodes={cluster.nodes}
          pvcs={cluster.pvcs}
          cordoned={cordoned}
          copy={copy}
          onToggleCordon={(node, current) => setCordonConfirm({ node, nextCordoned: !current })}
        />
      )}

      <Sheet
        open={logTarget !== null}
        onClose={() => setLogTarget(null)}
        title={logTarget ? `${logTarget.name} · ${copy.liveLogs}` : ""}
        meta={logTarget ? `${logTarget.namespace} / ${logTarget.pod}` : undefined}
        size="xl"
      >
        {logTarget ? <StreamingDemoLogs workload={logTarget} /> : null}
      </Sheet>

      <PodCrashSheet workload={crashTarget} copy={copy} onClose={() => setCrashTarget(null)} />

      <ConfirmActionDialog
        open={cordonConfirm !== null}
        request={confirmRequest}
        onConfirm={handleConfirmCordon}
        onCancel={() => setCordonConfirm(null)}
      />
    </div>
  )
}
