import { RefreshCw, ShieldCheck } from "lucide-react"
import { useState } from "react"
import type { DataTableColumn } from "@reliaforge/plugin-sdk"
import { PageHeader } from "@/components/common/PageHeader"
import { DataTable } from "@/components/ops/DataTable"
import { Sheet } from "@/components/ops/Sheet"
import { StatGrid, StatTile } from "@/components/ops/StatGrid"
import { Status } from "@/components/ops/Status"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useLocale } from "@/i18n/useLocale"

type StorageTab = "mounts" | "pools" | "backups"

interface DemoMountpoint {
  mountpoint: string
  filesystem: "NFSv4" | "ext4" | "SMB"
  mounted: boolean
  sentinelOk: boolean
  usedPct: number
  capacityLabel: string
}

interface DemoStoragePool {
  name: string
  driver: "ZFS"
  state: "ONLINE" | "DEGRADED"
  used: string
  pct: number
  lastScrub: string
  lastScrubZh: string
  vdevs: string
  diagnosticEn: string
  diagnosticZh: string
}

interface DemoBackupSla {
  target: string
  ageHours: number
  maxHours: number
  status: "healthy" | "degraded"
  snapshotPath: string
  size: string
  lastSuccess: string
  noteEn: string
  noteZh: string
}

const MOUNTPOINTS: DemoMountpoint[] = [
  { mountpoint: "/mnt/nas-media", filesystem: "NFSv4", mounted: true, sentinelOk: true, usedPct: 64, capacityLabel: "3.2 TiB / 5.0 TiB" },
  { mountpoint: "/mnt/pbs-datastore", filesystem: "ext4", mounted: true, sentinelOk: true, usedPct: 48, capacityLabel: "1.9 TiB / 4.0 TiB" },
  { mountpoint: "/mnt/k8s-pv-nfs", filesystem: "NFSv4", mounted: true, sentinelOk: true, usedPct: 52, capacityLabel: "1.04 TiB / 2.0 TiB" },
  { mountpoint: "/mnt/archive-smb", filesystem: "SMB", mounted: true, sentinelOk: true, usedPct: 78, capacityLabel: "6.2 TiB / 8.0 TiB" },
]

const STORAGE_POOLS: DemoStoragePool[] = [
  {
    name: "tank-nvme",
    driver: "ZFS",
    state: "ONLINE",
    used: "1.1 TiB / 3.6 TiB",
    pct: 31,
    lastScrub: "2d ago",
    lastScrubZh: "2 天前",
    vdevs: "mirror-0 (nvme0n1, nvme1n1) · 0 errors",
    diagnosticEn: "ZFS scrub completed with zero checksum or read errors.",
    diagnosticZh: "ZFS 巡检完成，未发现校验错误或读取异常。",
  },
  {
    name: "archive-hdd",
    driver: "ZFS",
    state: "DEGRADED",
    used: "9.4 TiB / 14.5 TiB",
    pct: 65,
    lastScrub: "14d ago · scrub warning",
    lastScrubZh: "14 天前 · 巡检告警",
    vdevs: "raidz1-0 (sda, sdb, sdc) · sdc 2 checksum repairs",
    diagnosticEn: "Scrub warning: 2 checksum errors repaired on sdc; schedule SMART extended test.",
    diagnosticZh: "巡检告警：sdc 修复 2 次校验和错误，建议安排 SMART 扩展自检。",
  },
]

