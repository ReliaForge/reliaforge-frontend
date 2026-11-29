export interface PaletteAttentionItem {
  id: string
  source: string
  severity: "warning" | "danger"
  kind: string
  target: string
  count?: number | null
  detail: string
  route: string
}

export interface PaletteK8sNodeDetail {
  name: string
  ready: boolean
  pods_running: number
  pods_total: number
  cpu_ratio?: number | null
  mem_ratio?: number | null
}

export interface PaletteTopologyGuest {
  vmid: number
  kind: string
  name: string
  status: string
  cpu_ratio?: number | null
  mem_ratio?: number | null
  k8s_node?: string | null
  k8s_node_detail?: PaletteK8sNodeDetail | null
}

export interface PaletteTopologyHost {
  host: string
  status: string
  cpu_ratio?: number
  mem_ratio?: number
  guests: PaletteTopologyGuest[]
}

export interface PaletteDeepLink {
  label: string
  href: string
}

export interface PaletteCatalogEntry {
  id: string
  name: string
  category: string
  status?: string
  summary: string
  workload_ref?: string | null
  proxmox_vmid?: number | null
  links: PaletteDeepLink[]
}

export interface PaletteAssetSnapshot {
  attention_items: PaletteAttentionItem[]
  topology: PaletteTopologyHost[]
  catalog: PaletteCatalogEntry[]
}

export interface FetchPaletteAssetsOptions {
  isDemo: boolean
  hasInfraOverview: boolean
  signal?: AbortSignal
}

const SNAPSHOT_ENDPOINT = "/api/v1/plugins/infra_overview/snapshot"
const CACHE_TTL_MS = 30_000

export const EMPTY_PALETTE_ASSETS: PaletteAssetSnapshot = {
  attention_items: [],
  topology: [],
  catalog: [],
}

const ZH_CATALOG_CATEGORIES: Record<string, string> = {
  apps: "应用",
  automation: "自动化",
  "core services": "核心服务",
  home: "家居",
  infra: "基础设施",
  infrastructure: "基础设施",
  media: "媒体",
  monitoring: "监控",
  network: "网络",
  observability: "可观测性",
  platform: "平台",
  storage: "存储",
  tools: "工具",
}

/** Localizes standard catalog category labels for Chinese UI while preserving custom values. */
export function localizeCatalogCategory(category: string, locale: string): string {
  const trimmed = category.trim()
  if (!trimmed) return category
  if (locale === "zh" || locale === "zh-CN") {
    return ZH_CATALOG_CATEGORIES[trimmed.toLowerCase()] ?? category
  }
  return category
}

