import type { ReliaForgeFrontendPlugin } from "@reliaforge/plugin-sdk"
import { DemoDockerComposeWorkspace } from "@/demo/demoDockerCompose"
import { DemoEdgeHealthWorkspace } from "@/demo/demoEdgeHealth"
import { DemoGitOpsWorkspace } from "@/demo/demoGitOps"
import { DemoKubernetesWorkspace } from "@/demo/demoKubernetes"
import { DemoAuditWorkspace, DemoObservabilityWorkspace } from "@/demo/demoObservability"
import { DemoInfraOverviewWorkspace } from "@/demo/demoOverview"
import { DemoProxmoxWorkspace } from "@/demo/demoProxmox"
import { DemoStorageBackupWorkspace } from "@/demo/demoStorageBackup"

export const DEMO_FRONTEND_PLUGINS: Record<string, ReliaForgeFrontendPlugin> = {
  infra_overview: {
    apiVersion: "v1",
    id: "infra_overview",
    meta: {
      name: "Infra Overview",
      nameZh: "基础设施总览",
      description: "Aggregates topology and service health across optional infrastructure providers.",
      descriptionZh: "聚合各基础设施插件的集群拓扑、关注事项与服务目录。",
    },
    routes: [{ path: "", element: DemoInfraOverviewWorkspace }],
  },
  proxmox: {
    apiVersion: "v1",
    id: "proxmox",
    meta: {
      name: "Proxmox VE",
      nameZh: "Proxmox VE",
      description: "Inspects Proxmox nodes, guests, storage pools, tasks, and LXC terminals.",
      descriptionZh: "查看 Proxmox 节点、虚拟机与容器快照、备份健康及存储磁盘状态。",
    },
    routes: [{ path: "", element: DemoProxmoxWorkspace }],
  },
  kubernetes: {
    apiVersion: "v1",
    id: "kubernetes",
    meta: {
      name: "Kubernetes",
      nameZh: "Kubernetes",
      description: "Inspects cluster nodes, workloads, pod logs, and scoped operational actions.",
      descriptionZh: "管理多集群节点、工作负载、崩溃诊断、PVC 用量及实时日志。",
    },
    routes: [{ path: "", element: DemoKubernetesWorkspace }],
  },
  docker_compose: {
    apiVersion: "v1",
    id: "docker_compose",
    meta: {
      name: "Docker Compose",
      nameZh: "Docker Compose",
      description: "Inspects Docker Compose stacks, container logs, config diffs, and guarded container operations.",
      descriptionZh: "检查 Docker Compose 编排栈、配置差异、容器日志与受控终端。",
    },
    routes: [{ path: "", element: DemoDockerComposeWorkspace }],
  },
  gitops_argocd: {
    apiVersion: "v1",
    id: "gitops_argocd",
    meta: {
      name: "Argo CD GitOps",
      nameZh: "Argo CD GitOps",
      description: "Tracks Argo CD application sync status, out-of-sync resources, and controlled syncs.",
      descriptionZh: "追踪 Argo CD 应用同步状态、清单差异、同步历史与受控同步。",
    },
    routes: [{ path: "", element: DemoGitOpsWorkspace }],
  },
  observability: {
    apiVersion: "v1",
    id: "observability",
    meta: {
      name: "Observability",
      nameZh: "可观测性",
      description: "Queries Prometheus metrics, Loki logs, Tempo traces, Cilium Hubble eBPF service flow maps, and Alertmanager alerts.",
      descriptionZh: "查询 Prometheus 指标、Loki 日志、Tempo 链路、Cilium Hubble eBPF 服务链路拓扑与 Alertmanager 告警静默。",
    },
    routes: [{ path: "", element: DemoObservabilityWorkspace }],
  },
  edge_health: {
    apiVersion: "v1",
    id: "edge_health",
    meta: {
      name: "Edge Health",
      nameZh: "边缘拨测",
      description: "Monitors HTTP/TCP endpoints, TLS certificate expiration, and split-horizon DNS checks.",
      descriptionZh: "监控 HTTP/TCP 端点可用性、TLS 证书到期时间及 DNS 解析校验。",
    },
    routes: [{ path: "", element: DemoEdgeHealthWorkspace }],
  },
  storage_backup: {
    apiVersion: "v1",
    id: "storage_backup",
    meta: {
      name: "Storage & Backup",
      nameZh: "存储与备份",
      description: "Verifies mountpoints, storage pool health, and backup freshness SLAs.",
      descriptionZh: "校验挂载点哨兵文件、ZFS 存储池健康状态与备份时效 SLA。",
    },
    routes: [{ path: "", element: DemoStorageBackupWorkspace }],
  },
  ops_audit: {
    apiVersion: "v1",
    id: "ops_audit",
    meta: {
      name: "Operations Audit",
      nameZh: "运维审计",
      description: "Records platform lifecycle transitions and operator actions in an audit timeline.",
      descriptionZh: "记录平台生命周期变更、插件操作与终端会话的审计时间线。",
    },
    routes: [{ path: "", element: DemoAuditWorkspace }],
  },
}
