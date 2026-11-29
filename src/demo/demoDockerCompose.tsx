import { FileDiff, ScrollText, Terminal } from "lucide-react"
import { useState, type FormEvent } from "react"
import type { DataTableColumn, LogLine } from "@reliaforge/plugin-sdk"
import { PageHeader } from "@/components/common/PageHeader"
import { CodeDiffViewer } from "@/components/ops/CodeDiffViewer"
import { DataTable } from "@/components/ops/DataTable"
import { LogViewer } from "@/components/ops/LogViewer"
import { Sheet } from "@/components/ops/Sheet"
import { StatGrid, StatTile } from "@/components/ops/StatGrid"
import { Status } from "@/components/ops/Status"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { useLocale } from "@/i18n/useLocale"

type ComposeTab = "stacks" | "containers"

interface DemoComposeStack {
  id: string
  name: string
  status: "healthy" | "degraded"
  running: number
  total: number
  drift: boolean
  composePath: string
  services: string[]
  noteEn: string
  noteZh: string
  redactedEnvs: string[]
  unifiedDiff: string
}

interface DemoComposeContainer {
  name: string
  project: string
  image: string
  status: "running" | "unhealthy"
  restarting: boolean
  ports: string
  cpu: string
  memory: string
  uptime: string
  uptimeZh: string
  logs: LogLine[]
}

const STACKS: DemoComposeStack[] = [
  {
    id: "edge-proxy",
    name: "edge-proxy",
    status: "healthy",
    running: 3,
    total: 3,
    drift: false,
    composePath: "/srv/stacks/edge-proxy/compose.yaml",
    services: ["caddy-edge", "authelia-proxy", "cloudflared"],
    noteEn: "All edge ingress services synced and healthy.",
    noteZh: "边缘网关所有容器均正常运行且配置一致。",
    redactedEnvs: ["AUTHELIA_JWT_SECRET", "CF_TUNNEL_TOKEN"],
    unifiedDiff: [
      "--- a/srv/stacks/edge-proxy/compose.yaml",
      "+++ b/srv/stacks/edge-proxy/compose.yaml",
      "@@ -4,11 +4,12 @@ services:",
      "   caddy-edge:",
      "-    image: caddy:2.9.0-alpine",
      "+    image: caddy:2.9.1-alpine",
      "     ports:",
      '       - "80:80"',
      '       - "443:443"',
      "     environment:",
      "-      CADDY_ADMIN: off",
      "+      CADDY_ADMIN: 198.51.100.10:2019",
      "+      AUTHELIA_JWT_SECRET: <redacted>",
      "+      CF_TUNNEL_TOKEN: <redacted>",
    ].join("\n"),
  },
  {
    id: "media-pipeline",
    name: "media-pipeline",
    status: "degraded",
    running: 2,
    total: 3,
    drift: true,
    composePath: "/srv/stacks/media-pipeline/compose.yaml",
    services: ["transcoder", "queue-worker", "redis-media"],
    noteEn: "transcoder is restarting (exit 137) · compose drift pending.",
    noteZh: "transcoder 正在重启 (退出码 137) · 存在待应用配置漂移。",
    redactedEnvs: ["MEDIA_SIGNING_SECRET", "REDIS_PASSWORD"],
    unifiedDiff: [
      "--- a/srv/stacks/media-pipeline/compose.yaml",
      "+++ b/srv/stacks/media-pipeline/compose.yaml",
      "@@ -8,11 +8,13 @@ services:",
      "   transcoder:",
      "-    image: ghcr.io/example/transcoder:2.4.0",
      "+    image: ghcr.io/example/transcoder:2.4.1",
      "     ports:",
      '-      - "8090:8090"',
      '+      - "8090:8090"',
      '+      - "8091:8091"',
      "     environment:",
      "-      WORKERS: \"2\"",
      "+      WORKERS: \"4\"",
      "+      MEDIA_SIGNING_SECRET: <redacted>",
      "+      REDIS_PASSWORD: <redacted>",
    ].join("\n"),
  },
  {
    id: "telemetry-agent",
    name: "telemetry-agent",
    status: "healthy",
    running: 2,
    total: 2,
    drift: false,
    composePath: "/srv/stacks/telemetry-agent/compose.yaml",
    services: ["vector-agent", "node-exporter"],
    noteEn: "Log shipping and host metrics active.",
    noteZh: "日志采集与主机指标暴露运行正常。",
    redactedEnvs: ["VECTOR_API_TOKEN"],
    unifiedDiff: [
      "--- a/srv/stacks/telemetry-agent/compose.yaml",
      "+++ b/srv/stacks/telemetry-agent/compose.yaml",
      "@@ -3,9 +3,10 @@ services:",
      "   vector-agent:",
      "-    image: timberio/vector:0.43.1-alpine",
      "+    image: timberio/vector:0.44.0-alpine",
      "     ports:",
      '       - "8686:8686"',
      "     environment:",
      "-      VECTOR_LOG: warn",
      "+      VECTOR_LOG: info",
      "+      VECTOR_API_TOKEN: <redacted>",
    ].join("\n"),
  },
]