const BACKUP_SLAS: DemoBackupSla[] = [
  {
    target: "pve-nightly-pbs",
    ageHours: 4,
    maxHours: 24,
    status: "healthy",
    snapshotPath: "/mnt/pbs-datastore/vm/pve-nightly-pbs/2026-11-28",
    size: "412 GiB",
    lastSuccess: "2026-11-28T13:30:00Z",
    noteEn: "Nightly Proxmox datastore verification succeeded within SLA.",
    noteZh: "每夜 Proxmox 备份校验按时完成，满足 SLA 要求。",
  },
  {
    target: "k8s-etcd-snapshot",
    ageHours: 2,
    maxHours: 6,
    status: "healthy",
    snapshotPath: "/mnt/pbs-datastore/etcd/k8s-etcd-20261128-1530.db",
    size: "1.8 GiB",
    lastSuccess: "2026-11-28T15:30:00Z",
    noteEn: "Encrypted etcd snapshot verified via sentinel checksum.",
    noteZh: "加密 etcd 快照已通过校验和验证。",
  },
  {
    target: "offsite-restic-media",
    ageHours: 52,
    maxHours: 48,
    status: "degraded",
    snapshotPath: "/mnt/archive-smb/restic/media-repo/snapshots/49a12bc0",
    size: "2.7 TiB",
    lastSuccess: "2026-11-26T13:30:00Z",
    noteEn: "Stale backup: offsite upload stalled on stale repository lock after network reset.",
    noteZh: "备份过期：异地上传在网络重置后受阻于残留仓库锁。",
  },
]

const TEXT = {
  en: {
    title: "Storage & Backup",
    checkNow: "Check Now",
    checkedInitial: "Checked 1m ago",
    checkedJustNow: "Checked just now",
    poolSummaryMeta: "2 pools · 1 degraded",
    statMountpoints: "Mountpoints",
    statPools: "Storage Pools",
    statPoolsDetail: "1 degraded",
    statFreshBackups: "Fresh Backups",
    statStaleSla: "Stale SLA",
    tabMounts: "Mountpoints",
    tabPools: "Storage Pools",
    tabBackups: "Backup SLA",
    colMountpoint: "Mountpoint",
    colFs: "Filesystem",
    colState: "State",
    colSentinel: "Sentinel",
    colCapacity: "Capacity",
    mounted: "mounted",
    sentinelOk: "sentinel OK",
    lastScrub: "Last scrub",
    poolDiagTitle: "Pool Diagnostics",
    fieldDriver: "Pool Driver",
    fieldPoolState: "Pool State",
    fieldUsage: "Capacity",
    fieldVdevs: "VDEV Topology",
    fieldDiagnostics: "Diagnostics",
    colTarget: "Backup Target",
    colLastAge: "Last Backup",
    colSlaMax: "Max SLA",
    colStatus: "Status",
    staleLabel: "stale",
    backupDiagTitle: "Backup SLA Diagnostics",
    fieldSnapshotPath: "Snapshot Path",
    fieldSize: "Snapshot Size",
    fieldLastSuccess: "Last Success",
    fieldThreshold: "SLA Threshold",
    searchMounts: "Search mountpoints, filesystems...",
    searchBackups: "Search backup targets, status...",
  },
  zh: {
    title: "存储与备份",
    checkNow: "立即检查",
    checkedInitial: "1 分钟前检查",
    checkedJustNow: "刚刚完成检查",
    poolSummaryMeta: "2 个存储池 · 1 个降级",
    statMountpoints: "挂载点",
    statPools: "存储池",
    statPoolsDetail: "1 个降级",
    statFreshBackups: "新鲜备份",
    statStaleSla: "SLA 过期",
    tabMounts: "挂载点",
    tabPools: "存储池",
    tabBackups: "备份 SLA",
    colMountpoint: "挂载路径",
    colFs: "文件系统",
    colState: "挂载状态",
    colSentinel: "哨兵校验",
    colCapacity: "容量使用",
    mounted: "已挂载",
    sentinelOk: "哨兵正常",
    lastScrub: "上次巡检",
    poolDiagTitle: "存储池诊断",
    fieldDriver: "存储驱动",
    fieldPoolState: "池状态",
    fieldUsage: "已用容量",
    fieldVdevs: "VDEV 拓扑",
    fieldDiagnostics: "诊断结论",
    colTarget: "备份任务",
    colLastAge: "最近备份",
    colSlaMax: "SLA 上限",
    colStatus: "状态",
    staleLabel: "已过期",
    backupDiagTitle: "备份 SLA 诊断",
    fieldSnapshotPath: "快照路径",
    fieldSize: "快照大小",
    fieldLastSuccess: "最近成功时间",
    fieldThreshold: "SLA 阈值",
    searchMounts: "搜索挂载点或文件系统...",
    searchBackups: "搜索备份目标或状态...",
  },
} as const

