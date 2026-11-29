import { Camera, HardDrive, RotateCcw, Terminal, Trash2 } from "lucide-react"
import { useState, type FormEvent } from "react"
import type { ConfirmActionRequest, DataTableColumn } from "@reliaforge/plugin-sdk"
import { PageHeader } from "@/components/common/PageHeader"
import { ConfirmActionDialog } from "@/components/ops/ConfirmActionDialog"
import { DataTable } from "@/components/ops/DataTable"
import { Sheet } from "@/components/ops/Sheet"
import { Sparkline } from "@/components/ops/Sparkline"
import { StatGrid, StatTile } from "@/components/ops/StatGrid"
import { Status } from "@/components/ops/Status"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { useLocale } from "@/i18n/useLocale"

interface DemoGuest {
  vmid: number
  kind: "QEMU" | "LXC"
  name: string
  ip?: string
  tags: string[]
  status: string
  cpu: string
  memory: string
  disk: string
  uptime: string
}

interface DemoSnapshot {
  name: string
  createdAt: string
  vmState: string
  description: string
}

interface DemoBackupJob {
  id: string
  vmid: number
  guest: string
  storage: string
  size: string
  duration: string
  lastRun: string
  status: "healthy" | "warning"
  staleNote?: string
}

interface DemoSmartDisk {
  device: string
  model: string
  bus: string
  health: string
  temp: string
  wearout: string
}

const GUESTS: DemoGuest[] = [
  { vmid: 101, kind: "QEMU", name: "ingress-gw-01", ip: "198.51.100.11", tags: ["edge", "gateway"], status: "running", cpu: "8.0% · 4c", memory: "2.00 GiB / 4.00 GiB", disk: "13.0 GiB / 64.0 GiB", uptime: "45d 0h" },
  { vmid: 102, kind: "QEMU", name: "k8s-node-01", ip: "198.51.100.12", tags: ["k8s", "control-plane"], status: "running", cpu: "24.0% · 12c", memory: "12.0 GiB / 24.0 GiB", disk: "89.4 GiB / 320.0 GiB", uptime: "45d 0h" },
  { vmid: 103, kind: "QEMU", name: "k8s-node-02", ip: "198.51.100.13", tags: ["k8s", "worker"], status: "running", cpu: "19.0% · 12c", memory: "10.0 GiB / 24.0 GiB", disk: "76.4 GiB / 320.0 GiB", uptime: "45d 0h" },
  { vmid: 201, kind: "LXC", name: "artifact-cache", tags: ["ci", "cache"], status: "running", cpu: "6.0% · 2c", memory: "1.00 GiB / 4.00 GiB", disk: "16.8 GiB / 59.6 GiB", uptime: "30d 0h" },
  { vmid: 202, kind: "LXC", name: "log-relay", tags: ["telemetry"], status: "running", cpu: "5.0% · 2c", memory: "512.0 MiB / 2.00 GiB", disk: "3.73 GiB / 29.8 GiB", uptime: "30d 0h" },
]

function buildInitialSnapshots(): Record<number, DemoSnapshot[]> {
  const map: Record<number, DemoSnapshot[]> = {}
  for (const guest of GUESTS) {
    map[guest.vmid] = [
      { name: "pre-upgrade-2026-11", createdAt: "2026-11-26 03:15 UTC", vmState: guest.kind === "QEMU" ? "RAM + disk" : "rootfs", description: "Pre-kernel patch checkpoint" },
      { name: "baseline-clean", createdAt: "2026-11-01 02:00 UTC", vmState: "disk only", description: "Initial hardened baseline" },
    ]
  }
  return map
}

const BACKUP_JOBS: DemoBackupJob[] = [
  { id: "bk-101", vmid: 101, guest: "ingress-gw-01", storage: "pbs-offsite", size: "13.4 GiB", duration: "2m 18s", lastRun: "6h ago", status: "healthy" },
  { id: "bk-102", vmid: 102, guest: "k8s-node-01", storage: "pbs-offsite", size: "88.2 GiB", duration: "9m 42s", lastRun: "6h ago", status: "healthy" },
  { id: "bk-103", vmid: 103, guest: "k8s-node-02", storage: "ceph-backups", size: "75.9 GiB", duration: "8m 15s", lastRun: "6h ago", status: "healthy" },
  { id: "bk-201", vmid: 201, guest: "artifact-cache", storage: "pbs-offsite", size: "16.8 GiB", duration: "3m 04s", lastRun: "54h ago", status: "warning", staleNote: "Stale · 54h" },
  { id: "bk-202", vmid: 202, guest: "log-relay", storage: "ceph-backups", size: "3.7 GiB", duration: "0m 48s", lastRun: "6h ago", status: "healthy" },
]