const CONTAINERS: DemoComposeContainer[] = [
  {
    name: "caddy-edge",
    project: "edge-proxy",
    image: "caddy:2.9.1-alpine",
    status: "running",
    restarting: false,
    ports: "80:80, 443:443",
    cpu: "1.8%",
    memory: "64 MiB",
    uptime: "18d 4h",
    uptimeZh: "18 天 4 小时",
    logs: [
      { id: "1", timestamp: "2026-11-28T17:30:12Z", level: "INFO", source: "caddy-edge", message: "tls.handshake server=api.example.com protocol=TLSv1.3" },
      { id: "2", timestamp: "2026-11-28T17:31:05Z", level: "INFO", source: "caddy-edge", message: "reverse_proxy upstream=authelia-proxy:9091 status=200 duration_ms=4.2" },
    ],
  },
  {
    name: "authelia-proxy",
    project: "edge-proxy",
    image: "authelia/authelia:4.38.17",
    status: "running",
    restarting: false,
    ports: "9091:9091",
    cpu: "2.4%",
    memory: "118 MiB",
    uptime: "18d 4h",
    uptimeZh: "18 天 4 小时",
    logs: [
      { id: "1", timestamp: "2026-11-28T17:29:40Z", level: "INFO", source: "authelia-proxy", message: "session.verified user=sre-demo@example.com policy=two_factor" },
      { id: "2", timestamp: "2026-11-28T17:31:10Z", level: "INFO", source: "authelia-proxy", message: "oidc.introspect client=console.example.com ok=true" },
    ],
  },
  {
    name: "cloudflared",
    project: "edge-proxy",
    image: "cloudflare/cloudflared:2025.2.1",
    status: "running",
    restarting: false,
    ports: "2000:2000",
    cpu: "1.2%",
    memory: "48 MiB",
    uptime: "18d 4h",
    uptimeZh: "18 天 4 小时",
    logs: [
      { id: "1", timestamp: "2026-11-28T17:28:00Z", level: "INFO", source: "cloudflared", message: "Registered tunnel connection connIndex=0 location=SJC" },
      { id: "2", timestamp: "2026-11-28T17:30:55Z", level: "INFO", source: "cloudflared", message: "heartbeat ok active_tunnels=4" },
    ],
  },
  {
    name: "transcoder",
    project: "media-pipeline",
    image: "ghcr.io/example/transcoder:2.4.0",
    status: "unhealthy",
    restarting: true,
    ports: "8090:8090",
    cpu: "0.0%",
    memory: "12 MiB",
    uptime: "restarting (4)",
    uptimeZh: "重启中 (4 次)",
    logs: [
      { id: "1", timestamp: "2026-11-28T17:32:10Z", level: "INFO", source: "transcoder", message: "job.started asset=clip-4812 codec=av1" },
      { id: "2", timestamp: "2026-11-28T17:32:44Z", level: "WARN", source: "transcoder", message: "memory watermark 96% approaching container cgroup limit" },
      { id: "3", timestamp: "2026-11-28T17:32:46Z", level: "ERROR", source: "transcoder", message: "worker terminated with exit_code=137 (OOMKilled); restart policy unless-stopped" },
    ],
  },
  {
    name: "queue-worker",
    project: "media-pipeline",
    image: "ghcr.io/example/media-worker:2.4.1",
    status: "running",
    restarting: false,
    ports: "8092:8092",
    cpu: "6.2%",
    memory: "312 MiB",
    uptime: "11d 9h",
    uptimeZh: "11 天 9 小时",
    logs: [
      { id: "1", timestamp: "2026-11-28T17:31:20Z", level: "INFO", source: "queue-worker", message: "dequeued batch=12 pending=3 target=redis-media:6379" },
      { id: "2", timestamp: "2026-11-28T17:33:01Z", level: "WARN", source: "queue-worker", message: "transcoder healthcheck failed; holding high-bitrate jobs" },
    ],
  },
  {
    name: "redis-media",
    project: "media-pipeline",
    image: "redis:7.4.2-alpine",
    status: "running",
    restarting: false,
    ports: "6379:6379",
    cpu: "0.9%",
    memory: "96 MiB",
    uptime: "11d 9h",
    uptimeZh: "11 天 9 小时",
    logs: [
      { id: "1", timestamp: "2026-11-28T17:30:00Z", level: "INFO", source: "redis-media", message: "Background saving terminated with success" },
      { id: "2", timestamp: "2026-11-28T17:33:00Z", level: "INFO", source: "redis-media", message: "connected_clients=4 used_memory_human=96.2M" },
    ],
  },
  {
    name: "vector-agent",
    project: "telemetry-agent",
    image: "timberio/vector:0.44.0-alpine",
    status: "running",
    restarting: false,
    ports: "8686:8686",
    cpu: "3.1%",
    memory: "142 MiB",
    uptime: "24d 2h",
    uptimeZh: "24 天 2 小时",
    logs: [
      { id: "1", timestamp: "2026-11-28T17:31:45Z", level: "INFO", source: "vector-agent", message: "flushed events=1240 sink=loki_edge latency_ms=11" },
      { id: "2", timestamp: "2026-11-28T17:33:12Z", level: "INFO", source: "vector-agent", message: "source=docker_logs active_streams=8" },
    ],
  },
  {
    name: "node-exporter",
    project: "telemetry-agent",
    image: "prom/node-exporter:v1.9.0",
    status: "running",
    restarting: false,
    ports: "9100:9100",
    cpu: "0.4%",
    memory: "28 MiB",
    uptime: "24d 2h",
    uptimeZh: "24 天 2 小时",
    logs: [
      { id: "1", timestamp: "2026-11-28T17:32:00Z", level: "INFO", source: "node-exporter", message: "scrape completed collectors=19 duration_ms=6.4" },
    ],
  },
]

