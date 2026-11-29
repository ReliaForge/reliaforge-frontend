import { cleanup, render } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { BrandMark } from "@/components/common/BrandMark"

afterEach(() => {
  cleanup()
})

describe("BrandMark", () => {
  it("renders the canonical Concept A1 Signal Anvil geometry", () => {
    const { container } = render(<BrandMark className="h-8 w-8" />)
    const svg = container.querySelector("svg")

    expect(svg).not.toBeNull()
    expect(svg).toHaveClass("brand-mark", "h-8", "w-8")
    expect(svg).toHaveAttribute("viewBox", "0 0 32 32")
    expect(svg).toHaveAttribute("fill", "none")
    expect(svg).toHaveAttribute("aria-hidden", "true")

    const paths = container.querySelectorAll("path")
    expect(paths).toHaveLength(2)
    expect(paths[0]).toHaveAttribute(
      "d",
      "M2.8 10.1 L10.4 7 H19.8 C20.46 7 21 7.54 21 8.2 V12.3 C21 12.96 20.46 13.5 19.8 13.5 H11.0 L2.8 10.9 C2.2 10.7 2.2 10.3 2.8 10.1 Z",
    )
    expect(paths[0]).toHaveAttribute("fill", "currentColor")
    expect(paths[1]).toHaveAttribute(
      "d",
      "M12.2 16 H22.8 L24.2 20.2 L27.2 23.4 C27.75 24 27.32 25 26.5 25 H8.5 C7.68 25 7.25 24 7.8 23.4 L10.8 20.2 L12.2 16 Z",
    )
    expect(paths[1]).toHaveAttribute("fill", "currentColor")

    const rect = container.querySelector("rect")
    expect(rect).not.toBeNull()
    expect(rect).toHaveAttribute("x", "23.2")
    expect(rect).toHaveAttribute("y", "7")
    expect(rect).toHaveAttribute("width", "6.2")
    expect(rect).toHaveAttribute("height", "6.5")
    expect(rect).toHaveAttribute("rx", "1.5")
    expect(rect).toHaveAttribute("fill", "#10b981")
  })
})
