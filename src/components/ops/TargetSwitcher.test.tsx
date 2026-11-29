import { cleanup, render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router-dom"
import { afterEach, describe, expect, it, vi } from "vitest"
import { TargetSwitcher, type TargetSwitcherItem } from "@/components/ops/TargetSwitcher"
import { LocaleProvider } from "@/i18n/LocaleProvider"

afterEach(() => {
  cleanup()
  window.localStorage.clear()
})

const TARGETS: TargetSwitcherItem[] = [
  { id: "prod", label: "prod-us-east", status: "healthy", meta: "k8s 1.30" },
  { id: "staging", label: "staging-eu", status: "degraded", meta: "k8s 1.29" },
  { id: "dev", label: "dev-local", status: "offline" },
]

describe("TargetSwitcher", () => {
  it("renders selected target with status dot and meta, opens listbox, and selects another target", async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()

    render(
      <TargetSwitcher
        label="Cluster"
        targets={TARGETS}
        value="prod"
        onChange={onChange}
      />,
    )

    const root = screen.getByTestId("target-switcher")
    expect(within(root).getByText("Cluster")).toBeInTheDocument()

    const trigger = screen.getByRole("button", { name: /prod-us-east/i })
    expect(trigger).toHaveAttribute("aria-haspopup", "listbox")
    expect(trigger).toHaveAttribute("aria-expanded", "false")
    expect(within(trigger).getByTitle("Healthy")).toHaveClass("bg-success")
    expect(within(trigger).getByText("k8s 1.30")).toBeInTheDocument()

    await user.click(trigger)
    expect(trigger).toHaveAttribute("aria-expanded", "true")

    const listbox = screen.getByRole("listbox")
    const options = within(listbox).getAllByRole("option")
    expect(options).toHaveLength(3)
    expect(options[0]).toHaveAttribute("aria-selected", "true")
    expect(options[1]).toHaveAttribute("aria-selected", "false")
    expect(within(options[1]).getByTitle("Degraded")).toHaveClass("bg-warning")
    expect(within(options[2]).getByTitle("Offline")).toHaveClass("bg-muted/60")

    await user.click(options[1])
    expect(onChange).toHaveBeenCalledWith("staging")
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  it("supports keyboard navigation (ArrowDown, ArrowUp, Home, End, Enter, Escape) and outside click close", async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()

    render(
      <div>
        <button type="button">Outside</button>
        <TargetSwitcher targets={TARGETS} value="prod" onChange={onChange} />
      </div>,
    )

    const trigger = screen.getByRole("button", { name: /prod-us-east/i })
    trigger.focus()
    expect(trigger).toHaveFocus()

    await user.keyboard("{ArrowDown}")
    const listbox = screen.getByRole("listbox")
    const options = within(listbox).getAllByRole("option")
    expect(options[0]).toHaveFocus()

    await user.keyboard("{ArrowDown}")
    expect(options[1]).toHaveFocus()

    await user.keyboard("{End}")
    expect(options[2]).toHaveFocus()

    await user.keyboard("{ArrowUp}")
    expect(options[1]).toHaveFocus()

    await user.keyboard("{Home}")
    expect(options[0]).toHaveFocus()

    await user.keyboard("{ArrowDown}")
    await user.keyboard("{Enter}")
    expect(onChange).toHaveBeenCalledWith("staging")
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()

    await user.keyboard("{ArrowUp}")
    expect(screen.getByRole("listbox")).toBeInTheDocument()
    await user.keyboard("{Escape}")
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()

    await user.click(trigger)
    expect(screen.getByRole("listbox")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Outside" }))
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument()
  })

  it("renders disabled empty state and localized ZH status labels cleanly", async () => {
    const user = userEvent.setup()
    const { rerender } = render(
      <MemoryRouter initialEntries={["/?lang=zh"]}>
        <LocaleProvider>
          <TargetSwitcher label="集群" targets={[]} value="" onChange={() => undefined} />
        </LocaleProvider>
      </MemoryRouter>,
    )

    const emptyTrigger = screen.getByRole("button", { name: /暂无目标/i })
    expect(emptyTrigger).toBeDisabled()
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument()

    rerender(
      <MemoryRouter initialEntries={["/?lang=zh"]}>
        <LocaleProvider>
          <TargetSwitcher label="集群" targets={TARGETS} value="staging" onChange={() => undefined} />
        </LocaleProvider>
      </MemoryRouter>,
    )

    const zhTrigger = screen.getByRole("button", { name: /staging-eu/i })
    expect(within(zhTrigger).getByTitle("降级")).toBeInTheDocument()
    await user.click(zhTrigger)
    const listbox = screen.getByRole("listbox")
    expect(within(listbox).getByTitle("健康")).toBeInTheDocument()
    expect(within(listbox).getByTitle("离线")).toBeInTheDocument()
  })

  it("handles unmatched value, targets without status, Space selection, Home/End on trigger, and Tab dismissal", async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const plainTargets: TargetSwitcherItem[] = [
      { id: "a", label: "alpha" },
      { id: "b", label: "beta" },
    ]

    const { rerender } = render(<TargetSwitcher targets={plainTargets} value="" onChange={onChange} />)
    const placeholderTrigger = screen.getByRole("button", { name: "Select target" })
    placeholderTrigger.focus()

    await user.keyboard("{ArrowDown}")
    expect(screen.getByRole("option", { name: "alpha" })).toHaveFocus()
    await user.keyboard("{Tab}")
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument()

    placeholderTrigger.focus()
    await user.keyboard("{ArrowUp}")
    expect(screen.getByRole("option", { name: "beta" })).toHaveFocus()
    await user.keyboard("{Escape}")

    rerender(<TargetSwitcher targets={plainTargets} value="missing" onChange={onChange} />)
    const trigger = screen.getByRole("button", { name: "missing" })
    await user.click(trigger)
    expect(screen.getByRole("listbox")).toBeInTheDocument()
    await user.click(trigger)
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument()

    trigger.focus()
    await user.keyboard("{End}")
    expect(screen.getByRole("option", { name: "beta" })).toHaveFocus()
    await user.keyboard(" ")
    expect(onChange).toHaveBeenCalledWith("b")
    expect(trigger).toHaveFocus()

    await user.keyboard("{Home}")
    expect(screen.getByRole("option", { name: "alpha" })).toHaveFocus()
    await user.keyboard("{Tab}")
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument()
  })
})