const TEXT = {
  en: {
    meta: "unix:///var/run/docker.sock · 3 stacks · 8 containers",
    stacksLabel: "Stacks",
    stacksDetail: "2 healthy · 1 degraded",
    runningContainers: "Running Containers",
    runningDetail: "1 restarting",
    unhealthy: "Unhealthy",
    composeDrift: "Compose Drift",
    tabStacks: "Stacks",
    tabContainers: "Containers",
    diffButton: "Diff",
    driftBadge: "Drift detected",
    syncedBadge: "In sync",
    runningSuffix: "running",
    redactedSecretsLabel: "Redacted secrets",
    diffTitle: "compose.yaml diff",
    containerCol: "Container",
    projectCol: "Project",
    imageCol: "Image",
    statusCol: "Status",
    portsCol: "Ports",
    resourcesCol: "CPU / Mem",
    actionsCol: "Actions",
    restarting: "Restarting",
    logsButton: "Logs",
    execButton: "Exec",
    searchContainers: "Search containers, projects, images...",
    logsTitle: "Container Logs",
    execTitle: "Simulated Container Shell",
    execMeta: "Browser-only simulated sh session (no backend socket)",
    shellConnected: (name: string, project: string) => `Connected to ${name} (${project}) · type "help" for commands`,
    shellPlaceholder: "help",
    shellInputLabel: "Simulated container shell command",
  },
  zh: {
    meta: "unix:///var/run/docker.sock · 3 个编排栈 · 8 个容器",
    stacksLabel: "编排栈",
    stacksDetail: "2 个正常 · 1 个降级",
    runningContainers: "运行中容器",
    runningDetail: "1 个重启中",
    unhealthy: "异常容器",
    composeDrift: "配置漂移",
    tabStacks: "编排栈",
    tabContainers: "容器列表",
    diffButton: "配置差异",
    driftBadge: "存在漂移",
    syncedBadge: "已对齐",
    runningSuffix: "运行中",
    redactedSecretsLabel: "已脱敏密钥变量",
    diffTitle: "compose.yaml 差异对比",
    containerCol: "容器名称",
    projectCol: "所属编排栈",
    imageCol: "镜像",
    statusCol: "状态",
    portsCol: "端口映射",
    resourcesCol: "CPU / 内存",
    actionsCol: "操作",
    restarting: "重启中",
    logsButton: "日志",
    execButton: "终端",
    searchContainers: "搜索容器、编排栈或镜像...",
    logsTitle: "容器日志",
    execTitle: "模拟容器终端",
    execMeta: "纯浏览器本地模拟 sh 会话（无后端套接字连接）",
    shellConnected: (name: string, project: string) => `已连接到 ${name} (${project}) · 输入 "help" 查看可用命令`,
    shellPlaceholder: "help",
    shellInputLabel: "模拟容器终端命令",
  },
} as const