export const DEMO_PALETTE_ASSETS: PaletteAssetSnapshot = {
  attention_items: [
    {
      id: "k8s-oom",
      source: "kubernetes",
      severity: "danger",
      kind: "OOMKilled",
      target: "checkout-worker Pod OOMKilled",
      detail: "exit 137 · 1 restart in checkout",
      route: "/p/kubernetes",
    },
    {
      id: "edge-tls",
      source: "edge_health",
      severity: "warning",
      kind: "14d TLS",
      target: "api.example.com TLS cert expires in 14d",
      detail: "Let's Encrypt R11 · renewal pending",
      route: "/p/edge_health",
    },
    {
      id: "backup-stale",
      source: "storage_backup",
      severity: "warning",
      kind: "52h stale",
      target: "offsite-restic-media backup stale 52h",
      detail: "Exceeds 48h RPO threshold",
      route: "/p/storage_backup",
    },
    {
      id: "gitops-drift",
      source: "gitops_argocd",
      severity: "warning",
      kind: "OutOfSync",
      target: "checkout-worker OutOfSync manifest diff",
      detail: "replicas 2 → 3 · memory 512Mi → 1Gi",
      route: "/p/gitops_argocd",
    },
  ],
  topology: [
    {
      host: "pve-prod-01",
      status: "online",
      cpu_ratio: 0.18,
      mem_ratio: 0.41,
      guests: [
        { vmid: 101, kind: "qemu", name: "ingress-gw-01", status: "running", cpu_ratio: 0.08, mem_ratio: 0.5 },
        {
          vmid: 102,
          kind: "qemu",
          name: "k8s-node-01",
          status: "running",
          cpu_ratio: 0.24,
          mem_ratio: 0.5,
          k8s_node: "k8s-node-01",
          k8s_node_detail: {
            name: "k8s-node-01",
            ready: true,
            pods_running: 12,
            pods_total: 12,
            cpu_ratio: 0.15,
            mem_ratio: 0.48,
          },
        },
        {
          vmid: 103,
          kind: "qemu",
          name: "k8s-node-02",
          status: "running",
          cpu_ratio: 0.19,
          mem_ratio: 0.42,
          k8s_node: "k8s-node-02",
          k8s_node_detail: {
            name: "k8s-node-02",
            ready: true,
            pods_running: 12,
            pods_total: 16,
            cpu_ratio: 0.12,
            mem_ratio: 0.39,
          },
        },
        { vmid: 201, kind: "lxc", name: "artifact-cache", status: "running", cpu_ratio: 0.06, mem_ratio: 0.25 },
        { vmid: 202, kind: "lxc", name: "log-relay", status: "running", cpu_ratio: 0.05, mem_ratio: 0.25 },
      ],
    },
  ],
  catalog: [
    {
      id: "payments",
      name: "Payments API",
      category: "Core Services",
      status: "healthy",
      summary: "3/3 Ready",
      workload_ref: "Deployment/payments/payments-api",
      proxmox_vmid: null,
      links: [{ label: "Open", href: "https://reliaforge.dev/" }],
    },
    {
      id: "checkout",
      name: "Checkout Worker",
      category: "Core Services",
      status: "degraded",
      summary: "2/2 Ready · 1 OOM restart",
      workload_ref: "Deployment/checkout/checkout-worker",
      proxmox_vmid: null,
      links: [{ label: "Metrics", href: "https://docs.reliaforge.dev/" }],
    },
    {
      id: "ledger",
      name: "Ledger Sync",
      category: "Core Services",
      status: "healthy",
      summary: "2/2 Ready",
      workload_ref: "Deployment/payments/ledger-sync",
      proxmox_vmid: null,
      links: [{ label: "Traces", href: "https://docs.reliaforge.dev/" }],
    },
    {
      id: "ingress",
      name: "Ingress Gateway",
      category: "Platform",
      status: "healthy",
      summary: "2/2 Ready",
      workload_ref: "Deployment/platform/ingress-gateway",
      proxmox_vmid: null,
      links: [{ label: "Routes", href: "https://docs.reliaforge.dev/" }],
    },
    {
      id: "grafana",
      name: "Grafana",
      category: "Observability",
      status: "healthy",
      summary: "1/1 Ready",
      workload_ref: "Deployment/monitoring/grafana",
      proxmox_vmid: null,
      links: [{ label: "Dashboards", href: "https://docs.reliaforge.dev/" }],
    },
    {
      id: "cache",
      name: "Artifact Cache",
      category: "Platform",
      status: "healthy",
      summary: "LXC 201 · running",
      workload_ref: null,
      proxmox_vmid: 201,
      links: [{ label: "Registry", href: "https://docs.reliaforge.dev/" }],
    },
  ],
}

interface CachedAssetEntry {
  fetchedAt: number
  snapshot: PaletteAssetSnapshot
}

let cachedEntry: CachedAssetEntry | null = null

/** Clears the in-memory command palette live-asset cache. */
export function clearPaletteAssetCache(): void {
  cachedEntry = null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback
}

function asOptionalString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null
}

function asOptionalNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null
}

function normalizeList<T>(raw: unknown, parse: (item: unknown) => T | null): T[] {
  if (!Array.isArray(raw)) return []
  return raw.map(parse).filter((item): item is T => item !== null)
}

function normalizeAttentionItem(raw: unknown): PaletteAttentionItem | null {
  if (!isRecord(raw)) return null
  const id = asString(raw.id)
  const target = asString(raw.target)
  if (!id || !target) return null
  return {
    id,
    source: asString(raw.source, "infra_overview"),
    severity: raw.severity === "danger" ? "danger" : "warning",
    kind: asString(raw.kind, "alert"),
    target,
    count: asOptionalNumber(raw.count),
    detail: asString(raw.detail),
    route: asString(raw.route, "/"),
  }
}