const SMART_DISKS: DemoSmartDisk[] = [
  { device: "/dev/nvme0n1", model: "Samsung PM9A3 960GB", bus: "NVMe", health: "PASSED", temp: "34°C", wearout: "4%" },
  { device: "/dev/nvme1n1", model: "Samsung PM9A3 960GB", bus: "NVMe", health: "PASSED", temp: "35°C", wearout: "4%" },
  { device: "/dev/sda", model: "Enterprise SSD 1.92TB", bus: "SATA SSD", health: "PASSED", temp: "31°C", wearout: "8%" },
]

const STORAGE_POOLS = [
  { name: "ceph-backups", type: "rbd", used: "1.29 TiB / 3.64 TiB (36%)", free: "Free 2.35 TiB", pct: 36 },
  { name: "nvme-vmstore", type: "lvmthin", used: "197.4 GiB / 894.1 GiB (22%)", free: "Free 696.6 GiB", pct: 22 },
]

const SERIES_BY_RANGE = {
  "1h": { cpu: [14, 16, 15, 19, 17, 18, 20, 18, 17, 18], mem: [38, 39, 39, 40, 40, 41, 41, 41, 41, 41], netIn: [48, 52, 60, 58, 66, 69, 71, 73, 72, 73], netOut: [28, 31, 34, 36, 39, 41, 42, 44, 43, 44] },
  "24h": { cpu: [11, 13, 21, 27, 22, 16, 15, 19, 20, 18], mem: [36, 37, 38, 40, 41, 40, 40, 41, 41, 41], netIn: [32, 41, 78, 84, 65, 51, 59, 72, 74, 73], netOut: [20, 26, 48, 52, 44, 34, 38, 45, 44, 44] },
  "7d": { cpu: [15, 18, 24, 19, 16, 22, 18, 17, 20, 18], mem: [34, 35, 36, 38, 39, 39, 40, 40, 41, 41], netIn: [45, 55, 72, 61, 53, 68, 70, 64, 71, 73], netOut: [29, 35, 46, 39, 35, 42, 44, 41, 43, 44] },
} as const

type ProxmoxTab = "guests" | "backups" | "disks"