type DockerCopy = (typeof TEXT)["en"] | (typeof TEXT)["zh"]

function runSimulatedShellCommand(command: string, container: DemoComposeContainer, locale: "en" | "zh"): string[] {
  const cleaned = command.trim()
  if (!cleaned) return []
  const uptimeLabel = locale === "zh" ? container.uptimeZh : container.uptime
  const outputs: Record<string, string[]> = {
    help: ["Available sh commands: help, ps, env, uptime, clear"],
    ps: [
      "PID   USER     TIME  COMMAND",
      `  1   root     0:14  ${container.name} --foreground`,
      " 42   root     0:00  /bin/sh",
    ],
    env: [
      `COMPOSE_PROJECT=${container.project}`,
      `CONTAINER_NAME=${container.name}`,
      `IMAGE_REF=${container.image}`,
      "LOG_FORMAT=json",
      "RUNTIME_TOKEN=placeholder-redacted",
    ],
    uptime: [`up ${uptimeLabel} · cpu ${container.cpu} · mem ${container.memory}`],
  }
  return (
    outputs[cleaned] ?? [
      `sh: ${cleaned.split(" ")[0]}: supported demo commands: help, ps, env, uptime, clear`,
    ]
  )
}

function SimulatedExecShell({
  container,
  locale,
  copy,
}: {
  container: DemoComposeContainer
  locale: "en" | "zh"
  copy: DockerCopy
}) {
  const [lines, setLines] = useState<string[]>([
    copy.shellConnected(container.name, container.project),
    "",
  ])
  const [input, setInput] = useState("")

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    const command = input.trim()
    setInput("")
    if (command === "clear") {
      setLines([])
      return
    }
    const output = runSimulatedShellCommand(command, container, locale)
    setLines((prev) => [...prev, `/ # ${command}`, ...output])
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted">{copy.execMeta}</p>
      <div className="flex h-[24rem] flex-col overflow-hidden rounded-lg border border-line bg-inverse font-mono text-xs text-inverse-ink">
        <div className="flex-1 overflow-y-auto whitespace-pre-wrap p-4 leading-6">
          {lines.map((line, index) => (
            <div key={index} className={line.startsWith("/ #") ? "text-code-ink" : undefined}>
              {line || "\u00A0"}
            </div>
          ))}
        </div>
        <form onSubmit={handleSubmit} className="flex items-center gap-2 border-t border-line/40 bg-inverse px-4 py-2.5">
          <span className="shrink-0 text-code-ink">/ #</span>
          <input
            type="text"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder={copy.shellPlaceholder}
            aria-label={copy.shellInputLabel}
            className="w-full bg-transparent text-xs text-inverse-ink placeholder:text-inverse-muted/60 focus:outline-none"
          />
        </form>
      </div>
    </div>
  )
}