type StorageCopy = (typeof TEXT)["en"] | (typeof TEXT)["zh"]

function CapacityBar({ pct, tone }: { pct: number; tone: "accent" | "warning" }) {
  const fillClass = tone === "warning" ? "bg-warning" : "bg-accent"
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-soft">
      <div className={`h-full rounded-full ${fillClass}`} style={{ width: `${Math.min(100, Math.max(2, pct))}%` }} />
    </div>
  )
}

function buildMountColumns(copy: StorageCopy): DataTableColumn<DemoMountpoint>[] {
  return [
    {
      id: "mountpoint",
      header: copy.colMountpoint,
      accessor: (row) => row.mountpoint,
      cell: (row) => <span className="font-mono text-xs font-semibold text-ink">{row.mountpoint}</span>,
    },
    {
      id: "filesystem",
      header: copy.colFs,
      accessor: (row) => row.filesystem,
      nowrap: true,
      cell: (row) => <Badge className="font-mono">{row.filesystem}</Badge>,
    },
    {
      id: "mounted",
      header: copy.colState,
      accessor: (row) => (row.mounted ? copy.mounted : "unmounted"),
      nowrap: true,
      cell: () => <Status value="healthy" label={copy.mounted} />,
    },
    {
      id: "sentinel",
      header: copy.colSentinel,
      accessor: (row) => (row.sentinelOk ? copy.sentinelOk : "missing"),
      nowrap: true,
      cell: () => (
        <Badge tone="success" className="gap-1">
          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
          {copy.sentinelOk}
        </Badge>
      ),
    },
    {
      id: "capacity",
      header: copy.colCapacity,
      accessor: (row) => row.usedPct,
      numeric: true,
      cell: (row) => (
        <div className="min-w-[8rem] space-y-1">
          <div className="flex items-center justify-between gap-2 font-mono text-xs text-muted">
            <span>{row.usedPct}%</span>
            <span className="hidden sm:inline">{row.capacityLabel}</span>
          </div>
          <CapacityBar pct={row.usedPct} tone={row.usedPct >= 75 ? "warning" : "accent"} />
        </div>
      ),
    },
  ]
}

function buildBackupColumns(copy: StorageCopy): DataTableColumn<DemoBackupSla>[] {
  return [
    {
      id: "target",
      header: copy.colTarget,
      accessor: (row) => row.target,
      cell: (row) => <span className="font-mono text-xs font-semibold text-ink">{row.target}</span>,
    },
    {
      id: "age",
      header: copy.colLastAge,
      accessor: (row) => row.ageHours,
      numeric: true,
      nowrap: true,
      cell: (row) => <span className="font-mono text-xs text-ink">{row.ageHours}h</span>,
    },
    {
      id: "maxHours",
      header: copy.colSlaMax,
      accessor: (row) => row.maxHours,
      numeric: true,
      nowrap: true,
      cell: (row) => <span className="font-mono text-xs text-muted">{row.maxHours}h max</span>,
    },
    {
      id: "status",
      header: copy.colStatus,
      accessor: (row) => row.status,
      nowrap: true,
      cell: (row) => (
        <div className="inline-flex items-center gap-1.5">
          <Status value={row.status} />
          {row.status === "degraded" ? <Badge tone="warning">{copy.staleLabel}</Badge> : null}
        </div>
      ),
    },
  ]
}