const TEXT = {
  en: {
    guestsTab: "Guests",
    backupsTab: "Backups",
    disksTab: "Disks & SMART",
    name: "Name",
    status: "Status",
    memory: "Memory",
    disk: "Disk",
    uptime: "Uptime",
    actions: "Actions",
    shell: "Shell",
    snapshots: "Snapshots",
    snapshotsTitle: "Snapshots",
    snapshotPlaceholder: "Snapshot name (e.g. pre-patch)",
    createSnapshot: "Create Snapshot",
    rollback: "Rollback",
    delete: "Delete",
    vmState: "VM State",
    createdAt: "Created",
    noSnapshots: "No snapshots found for this guest.",
    rollbackNotice: "Simulated rollback applied to",
    netIn: "Net In",
    netOut: "Net Out",
    active: "Active",
    search: "Search VMID, name, tags...",
    all: "All",
    storage: "Storage",
    size: "Size",
    duration: "Duration",
    lastRun: "Last Backup",
    staleBadge: "Stale · 54h",
    device: "Device",
    model: "Model",
    bus: "Bus",
    smartStatus: "SMART",
    temp: "Temp",
    wearout: "Wearout",
    zfsTitle: "ZFS Pool Status",
    zfsLastScrub: "Last scrub 2d ago · 0 errors repaired",
    confirmRollbackTitle: "Roll back guest snapshot",
    confirmRollbackDesc: "Reverts guest disk and memory state to the selected snapshot (browser-only demo).",
    confirmDeleteTitle: "Delete guest snapshot",
    confirmDeleteDesc: "Removes this snapshot from the simulated Proxmox guest state.",
  },
  zh: {
    guestsTab: "虚拟机与容器",
    backupsTab: "备份任务",
    disksTab: "磁盘与 SMART",
    name: "名称",
    status: "状态",
    memory: "内存",
    disk: "磁盘",
    uptime: "运行时长",
    actions: "操作",
    shell: "终端",
    snapshots: "快照",
    snapshotsTitle: "快照管理",
    snapshotPlaceholder: "快照名称（如 pre-patch）",
    createSnapshot: "创建快照",
    rollback: "回滚",
    delete: "删除",
    vmState: "状态保存",
    createdAt: "创建时间",
    noSnapshots: "当前实例暂无快照。",
    rollbackNotice: "已模拟回滚至快照",
    netIn: "网络入站",
    netOut: "网络出站",
    active: "活跃",
    search: "搜索 VMID、名称、标签...",
    all: "全部",
    storage: "存储目标",
    size: "大小",
    duration: "耗时",
    lastRun: "最近备份",
    staleBadge: "已过期 · 54h",
    device: "设备",
    model: "型号",
    bus: "总线",
    smartStatus: "SMART",
    temp: "温度",
    wearout: "磨损度",
    zfsTitle: "ZFS 存储池状态",
    zfsLastScrub: "上次校验 2 天前 · 0 错误修复",
    confirmRollbackTitle: "回滚实例快照",
    confirmRollbackDesc: "将实例磁盘与内存状态回退至所选快照（仅浏览器本地仿真）。",
    confirmDeleteTitle: "删除实例快照",
    confirmDeleteDesc: "从模拟 Proxmox 实例中移除该快照。",
  },
} as const

type ProxmoxCopy = (typeof TEXT)["en"] | (typeof TEXT)["zh"]

function runMockCommand(cmd: string, guestName: string): string[] {
  const cleaned = cmd.trim()
  if (!cleaned) return []
  const commands: Record<string, string[]> = {
    help: ["Simulated LXC shell commands: uptime, df -h, free -h, ps, ls, uname -a, clear"],
    uptime: [" 07:42:18 up 30 days,  0:14,  1 user,  load average: 0.14, 0.18, 0.16"],
    "df -h": [
      "Filesystem      Size  Used Avail Use% Mounted on",
      "/dev/loop0       60G   17G   41G  29% /",
      "tmpfs           2.0G   12M  2.0G   1% /run",
    ],
    "free -h": [
      "               total        used        free      shared  buff/cache   available",
      "Mem:           4.0Gi       1.0Gi       2.4Gi        16Mi       612Mi       2.9Gi",
    ],
    ps: [
      "  PID TTY          TIME CMD",
      "    1 ?        00:04:12 systemd",
      `  142 ?        00:18:45 ${guestName}d --listen=:5000`,
      "  884 pts/0    00:00:00 bash",
    ],
    ls: ["cache.db  config.yaml  healthcheck.sh  logs/"],
    "uname -a": [`Linux ${guestName} 6.8.12-pve #1 SMP PREEMPT_DYNAMIC x86_64 GNU/Linux`],
  }
  return (
    commands[cleaned] ?? [
      `bash: ${cleaned.split(" ")[0]}: demo shell supports: help, uptime, df -h, free -h, ps, ls, uname -a, clear`,
    ]
  )
}

function MockLxcTerminal({ guest }: { guest: DemoGuest }) {
  const [history, setHistory] = useState<string[]>([
    `LXC ${guest.vmid} (${guest.name}) · commands: help, uptime, df -h, free -h, ps, ls, clear`,
    "",
  ])
  const [input, setInput] = useState("")

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    const cmd = input.trim()
    setInput("")
    if (cmd === "clear") {
      setHistory([])
      return
    }
    const output = runMockCommand(cmd, guest.name)
    setHistory((prev) => [...prev, `root@${guest.name}:~# ${cmd}`, ...output])
  }

  return (
    <div className="flex h-[28rem] flex-col overflow-hidden rounded-lg border border-line bg-inverse font-mono text-xs text-inverse-ink">
      <div className="flex-1 overflow-y-auto whitespace-pre-wrap p-4 leading-6">
        {history.map((line, i) => (
          <div key={i} className={line.startsWith("root@") ? "text-accent" : undefined}>
            {line || "\u00A0"}
          </div>
        ))}
      </div>
      <form onSubmit={onSubmit} className="flex items-center gap-2 border-t border-line bg-inverse px-4 py-2.5">
        <span className="shrink-0 text-accent">root@{guest.name}:~#</span>
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="uptime"
          aria-label="Mock terminal command"
          className="w-full bg-transparent text-xs text-inverse-ink placeholder:text-inverse-muted focus:outline-none"
        />
      </form>
    </div>
  )
}