function StackCard({
  stack,
  locale,
  copy,
  onOpenDiff,
}: {
  stack: DemoComposeStack
  locale: "en" | "zh"
  copy: DockerCopy
  onOpenDiff: (stack: DemoComposeStack) => void
}) {
  const note = locale === "zh" ? stack.noteZh : stack.noteEn
  return (
    <Card className="flex flex-col justify-between">
      <CardHeader className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="truncate font-mono text-sm font-semibold text-ink">{stack.name}</h2>
            <p className="truncate font-mono text-[11px] text-muted">{stack.composePath}</p>
          </div>
          <span className="shrink-0">
            <Status value={stack.status} />
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone={stack.status === "healthy" ? "success" : "warning"} className="tabular-nums">
            {stack.running}/{stack.total} {copy.runningSuffix}
          </Badge>
          <Badge tone={stack.drift ? "warning" : "neutral"}>
            {stack.drift ? copy.driftBadge : copy.syncedBadge}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col justify-between gap-3 pt-3">
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {stack.services.map((service) => (
              <Badge key={service} tone={service === "transcoder" ? "danger" : "neutral"} className="font-mono">
                {service}
              </Badge>
            ))}
          </div>
          <p className="text-xs leading-5 text-muted">{note}</p>
        </div>
        <div className="flex justify-end">
          <Button type="button" variant="secondary" size="small" onClick={() => onOpenDiff(stack)}>
            <FileDiff className="h-3.5 w-3.5" aria-hidden="true" />
            {copy.diffButton}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

function buildContainerColumns(
  locale: "en" | "zh",
  copy: DockerCopy,
  onOpenLogs: (container: DemoComposeContainer) => void,
  onOpenExec: (container: DemoComposeContainer) => void,
): DataTableColumn<DemoComposeContainer>[] {
  return [
    {
      id: "name",
      header: copy.containerCol,
      accessor: (row) => row.name,
      cell: (row) => <span className="font-mono text-xs font-semibold text-ink">{row.name}</span>,
      nowrap: true,
    },
    {
      id: "project",
      header: copy.projectCol,
      accessor: (row) => row.project,
      hideBelow: "sm",
      cell: (row) => <Badge className="font-mono">{row.project}</Badge>,
      nowrap: true,
    },
    {
      id: "image",
      header: copy.imageCol,
      accessor: (row) => row.image,
      truncate: true,
      hideBelow: "lg",
      cell: (row) => <span className="font-mono text-xs text-muted">{row.image}</span>,
    },
    {
      id: "status",
      header: copy.statusCol,
      accessor: (row) => row.status,
      nowrap: true,
      cell: (row) => (
        <div className="inline-flex items-center gap-1.5">
          <Status value={row.status} label={row.restarting ? copy.restarting : undefined} />
          {row.restarting ? (
            <span className="font-mono text-[11px] tabular-nums text-muted">
              {locale === "zh" ? row.uptimeZh : row.uptime}
            </span>
          ) : null}
        </div>
      ),
    },
    {
      id: "ports",
      header: copy.portsCol,
      accessor: (row) => row.ports,
      hideBelow: "md",
      nowrap: true,
      cell: (row) => <span className="font-mono text-xs text-muted">{row.ports}</span>,
    },
    {
      id: "resources",
      header: copy.resourcesCol,
      accessor: (row) => `${row.cpu} · ${row.memory}`,
      numeric: true,
      hideBelow: "xl",
      nowrap: true,
      cell: (row) => <span className="font-mono text-xs text-muted">{row.cpu} · {row.memory}</span>,
    },
    {
      id: "actions",
      header: copy.actionsCol,
      align: "right",
      nowrap: true,
      cell: (row) => (
        <div className="inline-flex items-center justify-end gap-1.5">
          <Button type="button" variant="secondary" size="small" onClick={() => onOpenLogs(row)}>
            <ScrollText className="h-3.5 w-3.5" aria-hidden="true" />
            {copy.logsButton}
          </Button>
          <Button type="button" variant="secondary" size="small" onClick={() => onOpenExec(row)}>
            <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
            {copy.execButton}
          </Button>
        </div>
      ),
    },
  ]
}

function DockerComposeTabBody({
  tab,
  locale,
  copy,
  onOpenDiff,
  onOpenLogs,
  onOpenExec,
}: {
  tab: ComposeTab
  locale: "en" | "zh"
  copy: DockerCopy
  onOpenDiff: (stack: DemoComposeStack) => void
  onOpenLogs: (container: DemoComposeContainer) => void
  onOpenExec: (container: DemoComposeContainer) => void
}) {
  if (tab === "stacks") {
    return (
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {STACKS.map((stack) => (
          <StackCard key={stack.id} stack={stack} locale={locale} copy={copy} onOpenDiff={onOpenDiff} />
        ))}
      </div>
    )
  }
  return (
    <DataTable
      columns={buildContainerColumns(locale, copy, onOpenLogs, onOpenExec)}
      rows={CONTAINERS}
      rowKey={(row) => row.name}
      searchable
      searchPlaceholder={copy.searchContainers}
    />
  )
}

function DockerComposeSheets({
  locale,
  copy,
  diffStack,
  logTarget,
  execTarget,
  onCloseDiff,
  onCloseLogs,
  onCloseExec,
}: {
  locale: "en" | "zh"
  copy: DockerCopy
  diffStack: DemoComposeStack | null
  logTarget: DemoComposeContainer | null
  execTarget: DemoComposeContainer | null
  onCloseDiff: () => void
  onCloseLogs: () => void
  onCloseExec: () => void
}) {
  return (
    <>
      <Sheet
        open={diffStack !== null}
        onClose={onCloseDiff}
        title={diffStack ? `${diffStack.name} · ${copy.diffTitle}` : ""}
        meta={diffStack?.composePath}
        size="xl"
      >
        {diffStack ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="warning" className="max-w-full whitespace-normal break-words text-left">
                {copy.redactedSecretsLabel}: {diffStack.redactedEnvs.join(", ")}
              </Badge>
            </div>
            <CodeDiffViewer title={diffStack.composePath} unifiedDiff={diffStack.unifiedDiff} />
          </div>
        ) : null}
      </Sheet>

      <Sheet
        open={logTarget !== null}
        onClose={onCloseLogs}
        title={logTarget ? `${logTarget.name} · ${copy.logsTitle}` : ""}
        meta={logTarget ? `${logTarget.project} · ${logTarget.image}` : undefined}
        size="xl"
      >
        {logTarget ? (
          <LogViewer
            key={`${logTarget.project}/${logTarget.name}`}
            title={`${logTarget.project}/${logTarget.name}`}
            lines={logTarget.logs}
            defaultShowTimestamps
            downloadFileName={`${logTarget.name}.log`}
          />
        ) : null}
      </Sheet>

      <Sheet
        open={execTarget !== null}
        onClose={onCloseExec}
        title={execTarget ? `${execTarget.name} · ${copy.execTitle}` : ""}
        meta={execTarget ? `${execTarget.project} · /bin/sh` : undefined}
        size="lg"
      >
        {execTarget ? <SimulatedExecShell key={execTarget.name} container={execTarget} locale={locale} copy={copy} /> : null}
      </Sheet>
    </>
  )
}

export function DemoDockerComposeWorkspace() {
  const { locale } = useLocale()
  const copy = TEXT[locale]
  const [tab, setTab] = useState<ComposeTab>("stacks")
  const [diffStack, setDiffStack] = useState<DemoComposeStack | null>(null)
  const [logTarget, setLogTarget] = useState<DemoComposeContainer | null>(null)
  const [execTarget, setExecTarget] = useState<DemoComposeContainer | null>(null)

  const tabs: Array<[ComposeTab, string]> = [
    ["stacks", copy.tabStacks],
    ["containers", copy.tabContainers],
  ]

  return (
    <div className="space-y-4">
      <PageHeader title="Docker Compose" meta={copy.meta} />

      <StatGrid>
        <StatTile label={copy.stacksLabel} value="3" detail={copy.stacksDetail} />
        <StatTile label={copy.runningContainers} value="7 / 8" detail={copy.runningDetail} />
        <StatTile label={copy.unhealthy} value="1" tone="warning" detail="transcoder" />
        <StatTile label={copy.composeDrift} value="1" tone="info" detail="media-pipeline" />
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

      <DockerComposeTabBody
        tab={tab}
        locale={locale}
        copy={copy}
        onOpenDiff={setDiffStack}
        onOpenLogs={setLogTarget}
        onOpenExec={setExecTarget}
      />

      <DockerComposeSheets
        locale={locale}
        copy={copy}
        diffStack={diffStack}
        logTarget={logTarget}
        execTarget={execTarget}
        onCloseDiff={() => setDiffStack(null)}
        onCloseLogs={() => setLogTarget(null)}
        onCloseExec={() => setExecTarget(null)}
      />
    </div>
  )
}
