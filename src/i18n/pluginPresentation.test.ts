import { describe, expect, it } from "vitest"
import { translate } from "@/i18n/messages"
import {
  canOpenPluginWorkspace,
  countEffectiveAttention,
  isAttentionPlugin,
  isUnconfigured,
  pluginPresentation,
  resolvePluginWorkspaceRoute,
} from "@/i18n/pluginPresentation"
import type { PluginView } from "@/types/plugin"

const runbook: PluginView = {
  id: "runbook",
  name: "Runbook Preview",
  version: "1.0.0",
  description: "Builds deterministic, read-only runbook previews from typed plugin capabilities.",
  api_version: "v1",
  state: "running",
  available_actions: [],
  dependencies: [{ id: "demo", version: "^1.0.0", optional: false }],
  capabilities: ["runbook.preview"],
  settings_schema: { type: "object", properties: { title: { type: "string" } } },
  frontend: {
    category: "Examples",
    ui_mode: "none",
    nav: [],
    provides_themes: [],
    entry_url: null,
    style_url: null,
  },
  health: { status: "healthy", details: null },
}

describe("pluginPresentation", () => {
  it("localizes only display copy while the contract object stays canonical", () => {
    const localized = pluginPresentation(runbook, (key, values) => translate("zh", key, values), { locale: "zh" })

    expect(localized).toEqual({
      name: "运行手册预览",
      description: "只读运行手册预览插件。",
      category: "示例",
    })
    expect(runbook).toMatchObject({
      id: "runbook",
      name: "Runbook Preview",
      capabilities: ["runbook.preview"],
      settings_schema: { properties: { title: { type: "string" } } },
    })
  })

  it("supports optional localized plugin meta overrides without altering backend fields", () => {
    const custom = { ...runbook, id: "proxmox", name: "Proxmox VE", description: "Backend description" }
    expect(
      pluginPresentation(custom, (key, values) => translate("zh", key, values), {
        locale: "zh",
        meta: {
          name: "Proxmox",
          nameZh: "Proxmox 虚拟化",
          description: "PVE nodes and guests",
          descriptionZh: "管理 PVE 节点与虚拟机",
        },
      }),
    ).toMatchObject({
      name: "Proxmox 虚拟化",
      description: "管理 PVE 节点与虚拟机",
    })
  })

  it("does not rewrite arbitrary backend-provided plugin prose while preserving custom categories", () => {
    const custom: PluginView = {
      ...runbook,
      id: "custom",
      name: "团队插件",
      description: "Owned by its backend manifest.",
      frontend: { ...runbook.frontend, category: "CustomDomain" },
    }
    expect(pluginPresentation(custom, (key, values) => translate("zh", key, values), { locale: "zh" })).toMatchObject({
      name: "团队插件",
      description: "Owned by its backend manifest.",
      category: "CustomDomain",
    })
  })

  it("localizes canonical ops_runbooks fixture copy and standard categories for all plugins in zh", () => {
    const opsRunbooks: PluginView = {
      ...runbook,
      id: "ops_runbooks",
      name: "Python Runbooks",
      description: "Zero-frontend schema-driven Python runbooks rendered natively in the console.",
      dependencies: [{ id: "ops_audit", version: "^1.0.0", optional: true }],
      capabilities: ["runbooks.schema"],
      frontend: {
        ...runbook.frontend,
        category: "Operations",
        ui_mode: "schema",
      },
    }

    expect(
      pluginPresentation(opsRunbooks, (key, values) => translate("zh", key, values), { locale: "zh" }),
    ).toEqual({
      name: "Python 运维手册",
      description: "无需前端构建的声明式 Python 运维手册，由控制台原生渲染执行。",
      category: "运维",
    })

    const arbitraryOpsPlugin: PluginView = {
      ...opsRunbooks,
      id: "custom_ops",
      name: "Custom Ops",
      description: "Custom backend operations plugin.",
    }

    expect(
      pluginPresentation(arbitraryOpsPlugin, (key, values) => translate("zh", key, values), { locale: "zh" }),
    ).toEqual({
      name: "Custom Ops",
      description: "Custom backend operations plugin.",
      category: "运维",
    })
  })

  it("localizes all standard categories for arbitrary plugins and falls back cleanly on unknown or empty categories", () => {
    const expectedByCategory: Array<[string, string]> = [
      ["Infrastructure", "基础设施"],
      ["Observability", "可观测性"],
      ["Operations", "运维"],
      ["Delivery", "交付"],
      ["Governance", "治理"],
      ["Examples", "示例"],
      ["Platform", "平台"],
    ]

    for (const [rawCategory, zhCategory] of expectedByCategory) {
      const candidate: PluginView = {
        ...runbook,
        id: `plugin_${rawCategory.toLowerCase()}`,
        name: `Arbitrary ${rawCategory}`,
        description: "Backend owned description.",
        frontend: { ...runbook.frontend, category: rawCategory },
      }
      expect(
        pluginPresentation(candidate, (key, values) => translate("zh", key, values), { locale: "zh" }),
      ).toEqual({
        name: `Arbitrary ${rawCategory}`,
        description: "Backend owned description.",
        category: zhCategory,
      })
    }

    const customDomain: PluginView = {
      ...runbook,
      id: "custom_domain",
      name: "Custom Domain Plugin",
      description: "Custom description.",
      frontend: { ...runbook.frontend, category: "CustomDomain" },
    }
    expect(
      pluginPresentation(customDomain, (key, values) => translate("zh", key, values), { locale: "zh" }).category,
    ).toBe("CustomDomain")

    const uncategorized: PluginView = {
      ...runbook,
      id: "uncategorized",
      frontend: { ...runbook.frontend, category: null },
    }
    expect(
      pluginPresentation(uncategorized, (key, values) => translate("zh", key, values), { locale: "zh" }).category,
    ).toBe("扩展")
  })

  it("computes unconfigured status, effective attention metrics, and workspace routes", () => {
    const unconfigured: PluginView = {
      ...runbook,
      id: "optional_pve",
      health: { status: "degraded", details: { configured: false } },
    }
    const realDegraded: PluginView = {
      ...runbook,
      id: "real_degraded",
      health: { status: "degraded", details: { configured: true } },
    }
    expect(isUnconfigured(unconfigured)).toBe(true)
    expect(isAttentionPlugin(unconfigured)).toBe(false)
    expect(isAttentionPlugin(realDegraded)).toBe(true)
    expect(
      countEffectiveAttention(
        { total: 3, running: 3, degraded: 2, stopped: 0, error: 0 },
        [runbook, unconfigured, realDegraded],
      ),
    ).toBe(1)

    const schemaPlugin: PluginView = {
      ...runbook,
      id: "ops_runbooks",
      frontend: { ...runbook.frontend, ui_mode: "schema" },
    }
    const homePlugin: PluginView = {
      ...runbook,
      id: "infra_overview",
      frontend: {
        ...runbook.frontend,
        ui_mode: "esm",
        entry_url: "/api/v1/plugins/infra_overview/ui/entry.js?v=1",
        nav: [{ label: "Overview", label_zh: "总览", path: "", icon: "layers", order: 10, section: "workspace" }],
      },
    }
    expect(canOpenPluginWorkspace(schemaPlugin)).toBe(true)
    expect(canOpenPluginWorkspace({ ...schemaPlugin, state: "stopped" })).toBe(false)
    expect(canOpenPluginWorkspace(homePlugin)).toBe(true)
    expect(resolvePluginWorkspaceRoute(homePlugin, (p) => p)).toBe("/")
    expect(resolvePluginWorkspaceRoute(schemaPlugin, (p) => p)).toBe("/p/ops_runbooks")
  })
})