function buildSnapshotDialogRequest(
  pendingAction: { kind: "rollback" | "delete"; snapName: string } | null,
  guest: DemoGuest | null,
  copy: ProxmoxCopy,
): ConfirmActionRequest | null {
  if (!pendingAction || !guest) return null
  const isRollback = pendingAction.kind === "rollback"
  return {
    title: isRollback ? copy.confirmRollbackTitle : copy.confirmDeleteTitle,
    description: isRollback ? copy.confirmRollbackDesc : copy.confirmDeleteDesc,
    risk: isRollback ? "sensitive" : "destructive",
    targetLabel: copy.snapshotsTitle,
    targetValue: pendingAction.snapName,
    confirmButtonLabel: isRollback ? copy.rollback : copy.delete,
    details: [{ label: "Guest", value: `${guest.kind} ${guest.vmid} (${guest.name})` }],
  }
}

function SnapshotList({
  snapshots,
  copy,
  onSelectAction,
}: {
  snapshots: DemoSnapshot[]
  copy: ProxmoxCopy
  onSelectAction: (action: { kind: "rollback" | "delete"; snapName: string }) => void
}) {
  if (snapshots.length === 0) {
    return (
      <div className="rounded-lg border border-line">
        <p className="px-4 py-6 text-center text-xs text-muted">{copy.noSnapshots}</p>
      </div>
    )
  }
  return (
    <div className="divide-y divide-line rounded-lg border border-line">
      {snapshots.map((snap) => (
        <div key={snap.name} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono font-semibold text-ink">{snap.name}</span>
              <Badge>{snap.vmState}</Badge>
            </div>
            <p className="text-muted">
              {snap.createdAt} · {snap.description}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              type="button"
              variant="secondary"
              size="small"
              onClick={() => onSelectAction({ kind: "rollback", snapName: snap.name })}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              {copy.rollback}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="small"
              onClick={() => onSelectAction({ kind: "delete", snapName: snap.name })}
              className="text-danger-ink hover:bg-danger-soft"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              {copy.delete}
            </Button>
          </div>
        </div>
      ))}
    </div>
  )
}

function SnapshotsSheet({
  guest,
  snapshots,
  copy,
  onClose,
  onCreate,
  onRollback,
  onDelete,
}: {
  guest: DemoGuest | null
  snapshots: DemoSnapshot[]
  copy: ProxmoxCopy
  onClose: () => void
  onCreate: (vmid: number, name: string) => void
  onRollback: (vmid: number, name: string) => void
  onDelete: (vmid: number, name: string) => void
}) {
  const [newName, setNewName] = useState("")
  const [notice, setNotice] = useState<string | null>(null)
  const [pendingAction, setPendingAction] = useState<{ kind: "rollback" | "delete"; snapName: string } | null>(null)

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    const trimmed = newName.trim()
    if (!guest || !trimmed) return
    onCreate(guest.vmid, trimmed)
    setNewName("")
    setNotice(null)
  }

  const dialogRequest = buildSnapshotDialogRequest(pendingAction, guest, copy)

  const confirmAction = () => {
    if (!guest || !pendingAction) return
    if (pendingAction.kind === "rollback") {
      onRollback(guest.vmid, pendingAction.snapName)
      setNotice(`${copy.rollbackNotice}: ${pendingAction.snapName}`)
    } else {
      onDelete(guest.vmid, pendingAction.snapName)
    }
    setPendingAction(null)
  }

  return (
    <>
      <Sheet
        open={guest !== null}
        onClose={() => {
          setNotice(null)
          onClose()
        }}
        title={guest ? `${guest.kind} ${guest.vmid} · ${guest.name} · ${copy.snapshotsTitle}` : ""}
        size="lg"
      >
        {guest ? (
          <div className="space-y-4">
            <form onSubmit={handleSubmit} className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder={copy.snapshotPlaceholder}
                aria-label={copy.snapshotPlaceholder}
                className="min-w-[12rem] flex-1 rounded-md border border-line bg-panel-inset px-3 py-1.5 text-xs text-ink placeholder:text-muted focus:border-accent focus:outline-none"
              />
              <Button type="submit" size="small" disabled={!newName.trim()}>
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                {copy.createSnapshot}
              </Button>
            </form>

            {notice ? (
              <p role="status" className="rounded-md border border-success/30 bg-success-soft px-3 py-2 text-xs text-success-ink">
                {notice}
              </p>
            ) : null}

            <SnapshotList snapshots={snapshots} copy={copy} onSelectAction={setPendingAction} />
          </div>
        ) : null}
      </Sheet>

      <ConfirmActionDialog
        open={pendingAction !== null}
        request={dialogRequest}
        onConfirm={confirmAction}
        onCancel={() => setPendingAction(null)}
      />
    </>
  )
}

