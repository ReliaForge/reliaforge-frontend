import { describe, expect, it } from "vitest"
import { version } from "../../package.json"
import { demoApi } from "@/api/demoAdapter"

describe("demoApi", () => {
  it("returns a validated, internally consistent read-only platform snapshot", async () => {
    const [status, catalog] = await Promise.all([
      demoApi.getPlatformStatus(),
      demoApi.listPlugins(),
    ])

    expect(status.version).toBe(version)
    expect(status.plugins).toEqual({
      total: 12,
      running: 12,
      degraded: 0,
      stopped: 0,
      error: 0,
    })
    expect(catalog.plugins.map((plugin) => plugin.id)).toEqual([
      "demo",
      "runbook",
      "infra_overview",
      "proxmox",
      "kubernetes",
      "gitops_argocd",
      "observability",
      "ops_audit",
      "docker_compose",
      "edge_health",
      "storage_backup",
      "ops_runbooks",
    ])
    expect(catalog.plugins.every((plugin) => plugin.available_actions.length === 0)).toBe(true)
    expect(catalog.plugins[1].dependencies).toEqual([
      { id: "demo", version: "^1.0.0", optional: false },
    ])
    expect(catalog.plugins[1].health.details).toEqual({ service_running: true })
    expect(catalog.plugins[2].dependencies.every((dep) => dep.optional)).toBe(true)
    expect(catalog.plugins[2].dependencies.map((dep) => dep.id)).toEqual([
      "proxmox",
      "kubernetes",
      "observability",
      "gitops_argocd",
      "ops_audit",
      "docker_compose",
      "edge_health",
      "storage_backup",
    ])
    expect(catalog.plugins[2].health.details).toEqual({ providers_configured: 8 })
    expect(catalog.plugins[2].frontend.nav[0]).toMatchObject({
      label: "Overview",
      label_zh: "总览",
      section: "workspace",
    })
    const opsRunbooks = catalog.plugins.find((plugin) => plugin.id === "ops_runbooks")
    expect(opsRunbooks?.frontend.ui_mode).toBe("schema")
  })

  it("returns independent objects so consumers cannot mutate the fixture", async () => {
    const first = await demoApi.listPlugins()
    first.plugins[0].settings_schema.tampered = true
    first.plugins.push(first.plugins[0])

    const second = await demoApi.listPlugins()
    expect(second.plugins).toHaveLength(12)
    expect(second.plugins[0].settings_schema).not.toHaveProperty("tampered")
  })

  it("reports missing plugins and rejects lifecycle writes", async () => {
    await expect(demoApi.getPlugin("missing")).rejects.toThrow("Demo plugin not found: missing")
    await expect(demoApi.runPluginAction("demo", "stop")).rejects.toThrow(
      "Lifecycle actions are unavailable in the read-only demo.",
    )
  })

  it("honors an already aborted request", async () => {
    const controller = new AbortController()
    controller.abort()
    await expect(demoApi.listPlugins(controller.signal)).rejects.toHaveProperty("name", "AbortError")
    await expect(demoApi.getOperatorIdentity(controller.signal)).rejects.toHaveProperty("name", "AbortError")
  })

  it("returns an independent operator identity fixture", async () => {
    const first = await demoApi.getOperatorIdentity()
    expect(first).toEqual({
      identity: "sre-demo@example.com",
      source: "demo",
      role: "admin",
      groups: ["sre-admin"],
    })

    first.groups.push("tampered")
    first.role = "viewer"

    const second = await demoApi.getOperatorIdentity()
    expect(second).toEqual({
      identity: "sre-demo@example.com",
      source: "demo",
      role: "admin",
      groups: ["sre-admin"],
    })
  })
})