function normalizeK8sNodeDetail(raw: unknown): PaletteK8sNodeDetail | null {
  if (!isRecord(raw)) return null
  const name = asString(raw.name)
  if (!name) return null
  return {
    name,
    ready: raw.ready !== false,
    pods_running: asOptionalNumber(raw.pods_running) ?? 0,
    pods_total: asOptionalNumber(raw.pods_total) ?? 0,
    cpu_ratio: asOptionalNumber(raw.cpu_ratio),
    mem_ratio: asOptionalNumber(raw.mem_ratio),
  }
}

function normalizeGuest(raw: unknown): PaletteTopologyGuest | null {
  if (!isRecord(raw)) return null
  const vmid = asOptionalNumber(raw.vmid)
  const name = asString(raw.name)
  if (vmid === null || !name) return null
  return {
    vmid,
    kind: asString(raw.kind, "qemu"),
    name,
    status: asString(raw.status, "unknown"),
    cpu_ratio: asOptionalNumber(raw.cpu_ratio),
    mem_ratio: asOptionalNumber(raw.mem_ratio),
    k8s_node: asOptionalString(raw.k8s_node),
    k8s_node_detail: normalizeK8sNodeDetail(raw.k8s_node_detail),
  }
}

function normalizeHost(raw: unknown): PaletteTopologyHost | null {
  if (!isRecord(raw)) return null
  const host = asString(raw.host)
  if (!host) return null
  return {
    host,
    status: asString(raw.status, "online"),
    guests: normalizeList(raw.guests, normalizeGuest),
  }
}

function normalizeDeepLink(raw: unknown): PaletteDeepLink | null {
  if (!isRecord(raw)) return null
  const label = asString(raw.label)
  const href = asString(raw.href)
  if (!label || !href) return null
  return { label, href }
}

function normalizeCatalogEntry(raw: unknown): PaletteCatalogEntry | null {
  if (!isRecord(raw)) return null
  const id = asString(raw.id)
  const name = asString(raw.name)
  if (!id || !name) return null
  return {
    id,
    name,
    category: asString(raw.category, "Apps"),
    status: asString(raw.status, "unknown"),
    summary: asString(raw.summary),
    workload_ref: asOptionalString(raw.workload_ref),
    proxmox_vmid: asOptionalNumber(raw.proxmox_vmid),
    links: normalizeList(raw.links, normalizeDeepLink),
  }
}

function normalizeSnapshot(raw: unknown): PaletteAssetSnapshot {
  if (!isRecord(raw)) return EMPTY_PALETTE_ASSETS
  return {
    attention_items: normalizeList(raw.attention_items, normalizeAttentionItem),
    topology: normalizeList(raw.topology, normalizeHost),
    catalog: normalizeList(raw.catalog, normalizeCatalogEntry),
  }
}

function readCachedSnapshot(now: number): PaletteAssetSnapshot | null {
  if (!cachedEntry) return null
  if (now - cachedEntry.fetchedAt >= CACHE_TTL_MS) {
    cachedEntry = null
    return null
  }
  return cachedEntry.snapshot
}

/**
 * Fetches infrastructure assets for the command palette from demo data or the
 * running `infra_overview` snapshot endpoint with a 30s in-memory TTL cache.
 */
export async function fetchPaletteAssets(
  options: FetchPaletteAssetsOptions,
): Promise<PaletteAssetSnapshot> {
  if (options.isDemo) return DEMO_PALETTE_ASSETS
  if (!options.hasInfraOverview) return EMPTY_PALETTE_ASSETS

  const cached = readCachedSnapshot(Date.now())
  if (cached) return cached

  try {
    const response = await fetch(SNAPSHOT_ENDPOINT, {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
      signal: options.signal,
    })
    if (!response.ok) return EMPTY_PALETTE_ASSETS
    const payload: unknown = await response.json()
    const snapshot = normalizeSnapshot(payload)
    cachedEntry = { fetchedAt: Date.now(), snapshot }
    return snapshot
  } catch {
    return EMPTY_PALETTE_ASSETS
  }
}