function buildProxmoxColumns(
  copy: ProxmoxCopy,
  onOpenShell: (guest: DemoGuest) => void,
  onOpenSnapshots: (guest: DemoGuest) => void,
): DataTableColumn<DemoGuest>[] {
  return [
    {
      id: "vmid",
      header: "ID",
      accessor: (r) => r.vmid,
      numeric: true,
      nowrap: true,
      cell: (r) => (
        <span className="inline-flex items-center gap-2 font-mono">
          <Badge>{r.kind}</Badge>
          <span>{r.vmid}</span>
        </span>
      ),
    },
    {
      id: "name",
      header: copy.name,
      accessor: (r) => `${r.name} ${r.ip ?? ""} ${r.tags.join(" ")}`,
      cell: (r) => (
        <span className="inline-flex flex-wrap items-center gap-1.5">
          <span className="font-semibold text-ink">{r.name}</span>
          {r.ip ? <Badge tone="info" className="font-mono">{r.ip}</Badge> : null}
          {r.tags.map((tag) => (
            <Badge key={tag}>{tag}</Badge>
          ))}
        </span>
      ),
    },
    { id: "status", header: copy.status, accessor: (r) => r.status, cell: (r) => <Status value={r.status} /> },
    { id: "cpu", header: "CPU", accessor: (r) => r.cpu, numeric: true, nowrap: true, cell: (r) => <span className="font-mono text-xs">{r.cpu}</span> },
    { id: "memory", header: copy.memory, accessor: (r) => r.memory, numeric: true, nowrap: true, hideBelow: "md", cell: (r) => <span className="font-mono text-xs">{r.memory}</span> },
    { id: "disk", header: copy.disk, accessor: (r) => r.disk, numeric: true, nowrap: true, hideBelow: "lg", cell: (r) => <span className="font-mono text-xs">{r.disk}</span> },
    { id: "uptime", header: copy.uptime, accessor: (r) => r.uptime, numeric: true, nowrap: true, hideBelow: "xl", cell: (r) => <span className="font-mono text-xs text-muted">{r.uptime}</span> },
    {
      id: "actions",
      header: copy.actions,
      align: "right",
      nowrap: true,
      cell: (r) => (
        <span className="inline-flex items-center justify-end gap-1.5">
          <Button type="button" variant="secondary" size="small" onClick={() => onOpenSnapshots(r)}>
            <Camera className="h-3.5 w-3.5" aria-hidden="true" />
            {copy.snapshots}
          </Button>
          {r.kind === "LXC" ? (
            <Button type="button" variant="secondary" size="small" onClick={() => onOpenShell(r)}>
              <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
              {copy.shell}
            </Button>
          ) : null}
        </span>
      ),
    },
  ]
}