function StoragePoolsGrid({
  locale,
  copy,
  onSelectPool,
}: {
  locale: "en" | "zh"
  copy: StorageCopy
  onSelectPool: (pool: DemoStoragePool) => void
}) {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {STORAGE_POOLS.map((pool) => {
        const scrubLabel = locale === "zh" ? pool.lastScrubZh : pool.lastScrub
        const isDegraded = pool.state === "DEGRADED"
        return (
          <button
            key={pool.name}
            type="button"
            onClick={() => onSelectPool(pool)}
            className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-lg"
          >
            <Card className="transition-colors hover:bg-panel-inset">
              <CardContent className="space-y-2.5 py-3.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-sm font-semibold text-ink">
                    {pool.name} <span className="font-sans text-xs font-normal text-muted">{pool.driver}</span>
                  </span>
                  <Status value={isDegraded ? "degraded" : "healthy"} label={pool.state} />
                </div>
                <CapacityBar pct={pool.pct} tone={isDegraded ? "warning" : "accent"} />
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted tabular-nums">
                  <span className="font-mono">{pool.used}</span>
                  <span>{copy.lastScrub}: {scrubLabel}</span>
                </div>
              </CardContent>
            </Card>
          </button>
        )
      })}
    </div>
  )
}

function PoolDetailBody({ pool, locale, copy }: { pool: DemoStoragePool; locale: "en" | "zh"; copy: StorageCopy }) {
  const diagnostic = locale === "zh" ? pool.diagnosticZh : pool.diagnosticEn
  return (
    <div className="space-y-4 text-xs">
      <dl className="divide-y divide-line rounded-lg border border-line bg-panel-inset">
        <div className="flex items-center justify-between gap-4 px-4 py-3">
          <dt className="text-muted">{copy.fieldDriver}</dt>
          <dd className="font-mono text-ink">{pool.driver}</dd>
        </div>
        <div className="flex items-center justify-between gap-4 px-4 py-3">
          <dt className="text-muted">{copy.fieldPoolState}</dt>
          <dd><Status value={pool.state === "DEGRADED" ? "degraded" : "healthy"} label={pool.state} /></dd>
        </div>
        <div className="flex items-center justify-between gap-4 px-4 py-3">
          <dt className="text-muted">{copy.fieldUsage}</dt>
          <dd className="font-mono text-ink">{pool.used} ({pool.pct}%)</dd>
        </div>
        <div className="flex items-center justify-between gap-4 px-4 py-3">
          <dt className="text-muted">{copy.fieldVdevs}</dt>
          <dd className="font-mono text-right text-ink">{pool.vdevs}</dd>
        </div>
      </dl>
      <div className="space-y-1.5">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">{copy.fieldDiagnostics}</h3>
        <p className="rounded-md border border-line bg-panel-inset px-3 py-2.5 leading-5 text-ink">{diagnostic}</p>
      </div>
    </div>
  )
}

function BackupDetailBody({ backup, locale, copy }: { backup: DemoBackupSla; locale: "en" | "zh"; copy: StorageCopy }) {
  const note = locale === "zh" ? backup.noteZh : backup.noteEn
  return (
    <div className="space-y-4 text-xs">
      <dl className="divide-y divide-line rounded-lg border border-line bg-panel-inset">
        <div className="flex items-center justify-between gap-4 px-4 py-3">
          <dt className="text-muted">{copy.fieldSnapshotPath}</dt>
          <dd className="break-all font-mono text-right text-ink">{backup.snapshotPath}</dd>
        </div>
        <div className="flex items-center justify-between gap-4 px-4 py-3">
          <dt className="text-muted">{copy.fieldSize}</dt>
          <dd className="font-mono text-ink">{backup.size}</dd>
        </div>
        <div className="flex items-center justify-between gap-4 px-4 py-3">
          <dt className="text-muted">{copy.fieldLastSuccess}</dt>
          <dd className="font-mono text-ink">{backup.lastSuccess}</dd>
        </div>
        <div className="flex items-center justify-between gap-4 px-4 py-3">
          <dt className="text-muted">{copy.fieldThreshold}</dt>
          <dd className="font-mono text-ink">{backup.ageHours}h / {backup.maxHours}h max</dd>
        </div>
      </dl>
      <div className="space-y-1.5">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">{copy.fieldDiagnostics}</h3>
        <p className="rounded-md border border-line bg-panel-inset px-3 py-2.5 leading-5 text-ink">{note}</p>
      </div>
    </div>
  )
}

