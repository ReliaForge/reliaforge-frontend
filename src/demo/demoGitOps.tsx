import { AlertTriangle, FileDiff, GitBranch, History, Layers, RotateCcw } from "lucide-react"
import { useState } from "react"
import type { DataTableColumn } from "@reliaforge/plugin-sdk"
import { PageHeader } from "@/components/common/PageHeader"
import { CodeDiffViewer } from "@/components/ops/CodeDiffViewer"
import { DataTable } from "@/components/ops/DataTable"
import { Sheet } from "@/components/ops/Sheet"
import { Status } from "@/components/ops/Status"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useLocale } from "@/i18n/useLocale"

interface DemoArgoApp {
  name: string
  projectNs: string
  sync: string
  health: string
  revision: string
}

interface SyncRevision {
  id: number
  revision: string
  author: string
  deployedAt: string
  message: string
}

const APPS: DemoArgoApp[] = [
  { name: "cert-manager", projectNs: "production / platform", sync: "synced", health: "healthy", revision: "7d44e1a" },
  { name: "checkout-worker", projectNs: "production / checkout", sync: "outofsync", health: "healthy", revision: "6a21d9e" },
  { name: "external-dns", projectNs: "production / platform", sync: "synced", health: "healthy", revision: "1c98b3f" },
  { name: "grafana", projectNs: "production / monitoring", sync: "synced", health: "healthy", revision: "9e12a6c" },
  { name: "ingress-gateway", projectNs: "production / platform", sync: "synced", health: "healthy", revision: "4b7f0d2" },
  { name: "ledger-sync", projectNs: "production / payments", sync: "synced", health: "healthy", revision: "c3e91b4" },
  { name: "observability-stack", projectNs: "production / monitoring", sync: "synced", health: "healthy", revision: "2f80c5b" },
  { name: "payments-api", projectNs: "production / payments", sync: "synced", health: "healthy", revision: "8f4c2a1" },
]

type SheetTab = "tree" | "diff" | "history"

const TEXT = {
  en: {
    app: "Application",
    projectNs: "Project / NS",
    sync: "Sync",
    health: "Health",
    resources: "Resources",
    tree: "Tree",
    diff: "Diff",
    treeTitle: "Resource Tree",
    diffTitle: "Manifest Diff",
    historyTitle: "Sync History",
    summary: "7/8 synced · 1 OutOfSync · 8/8 healthy",
    search: "Search applications, projects, namespaces...",
    redactedSecretNote: "Secret manifests (e.g. *-env) are redacted from live diff previews.",
    autoSyncWarning: "Auto-Sync & Self-Heal are enabled on this application. Disable Automated Sync before performing an imperative rollback.",
    rollback: "Rollback",
    currentRevision: "Active",
  },
  zh: {
    app: "应用",
    projectNs: "项目 / 命名空间",
    sync: "同步",
    health: "健康",
    resources: "资源与差异",
    tree: "查看资源",
    diff: "差异",
    treeTitle: "资源树",
    diffTitle: "清单差异",
    historyTitle: "同步历史",
    summary: "7/8 已同步 · 1 未同步 · 8/8 健康",
    search: "搜索应用、项目或命名空间...",
    redactedSecretNote: "实时差异预览已自动脱敏隐藏 Secret 资源（如 *-env）。",
    autoSyncWarning: "当前应用已启用自动同步（Auto-Sync）与自愈（Self-Heal）。如需回滚至历史版本，请先关闭自动同步策略。",
    rollback: "回滚",
    currentRevision: "当前版本",
  },
} as const

type GitOpsCopy = (typeof TEXT)["en"] | (typeof TEXT)["zh"]

function buildManifestDiff(app: DemoArgoApp): string {
  if (app.name === "checkout-worker") {
    return [
      `--- live/checkout/${app.name}-deployment.yaml`,
      `+++ git/${app.name}-deployment.yaml@${app.revision}`,
      "@@ -12,11 +12,11 @@",
      " spec:",
      "-  replicas: 2",
      "+  replicas: 3",
      "   template:",
      "     spec:",
      "       containers:",
      "         - name: checkout-worker",
      "-          image: registry.example.com/checkout-worker:1.14.0",
      "+          image: registry.example.com/checkout-worker:1.14.1",
      "           resources:",
      "             limits:",
      "-              memory: 512Mi",
      "+              memory: 1Gi",
    ].join("\n")
  }
  return [
    `--- live/${app.name}-deployment.yaml`,
    `+++ git/${app.name}-deployment.yaml@${app.revision}`,
    "@@ -8,6 +8,6 @@",
    " metadata:",
    "   annotations:",
    `-    argocd.argoproj.io/revision: prev-${app.revision}`,
    `+    argocd.argoproj.io/revision: ${app.revision}`,
    " spec:",
    "   replicas: 2",
  ].join("\n")
}

function buildSyncHistory(app: DemoArgoApp): SyncRevision[] {
  return [
    { id: 18, revision: app.revision, author: "release-bot@example.com", deployedAt: "14m ago", message: `Bump ${app.name} memory limit & rollout` },
    { id: 17, revision: "4d19c0b", author: "oncall@example.com", deployedAt: "2d ago", message: "Tune readiness probe timeoutSeconds=3" },
    { id: 16, revision: "1a77f8e", author: "sre-bot@example.com", deployedAt: "6d ago", message: "Sync HTTPRoute gateway attachment" },
  ]
}