function StoragePoolGrid({ activeLabel }: { activeLabel: string }) {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {STORAGE_POOLS.map((pool) => (
        <Card key={pool.name}>
          <CardContent className="space-y-2 py-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-ink">
                {pool.name} <span className="font-normal text-muted">{pool.type}</span>
              </span>
              <Status value="healthy" label={activeLabel} />
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-neutral-soft">
              <div className="h-full rounded-full bg-accent" style={{ width: `${pool.pct}%` }} />
            </div>
            <div className="flex justify-between text-xs text-muted tabular-nums">
              <span>{pool.used}</span>
              <span>{pool.free}</span>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

function BackupsTab({ copy }: { copy: ProxmoxCopy }) {
  const columns: DataTableColumn<DemoBackupJob>[] = [
    { id: "vmid", header: "VMID", accessor: (r) => r.vmid, numeric: true, nowrap: true, cell: (r) => <span className="font-mono text-xs">{r.vmid}</span> },
    { id: "guest", header: copy.name, accessor: (r) => r.guest, cell: (r) => <span className="font-semibold text-ink">{r.guest}</span> },
    { id: "storage", header: copy.storage, accessor: (r) => r.storage, cell: (r) => <Badge className="font-mono">{r.storage}</Badge> },
    { id: "size", header: copy.size, accessor: (r) => r.size, numeric: true, nowrap: true, cell: (r) => <span className="font-mono text-xs">{r.size}</span> },
    { id: "duration", header: copy.duration, accessor: (r) => r.duration, numeric: true, nowrap: true, hideBelow: "md", cell: (r) => <span className="font-mono text-xs text-muted">{r.duration}</span> },
    {
      id: "lastRun",
      header: copy.lastRun,
      accessor: (r) => r.lastRun,
      nowrap: true,
      cell: (r) => (
        <span className="inline-flex items-center gap-1.5 font-mono text-xs">
          <span>{r.lastRun}</span>
          {r.staleNote ? <Badge tone="warning">{copy.staleBadge}</Badge> : null}
        </span>
      ),
    },
    { id: "status", header: copy.status, accessor: (r) => r.status, cell: (r) => <Status value={r.status} /> },
  ]
  return <DataTable columns={columns} rows={BACKUP_JOBS} rowKey={(r) => r.id} searchable searchPlaceholder={copy.search} />
}

function DisksSmartTab({ copy }: { copy: ProxmoxCopy }) {
  const columns: DataTableColumn<DemoSmartDisk>[] = [
    { id: "device", header: copy.device, accessor: (r) => r.device, nowrap: true, cell: (r) => <span className="font-mono font-semibold text-ink">{r.device}</span> },
    { id: "model", header: copy.model, accessor: (r) => r.model, cell: (r) => <span className="text-xs text-ink">{r.model}</span> },
    { id: "bus", header: copy.bus, accessor: (r) => r.bus, cell: (r) => <Badge>{r.bus}</Badge> },
    { id: "smart", header: copy.smartStatus, accessor: (r) => r.health, cell: (r) => <Status value="healthy" label={r.health} /> },
    { id: "temp", header: copy.temp, accessor: (r) => r.temp, numeric: true, nowrap: true, cell: (r) => <span className="font-mono text-xs">{r.temp}</span> },
    { id: "wearout", header: copy.wearout, accessor: (r) => r.wearout, numeric: true, nowrap: true, cell: (r) => <span className="font-mono text-xs">{r.wearout}</span> },
  ]
  return (
    <div className="space-y-4">
      <DataTable columns={columns} rows={SMART_DISKS} rowKey={(r) => r.device} />
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2 py-3">
          <div className="flex items-center gap-2">
            <HardDrive className="h-4 w-4 text-muted" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-ink">{copy.zfsTitle}</h2>
          </div>
          <Status value="online" label="ONLINE" />
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="space-y-1">
            <div className="font-mono font-semibold text-ink">rpool · mirror-0 (nvme0n1, nvme1n1)</div>
            <p className="text-muted">{copy.zfsLastScrub}</p>
          </div>
          <div className="font-mono text-muted tabular-nums">197.4 GiB / 894.1 GiB (22%)</div>
        </CardContent>
      </Card>
    </div>
  )
}

export function DemoProxmoxWorkspace() {
  const { locale } = useLocale()
  const copy = TEXT[locale]
  const [range, setRange] = useState<"1h" | "24h" | "7d">("1h")
  const [tab, setTab] = useState<ProxmoxTab>("guests")
  const [kindFilter, setKindFilter] = useState<"ALL" | "QEMU" | "LXC">("ALL")
  const [terminalGuest, setTerminalGuest] = useState<DemoGuest | null>(null)
  const [snapshotGuest, setSnapshotGuest] = useState<DemoGuest | null>(null)
  const [snapshotsByGuest, setSnapshotsByGuest] = useState<Record<number, DemoSnapshot[]>>(buildInitialSnapshots)

  const series = SERIES_BY_RANGE[range]
  const rows = kindFilter === "ALL" ? GUESTS : GUESTS.filter((g) => g.kind === kindFilter)
  const columns = buildProxmoxColumns(copy, setTerminalGuest, setSnapshotGuest)

  const createSnapshot = (vmid: number, name: string) => {
    setSnapshotsByGuest((prev) => ({
      ...prev,
      [vmid]: [
        { name, createdAt: "Just now", vmState: "running", description: "Operator manual checkpoint" },
        ...(prev[vmid] ?? []),
      ],
    }))
  }

  const deleteSnapshot = (vmid: number, name: string) => {
    setSnapshotsByGuest((prev) => ({
      ...prev,
      [vmid]: (prev[vmid] ?? []).filter((s) => s.name !== name),
    }))
  }

  const tabs: Array<[ProxmoxTab, string]> = [
    ["guests", copy.guestsTab],
    ["backups", copy.backupsTab],
    ["disks", copy.disksTab],
  ]

  return (
    <div className="space-y-4">
      <PageHeader
        title="Proxmox"
        meta={
          <>
            <span className="font-mono text-ink">pve-prod-01</span>
            <Status value="online" />
            <span>PVE 9.1.1 · Up 45d 0h · 3/3 VM · 2/2 LXC</span>
          </>
        }
        actions={
          <div className="inline-flex rounded-md border border-line bg-panel-inset p-0.5">
            {(["1h", "24h", "7d"] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className={`rounded px-2.5 py-1 text-xs font-medium ${range === r ? "bg-panel text-accent" : "text-muted hover:text-ink"}`}
              >
                {r}
              </button>
            ))}
          </div>
        }
      />

      <StatGrid>
        <StatTile label="CPU %" value="18.0%" meta="32 cores" chart={<Sparkline values={[...series.cpu]} color="accent" />} />
        <StatTile label={copy.memory} value="26.4 GiB" meta="/ 64.0 GiB (41%)" chart={<Sparkline values={[...series.mem]} color="accent" />} />
        <StatTile label={copy.netIn} value="73.2 KB/s" chart={<Sparkline values={[...series.netIn]} color="info" />} />
        <StatTile label={copy.netOut} value="44.2 KB/s" chart={<Sparkline values={[...series.netOut]} color="accent" />} />
      </StatGrid>

      <div className="flex flex-wrap gap-2 border-b border-line pb-2">
        {tabs.map(([id, label]) => (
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

      {tab === "guests" ? (
        <div className="space-y-4">
          <StoragePoolGrid activeLabel={copy.active} />
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(r) => String(r.vmid)}
            searchable
            searchPlaceholder={copy.search}
            toolbar={
              <div className="inline-flex rounded-md border border-line bg-panel p-0.5">
                {(["ALL", "QEMU", "LXC"] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setKindFilter(k)}
                    className={`rounded px-2 py-0.5 text-xs font-medium ${kindFilter === k ? "bg-accent-soft text-accent" : "text-muted hover:text-ink"}`}
                  >
                    {k === "ALL" ? copy.all : k}
                  </button>
                ))}
              </div>
            }
          />
        </div>
      ) : tab === "backups" ? (
        <BackupsTab copy={copy} />
      ) : (
        <DisksSmartTab copy={copy} />
      )}

      <Sheet
        open={terminalGuest !== null}
        onClose={() => setTerminalGuest(null)}
        title={terminalGuest ? `LXC ${terminalGuest.vmid} · ${terminalGuest.name}` : ""}
        size="lg"
      >
        {terminalGuest ? <MockLxcTerminal guest={terminalGuest} /> : null}
      </Sheet>

      <SnapshotsSheet
        guest={snapshotGuest}
        snapshots={snapshotGuest ? (snapshotsByGuest[snapshotGuest.vmid] ?? []) : []}
        copy={copy}
        onClose={() => setSnapshotGuest(null)}
        onCreate={createSnapshot}
        onRollback={() => {}}
        onDelete={deleteSnapshot}
      />
    </div>
  )
}