function StorageTabBody({
  tab,
  locale,
  copy,
  onSelectPool,
  onSelectBackup,
}: {
  tab: StorageTab
  locale: "en" | "zh"
  copy: StorageCopy
  onSelectPool: (pool: DemoStoragePool) => void
  onSelectBackup: (backup: DemoBackupSla) => void
}) {
  if (tab === "mounts") {
    return (
      <DataTable
        columns={buildMountColumns(copy)}
        rows={MOUNTPOINTS}
        rowKey={(row) => row.mountpoint}
        searchable
        searchPlaceholder={copy.searchMounts}
      />
    )
  }
  if (tab === "pools") {
    return <StoragePoolsGrid locale={locale} copy={copy} onSelectPool={onSelectPool} />
  }
  return (
    <DataTable
      columns={buildBackupColumns(copy)}
      rows={BACKUP_SLAS}
      rowKey={(row) => row.target}
      searchable
      searchPlaceholder={copy.searchBackups}
      onRowClick={onSelectBackup}
    />
  )
}

export function DemoStorageBackupWorkspace() {
  const { locale } = useLocale()
  const copy = TEXT[locale]
  const [tab, setTab] = useState<StorageTab>("mounts")
  const [checkCount, setCheckCount] = useState(0)
  const [selectedPool, setSelectedPool] = useState<DemoStoragePool | null>(null)
  const [selectedBackup, setSelectedBackup] = useState<DemoBackupSla | null>(null)

  const tabs: Array<[StorageTab, string]> = [
    ["mounts", copy.tabMounts],
    ["pools", copy.tabPools],
    ["backups", copy.tabBackups],
  ]

  return (
    <div className="space-y-4">
      <PageHeader
        title={copy.title}
        meta={
          <>
            <Status value="degraded" label={copy.poolSummaryMeta} />
            <span>{checkCount > 0 ? copy.checkedJustNow : copy.checkedInitial}</span>
          </>
        }
        actions={
          <Button type="button" variant="secondary" size="small" onClick={() => setCheckCount((count) => count + 1)}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {copy.checkNow}
          </Button>
        }
      />

      <StatGrid>
        <StatTile label={copy.statMountpoints} value="4 / 4" detail={copy.sentinelOk} />
        <StatTile label={copy.statPools} value="2" detail={copy.statPoolsDetail} />
        <StatTile label={copy.statFreshBackups} value="2 / 3" detail="PBS + etcd" />
        <StatTile label={copy.statStaleSla} value="1" tone="warning" detail="offsite-restic-media" />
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

      <StorageTabBody
        tab={tab}
        locale={locale}
        copy={copy}
        onSelectPool={setSelectedPool}
        onSelectBackup={setSelectedBackup}
      />

      <Sheet
        open={selectedPool !== null}
        onClose={() => setSelectedPool(null)}
        title={selectedPool ? `${selectedPool.name} · ${copy.poolDiagTitle}` : ""}
        meta={selectedPool ? `${selectedPool.driver} · ${selectedPool.state}` : undefined}
        size="md"
      >
        {selectedPool ? <PoolDetailBody pool={selectedPool} locale={locale} copy={copy} /> : null}
      </Sheet>

      <Sheet
        open={selectedBackup !== null}
        onClose={() => setSelectedBackup(null)}
        title={selectedBackup ? `${selectedBackup.target} · ${copy.backupDiagTitle}` : ""}
        meta={selectedBackup ? `${selectedBackup.ageHours}h / ${selectedBackup.maxHours}h max` : undefined}
        size="md"
      >
        {selectedBackup ? <BackupDetailBody backup={selectedBackup} locale={locale} copy={copy} /> : null}
      </Sheet>
    </div>
  )
}
