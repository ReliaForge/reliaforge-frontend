import { cleanup, render, screen } from "@testing-library/react"
import { MemoryRouter } from "react-router-dom"
import { afterEach, describe, expect, it } from "vitest"
import { RelativeTime } from "@/components/ops/RelativeTime"
import { formatRelativeTime } from "@/components/ops/relativeTimeFormat"
import { Sparkline } from "@/components/ops/Sparkline"
import { StatGrid, StatTile } from "@/components/ops/StatGrid"
import { Status, StatusBadge, StatusDot } from "@/components/ops/Status"
import { LocaleProvider } from "@/i18n/LocaleProvider"

afterEach(() => {
  cleanup()
  window.localStorage.clear()
})

describe("Status, RelativeTime, StatGrid, and Sparkline", () => {
  it("renders localized Status dot vs 4px badge semantics", () => {
    render(
      <MemoryRouter initialEntries={["/?lang=zh"]}>
        <LocaleProvider>
          <Status value="healthy" />
          <Status value="OutOfSync" />
          <Status value="firing" />
          <StatusDot value="degraded" />
          <StatusBadge value="Synced" />
        </LocaleProvider>
      </MemoryRouter>,
    )

    const healthyEl = screen.getByText("健康").parentElement!
    expect(healthyEl.tagName).toBe("SPAN")
    expect(healthyEl).not.toHaveClass("rounded")

    const outOfSyncEl = screen.getByText("未同步").parentElement!
    expect(outOfSyncEl).toHaveClass("rounded", "bg-warning-soft", "text-warning-ink")

    const firingEl = screen.getByText("告警中").parentElement!
    expect(firingEl).toHaveClass("rounded", "bg-danger-soft", "text-danger-ink")

    expect(screen.getByText("降级").parentElement).not.toHaveClass("bg-warning-soft")
    expect(screen.getByText("已同步").parentElement).toHaveClass("rounded", "bg-success-soft")
  })

  it("renders extended severity and availability Status mappings in en and zh", () => {
    render(
      <MemoryRouter initialEntries={["/?lang=en"]}>
        <LocaleProvider>
          <Status value="danger" data-testid="en-danger" />
          <Status value="critical" data-testid="en-critical" />
          <Status value="unavailable" data-testid="en-unavailable" />
          <Status value="unconfigured" data-testid="en-unconfigured" />
          <Status value="inhibited" data-testid="en-inhibited" />
          <Status value="suppressed" data-testid="en-suppressed" />
          <Status value="silenced" data-testid="en-silenced" />
        </LocaleProvider>
      </MemoryRouter>,
    )

    expect(screen.getByTestId("en-danger")).toHaveTextContent("Critical")
    expect(screen.getByTestId("en-danger")).toHaveClass("rounded", "bg-danger-soft", "text-danger-ink")
    expect(screen.getByTestId("en-critical")).toHaveTextContent("Critical")
    expect(screen.getByTestId("en-critical")).toHaveClass("rounded", "bg-danger-soft", "text-danger-ink")

    expect(screen.getByTestId("en-unavailable")).toHaveTextContent("Unavailable")
    expect(screen.getByTestId("en-unavailable")).not.toHaveClass("rounded")
    expect(screen.getByTestId("en-unconfigured")).toHaveTextContent("Not configured")
    expect(screen.getByTestId("en-inhibited")).toHaveTextContent("Inhibited")
    expect(screen.getByTestId("en-suppressed")).toHaveTextContent("Inhibited")
    expect(screen.getByTestId("en-silenced")).toHaveTextContent("Silenced")

    cleanup()

    render(
      <MemoryRouter initialEntries={["/?lang=zh"]}>
        <LocaleProvider>
          <Status value="danger" data-testid="zh-danger" />
          <Status value="critical" data-testid="zh-critical" />
          <Status value="unavailable" data-testid="zh-unavailable" />
          <Status value="unconfigured" data-testid="zh-unconfigured" />
          <Status value="inhibited" data-testid="zh-inhibited" />
          <Status value="suppressed" data-testid="zh-suppressed" />
          <Status value="silenced" data-testid="zh-silenced" />
          <StatusBadge value="silenced" data-testid="zh-silenced-badge" />
        </LocaleProvider>
      </MemoryRouter>,
    )

    expect(screen.getByTestId("zh-danger")).toHaveTextContent("严重")
    expect(screen.getByTestId("zh-danger")).toHaveClass("rounded", "bg-danger-soft", "text-danger-ink")
    expect(screen.getByTestId("zh-critical")).toHaveTextContent("严重")
    expect(screen.getByTestId("zh-critical")).toHaveClass("rounded", "bg-danger-soft", "text-danger-ink")

    expect(screen.getByTestId("zh-unavailable")).toHaveTextContent("不可用")
    expect(screen.getByTestId("zh-unavailable")).not.toHaveClass("rounded")
    expect(screen.getByTestId("zh-unconfigured")).toHaveTextContent("未配置")
    expect(screen.getByTestId("zh-inhibited")).toHaveTextContent("已抑制")
    expect(screen.getByTestId("zh-suppressed")).toHaveTextContent("已抑制")
    expect(screen.getByTestId("zh-silenced")).toHaveTextContent("已静默")
    expect(screen.getByTestId("zh-silenced-badge")).toHaveClass("rounded", "bg-neutral-soft")
  })

  it("formats relative timestamps in zh/en, clamps ±5000ms skew, formats future durations, and exposes absolute tooltip", () => {
    const base = new Date("2026-11-28T02:14:00Z").getTime()
    expect(formatRelativeTime(new Date(base + 5_000), base, "zh")).toBe("刚刚")
    expect(formatRelativeTime(new Date(base + 5_000), base, "en")).toBe("just now")
    expect(formatRelativeTime(new Date(base - 5_000), base, "zh")).toBe("刚刚")
    expect(formatRelativeTime(new Date(base - 5_000), base, "en")).toBe("just now")
    expect(formatRelativeTime(new Date(base), base, "zh")).toBe("刚刚")

    expect(formatRelativeTime(new Date(base + 5_001), base, "en")).toBe("in 5s")
    expect(formatRelativeTime(new Date(base + 5_001), base, "zh")).toBe("5 秒后")
    expect(formatRelativeTime(new Date(base + 42_000), base, "en")).toBe("in 42s")
    expect(formatRelativeTime(new Date(base + 42_000), base, "zh")).toBe("42 秒后")
    expect(formatRelativeTime(new Date(base + 15 * 60_000), base, "en")).toBe("in 15m")
    expect(formatRelativeTime(new Date(base + 15 * 60_000), base, "zh")).toBe("15 分钟后")
    expect(formatRelativeTime(new Date(base + 3 * 3_600_000), base, "en")).toBe("in 3h")
    expect(formatRelativeTime(new Date(base + 3 * 3_600_000), base, "zh")).toBe("3 小时后")
    expect(formatRelativeTime(new Date(base + 82 * 86_400_000), base, "en")).toBe("in 82d")
    expect(formatRelativeTime(new Date(base + 82 * 86_400_000), base, "zh")).toBe("82 天后")

    expect(formatRelativeTime(new Date(base - 5_001), base, "en")).toBe("5s ago")
    expect(formatRelativeTime(new Date(base - 12_000), base, "zh")).toBe("12 秒前")
    expect(formatRelativeTime(new Date(base - 180_000), base, "zh")).toBe("3 分钟前")
    expect(formatRelativeTime(new Date(base - 7_200_000), base, "zh")).toBe("2 小时前")
    expect(formatRelativeTime(new Date(base - 180_000), base, "en")).toBe("3m ago")

    const oldDate = new Date(base - 48 * 3600 * 1000)
    expect(formatRelativeTime(oldDate, base, "zh")).toMatch(/^\d{2}\/\d{2} \d{2}:\d{2}$/)

    render(
      <MemoryRouter initialEntries={["/?lang=en"]}>
        <LocaleProvider>
          <RelativeTime value={null} />
          <RelativeTime value={new Date(Date.now() - 5000).toISOString()} />
          <RelativeTime value={new Date(Date.now() + 82 * 86_400_000 + 60_000).toISOString()} />
        </LocaleProvider>
      </MemoryRouter>,
    )
    expect(screen.getByText("—")).toBeInTheDocument()
    const timeEls = document.querySelectorAll("time")
    expect(timeEls).toHaveLength(2)
    expect(timeEls[0]).toHaveAttribute("title")
    expect(timeEls[1]).toHaveTextContent("in 82d")
  })

  it("renders StatGrid/StatTile and Sparkline edge cases cleanly", () => {
    const { container } = render(
      <StatGrid>
        <StatTile label="CPU" value="24%" detail="4 cores" chart={<Sparkline values={[10, 20, 30]} color="accent" label="CPU trend" />} />
        <StatTile label="Empty" value="0" chart={<Sparkline values={[]} />} />
        <StatTile label="Single" value="1" chart={<Sparkline values={[5]} color="warning" fill={false} />} />
      </StatGrid>,
    )

    expect(screen.getByText("24%")).toBeInTheDocument()
    expect(screen.getByRole("img", { name: "CPU trend" })).toBeInTheDocument()
    expect(container.querySelectorAll("polyline")).toHaveLength(2)
    expect(container.querySelectorAll("line")).toHaveLength(1)
  })

  it("applies adaptive responsive CSS Grid columns and avoids unit truncation with charts", () => {
    const { rerender } = render(
      <StatGrid data-testid="grid">
        <StatTile label="A" value="4.00 GiB" chart={<Sparkline values={[1, 2, 3]} />} />
      </StatGrid>,
    )
    expect(screen.getByTestId("grid")).toHaveClass("grid", "gap-3", "grid-cols-1")

    rerender(
      <StatGrid data-testid="grid">
        <StatTile label="A" value="4.00 GiB" chart={<Sparkline values={[1, 2, 3]} />} />
        <StatTile label="B" value="2.78 MB/s" chart={<Sparkline values={[2, 3, 4]} />} />
      </StatGrid>,
    )
    expect(screen.getByTestId("grid")).toHaveClass("grid", "gap-3", "grid-cols-2")

    rerender(
      <StatGrid data-testid="grid">
        <StatTile label="A" value="4.00 GiB" chart={<Sparkline values={[1, 2, 3]} />} />
        <StatTile label="B" value="2.78 MB/s" chart={<Sparkline values={[2, 3, 4]} />} />
        <StatTile label="C" value="99.9%" />
        {false}
      </StatGrid>,
    )

    expect(screen.getByTestId("grid")).toHaveClass("grid", "gap-3", "grid-cols-1", "sm:grid-cols-3")
    expect(screen.getByText("4.00 GiB")).toHaveClass("min-w-0", "whitespace-nowrap")
    expect(screen.getByText("4.00 GiB")).not.toHaveClass("truncate")
    expect(screen.getByText("2.78 MB/s")).not.toHaveClass("truncate")
    expect(screen.getByText("99.9%")).toHaveClass("truncate")

    rerender(
      <StatGrid data-testid="grid">
        <StatTile data-testid="tile-1" label="1" value="1" />
        <StatTile label="2" value="2" />
        <StatTile label="3" value="3" />
        <StatTile label="4" value="4" />
      </StatGrid>,
    )
    expect(screen.getByTestId("grid")).toHaveClass("grid-cols-2", "xl:grid-cols-4")
    expect(screen.getByTestId("tile-1")).toHaveClass("min-w-0")
    expect(screen.getByTestId("tile-1")).not.toHaveClass("min-w-[13rem]", "basis-[13rem]")

    rerender(
      <StatGrid data-testid="grid">
        <StatTile label="1" value="1" />
        <StatTile label="2" value="2" />
        <StatTile label="3" value="3" />
        <StatTile label="4" value="4" />
        <StatTile label="5" value="5" />
      </StatGrid>,
    )
    expect(screen.getByTestId("grid")).toHaveClass("grid-cols-2", "sm:grid-cols-3", "xl:grid-cols-5")

    rerender(
      <StatGrid data-testid="grid">
        <StatTile label="1" value="1" />
        <StatTile label="2" value="2" />
        <StatTile label="3" value="3" />
        <StatTile label="4" value="4" />
        <StatTile label="5" value="5" />
        <StatTile label="6" value="6" />
      </StatGrid>,
    )
    expect(screen.getByTestId("grid")).toHaveClass("grid-cols-2", "md:grid-cols-3")

    rerender(
      <StatGrid data-testid="grid" className="grid-cols-3">
        <StatTile label="1" value="1" />
        <StatTile label="2" value="2" />
        <StatTile label="3" value="3" />
        <StatTile label="4" value="4" />
        <StatTile label="5" value="5" />
        <StatTile label="6" value="6" />
        <StatTile label="7" value="7" />
      </StatGrid>,
    )
    expect(screen.getByTestId("grid")).toHaveClass("grid-cols-3")

    rerender(
      <StatGrid data-testid="grid" columns={2}>
        <StatTile label="CPU" value="12%" />
        <StatTile label="Mem" value="4.00 GiB" />
        <StatTile label="Net In" value="2.00 MiB/s" />
        <StatTile label="Net Out" value="1.00 MiB/s" />
      </StatGrid>,
    )
    const twoColGrid = screen.getByTestId("grid")
    expect(twoColGrid).toHaveClass("grid", "gap-3", "grid-cols-1", "sm:grid-cols-2")
    expect(twoColGrid).not.toHaveClass("xl:grid-cols-4", "grid-cols-2")
    expect(twoColGrid).not.toHaveAttribute("columns")
  })
})
