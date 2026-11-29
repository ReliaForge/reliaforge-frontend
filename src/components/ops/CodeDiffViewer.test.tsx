import { cleanup, render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router-dom"
import { afterEach, describe, expect, it, vi } from "vitest"
import { CodeDiffViewer } from "@/components/ops/CodeDiffViewer"
import { LocaleProvider } from "@/i18n/LocaleProvider"

afterEach(() => {
  cleanup()
  window.localStorage.clear()
  vi.restoreAllMocks()
})

const SAMPLE_UNIFIED_DIFF = [
  "--- a/deploy.yaml",
  "+++ b/deploy.yaml",
  "@@ -10,4 +10,5 @@ spec:",
  "   replicas: 2",
  "-  image: app:v1",
  "+  image: app:v2",
  "+  env: prod",
  "   port: 8080",
].join("\n")

describe("CodeDiffViewer", () => {
  it("parses unified diff hunks, tracks old/new line numbers, counts stats, and toggles unified/split views", async () => {
    const user = userEvent.setup()
    render(
      <CodeDiffViewer
        title="deploy.yaml"
        unifiedDiff={SAMPLE_UNIFIED_DIFF}
      />,
    )

    const viewer = screen.getByTestId("code-diff-viewer")
    expect(within(viewer).getByText("deploy.yaml")).toBeInTheDocument()
    expect(within(viewer).getByText("+2")).toHaveClass("text-success-ink", "tabular-nums")
    expect(within(viewer).getByText("-1")).toHaveClass("text-danger-ink", "tabular-nums")

    const hunkCell = within(viewer).getByText("@@ -10,4 +10,5 @@ spec:")
    expect(hunkCell.closest("tr")).toHaveClass("bg-info-soft/45", "text-info-ink")

    const removedCell = within(viewer).getByText(/image: app:v1/)
    const removedRow = removedCell.closest("tr")!
    expect(removedRow).toHaveClass("bg-danger-soft/55", "text-ink")
    expect(within(removedRow).getByText("11")).toBeInTheDocument()

    const addedCell = within(viewer).getByText(/image: app:v2/)
    const addedRow = addedCell.closest("tr")!
    expect(addedRow).toHaveClass("bg-success-soft/55", "text-ink")
    expect(within(addedRow).getByText("11")).toBeInTheDocument()

    const unifiedBtn = screen.getByRole("button", { name: "Unified" })
    const splitBtn = screen.getByRole("button", { name: "Split" })
    expect(unifiedBtn).toHaveAttribute("aria-pressed", "true")
    expect(splitBtn).toHaveAttribute("aria-pressed", "false")

    await user.click(splitBtn)
    expect(unifiedBtn).toHaveAttribute("aria-pressed", "false")
    expect(splitBtn).toHaveAttribute("aria-pressed", "true")
    expect(screen.getByTestId("code-diff-split")).toBeInTheDocument()
    expect(within(screen.getByTestId("code-diff-split")).getByText(/env: prod/)).toBeInTheDocument()

    await user.click(unifiedBtn)
    expect(screen.queryByTestId("code-diff-split")).not.toBeInTheDocument()
  })

  it("computes LCS diff from oldValue and newValue and supports copy to clipboard", async () => {
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    })

    render(
      <CodeDiffViewer
        title="config.json"
        oldValue={"line1\noldLine\nline3"}
        newValue={"line1\nnewLine\nextraLine\nline3"}
        viewMode="split"
      />,
    )

    expect(screen.getByText("+2")).toBeInTheDocument()
    expect(screen.getByText("-1")).toBeInTheDocument()
    expect(screen.getByTestId("code-diff-split")).toBeInTheDocument()
    expect(screen.getByText("oldLine")).toBeInTheDocument()
    expect(screen.getByText("newLine")).toBeInTheDocument()
    expect(screen.getByText("extraLine")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Copy" }))
    expect(writeText).toHaveBeenCalledWith(" line1\n-oldLine\n+newLine\n+extraLine\n line3")
    expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument()
  })

  it("renders empty states for identical inputs, empty unifiedDiff, and custom emptyText", () => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined })

    const { rerender } = render(
      <CodeDiffViewer oldValue={"same\nlines"} newValue={"same\nlines"} />,
    )

    expect(screen.getByText("No changes")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Copy" })).toBeDisabled()

    rerender(<CodeDiffViewer unifiedDiff="   " emptyText="Nothing modified" />)
    expect(screen.getByText("Nothing modified")).toBeInTheDocument()

    rerender(<CodeDiffViewer unifiedDiff={"--- a/file\n+++ b/file\n"} />)
    expect(screen.getByText("No changes")).toBeInTheDocument()
  })

  it("renders localized ZH labels and handles large-input fallback without stalling", async () => {
    const user = userEvent.setup()
    const oldLarge = Array.from({ length: 520 }, (_, i) => `old-line-${i}`).join("\n")
    const newLarge = Array.from({ length: 520 }, (_, i) => (i === 260 ? "changed-line-260" : `old-line-${i}`)).join("\n")

    const { rerender } = render(
      <MemoryRouter initialEntries={["/?lang=zh"]}>
        <LocaleProvider>
          <CodeDiffViewer oldValue={oldLarge} newValue={newLarge} />
        </LocaleProvider>
      </MemoryRouter>,
    )

    expect(screen.getByRole("button", { name: "单栏" })).toHaveAttribute("aria-pressed", "true")
    expect(screen.getByRole("button", { name: "双栏" })).toBeInTheDocument()
    expect(screen.getByText("+1")).toBeInTheDocument()
    expect(screen.getByText("-1")).toBeInTheDocument()
    expect(screen.getByText("changed-line-260")).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "双栏" }))
    expect(screen.getByTestId("code-diff-split")).toBeInTheDocument()

    rerender(
      <MemoryRouter initialEntries={["/?lang=zh"]}>
        <LocaleProvider>
          <CodeDiffViewer oldValue="abc" newValue="abc" />
        </LocaleProvider>
      </MemoryRouter>,
    )
    expect(screen.getByText("无变更")).toBeInTheDocument()
  })

  it("handles unified diffs with no-newline markers, omitted counts, blank context, and added-only hunks", async () => {
    const user = userEvent.setup()
    const writeText = vi.fn().mockRejectedValueOnce(new Error("denied")).mockResolvedValue(undefined)
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    })

    const diff = [
      "diff --git a/a.txt b/a.txt",
      "--- a/a.txt",
      "+++ b/a.txt",
      "@@ -0,0 +1,2 @@",
      "+alpha",
      "+beta",
      "@@ -5 +7 @@",
      "-gamma",
      "",
      "+delta",
      "\\ No newline at end of file",
    ].join("\n")

    render(<CodeDiffViewer unifiedDiff={diff} viewMode="split" />)
    expect(screen.getByText("+3")).toBeInTheDocument()
    expect(screen.getByText("-1")).toBeInTheDocument()
    expect(screen.getByText("alpha")).toBeInTheDocument()
    expect(screen.getByText("beta")).toBeInTheDocument()
    expect(screen.getByText("gamma")).toBeInTheDocument()
    expect(screen.getByText("delta")).toBeInTheDocument()

    // Rejected clipboard keeps Copy label; second click succeeds and copies raw unifiedDiff
    await user.click(screen.getByRole("button", { name: "Copy" }))
    expect(screen.getByRole("button", { name: "Copy" })).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Copy" }))
    expect(writeText).toHaveBeenCalledWith(diff)
    expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument()
  })

  it("handles LCS diffs with insertions, deletions, and omitted oldValue/newValue", () => {
    const { rerender } = render(
      <CodeDiffViewer
        oldValue={"head\nrm1\nrm2\nmid\ntail"}
        newValue={"head\nmid\nadd1\ntail"}
        viewMode="split"
      />,
    )
    expect(screen.getByText("+1")).toBeInTheDocument()
    expect(screen.getByText("-2")).toBeInTheDocument()
    expect(screen.getByText("rm1")).toBeInTheDocument()
    expect(screen.getByText("rm2")).toBeInTheDocument()
    expect(screen.getByText("add1")).toBeInTheDocument()

    rerender(<CodeDiffViewer newValue={"only-new"} />)
    expect(screen.getByText("only-new")).toBeInTheDocument()

    rerender(<CodeDiffViewer />)
    expect(screen.getByText("No changes")).toBeInTheDocument()
  })
})