function buildGitOpsColumns(
  copy: GitOpsCopy,
  onSelect: (app: DemoArgoApp, tab: SheetTab) => void,
): DataTableColumn<DemoArgoApp>[] {
  return [
    {
      id: "name",
      header: copy.app,
      accessor: (r) => r.name,
      cell: (r) => (
        <span className="inline-flex items-center gap-2 font-semibold text-ink">
          <GitBranch className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
          {r.name}
        </span>
      ),
    },
    { id: "projectNs", header: copy.projectNs, accessor: (r) => r.projectNs, cell: (r) => <span className="font-mono text-xs text-muted">{r.projectNs}</span> },
    { id: "sync", header: copy.sync, accessor: (r) => r.sync, cell: (r) => <Status value={r.sync} /> },
    { id: "health", header: copy.health, accessor: (r) => r.health, cell: (r) => <Status value={r.health} /> },
    { id: "revision", header: "Revision", accessor: (r) => r.revision, cell: (r) => <Badge className="font-mono">{r.revision}</Badge> },
    {
      id: "actions",
      header: copy.resources,
      align: "right",
      nowrap: true,
      cell: (r) => (
        <span className="inline-flex items-center justify-end gap-1.5">
          <Button type="button" variant="secondary" size="small" onClick={() => onSelect(r, "tree")}>
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            {copy.tree}
          </Button>
          <Button type="button" variant="secondary" size="small" onClick={() => onSelect(r, "diff")}>
            <FileDiff className="h-3.5 w-3.5" aria-hidden="true" />
            {copy.diff}
          </Button>
        </span>
      ),
    },
  ]
}

function ResourceTreeTab({ app }: { app: DemoArgoApp }) {
  const resources = [
    { kind: "Deployment", name: app.name, sync: app.sync },
    { kind: "Service", name: app.name, sync: "synced" },
    { kind: "ConfigMap", name: `${app.name}-config`, sync: "synced" },
    { kind: "HTTPRoute", name: `${app.name}-route`, sync: "synced" },
  ]
  return (
    <div className="divide-y divide-line rounded-lg border border-line">
      {resources.map((res) => (
        <div key={res.kind} className="flex items-center justify-between px-4 py-3 text-xs">
          <div className="flex items-center gap-2">
            <Badge>{res.kind}</Badge>
            <span className="font-mono text-ink">{res.name}</span>
          </div>
          <Status value={res.sync} />
        </div>
      ))}
    </div>
  )
}

function SyncHistoryTab({ app, copy }: { app: DemoArgoApp; copy: GitOpsCopy }) {
  const revisions = buildSyncHistory(app)
  return (
    <div className="space-y-3">
      <div
        role="note"
        className="flex items-start gap-2.5 rounded-md border border-warning/30 bg-warning-soft px-3.5 py-2.5 text-xs leading-5 text-warning-ink"
      >
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{copy.autoSyncWarning}</span>
      </div>

      <div className="divide-y divide-line rounded-lg border border-line">
        {revisions.map((rev, index) => (
          <div key={rev.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="font-mono">#{rev.id}</Badge>
                <Badge tone="info" className="font-mono">{rev.revision}</Badge>
                {index === 0 ? <Badge tone="success">{copy.currentRevision}</Badge> : null}
              </div>
              <p className="text-ink">{rev.message}</p>
              <p className="font-mono text-muted">{rev.author} · {rev.deployedAt}</p>
            </div>
            <Button type="button" variant="secondary" size="small" disabled title={copy.autoSyncWarning}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              {copy.rollback}
            </Button>
          </div>
        ))}
      </div>
    </div>
  )
}

export function DemoGitOpsWorkspace() {
  const { locale } = useLocale()
  const copy = TEXT[locale]
  const [selectedApp, setSelectedApp] = useState<DemoArgoApp | null>(null)
  const [sheetTab, setSheetTab] = useState<SheetTab>("tree")

  const openSheet = (app: DemoArgoApp, tab: SheetTab) => {
    setSelectedApp(app)
    setSheetTab(tab)
  }

  const columns = buildGitOpsColumns(copy, openSheet)

  return (
    <div className="space-y-4">
      <PageHeader title="GitOps" meta={copy.summary} />

      <DataTable
        columns={columns}
        rows={APPS}
        rowKey={(r) => r.name}
        searchable
        searchPlaceholder={copy.search}
      />

      <Sheet
        open={selectedApp !== null}
        onClose={() => setSelectedApp(null)}
        title={selectedApp ? `${selectedApp.name} · ${copy.treeTitle}` : ""}
        meta={selectedApp ? `${selectedApp.projectNs} · rev ${selectedApp.revision}` : undefined}
        size="xl"
      >
        {selectedApp ? (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2 border-b border-line pb-2">
              {([
                ["tree", copy.treeTitle, Layers],
                ["diff", copy.diffTitle, FileDiff],
                ["history", copy.historyTitle, History],
              ] as const).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSheetTab(id)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    sheetTab === id ? "bg-accent-soft text-accent" : "text-muted hover:text-ink"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {label}
                </button>
              ))}
            </div>

            {sheetTab === "tree" ? (
              <ResourceTreeTab app={selectedApp} />
            ) : sheetTab === "diff" ? (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs text-muted">
                  <Badge tone="neutral">Secret redacted</Badge>
                  <span>{copy.redactedSecretNote}</span>
                </div>
                <CodeDiffViewer
                  title={`${selectedApp.name} · Deployment`}
                  unifiedDiff={buildManifestDiff(selectedApp)}
                />
              </div>
            ) : (
              <SyncHistoryTab app={selectedApp} copy={copy} />
            )}
          </div>
        ) : null}
      </Sheet>
    </div>
  )
}
