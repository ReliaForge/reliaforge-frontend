import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ThemeProvider, useTheme } from "@/theme/ThemeProvider"
import {
  THEME_STORAGE_KEY,
  applyThemeToDocument,
  readThemePreference,
  resolveTheme,
  setThemePreference,
  subscribeTheme,
} from "@/theme/theme"

interface MockMediaQueryList {
  matches: boolean
  media: string
  addEventListener: (event: string, handler: () => void) => void
  removeEventListener: (event: string, handler: () => void) => void
  dispatchChange: (nextMatches: boolean) => void
}

function installMatchMediaMock(initialMatches: boolean): MockMediaQueryList {
  const listeners = new Set<() => void>()
  const mql: MockMediaQueryList = {
    matches: initialMatches,
    media: "(prefers-color-scheme: dark)",
    addEventListener: (_event, handler) => {
      listeners.add(handler)
    },
    removeEventListener: (_event, handler) => {
      listeners.delete(handler)
    },
    dispatchChange: (nextMatches) => {
      mql.matches = nextMatches
      for (const listener of Array.from(listeners)) {
        listener()
      }
    },
  }
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: vi.fn().mockImplementation(() => mql),
  })
  return mql
}

function ThemeProbe({ id }: { id: string }) {
  const { preference, resolved, setPreference, toggleTheme } = useTheme()
  return (
    <div data-testid={`probe-${id}`}>
      <span data-testid={`pref-${id}`}>{preference}</span>
      <span data-testid={`resolved-${id}`}>{resolved}</span>
      <button type="button" data-testid={`toggle-${id}`} onClick={toggleTheme}>
        Toggle
      </button>
      <button type="button" data-testid={`system-${id}`} onClick={() => setPreference("system")}>
        System
      </button>
      <button type="button" data-testid={`dark-${id}`} onClick={() => setPreference("dark")}>
        Dark
      </button>
      <button type="button" data-testid={`light-${id}`} onClick={() => setPreference("light")}>
        Light
      </button>
    </div>
  )
}

const originalMatchMedia = window.matchMedia

beforeEach(() => {
  installMatchMediaMock(false)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  window.localStorage.clear()
  document.documentElement.classList.remove("dark")
  document.documentElement.removeAttribute("data-theme")
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: originalMatchMedia,
  })
})

describe("theme utilities", () => {
  it("defaults to system preference and handles invalid or restricted storage", () => {
    expect(readThemePreference()).toBe("system")
    window.localStorage.setItem(THEME_STORAGE_KEY, "invalid-value")
    expect(readThemePreference()).toBe("system")

    const getItemSpy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("storage blocked")
    })
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("storage blocked")
    })
    expect(readThemePreference()).toBe("system")
    expect(setThemePreference("dark")).toBe("dark")
    expect(document.documentElement).toHaveClass("dark")
    expect(document.documentElement).toHaveAttribute("data-theme", "dark")
    getItemSpy.mockRestore()
    setItemSpy.mockRestore()
  })

  it("resolves and applies system light and dark modes without data-theme", () => {
    installMatchMediaMock(false)
    expect(resolveTheme("system")).toBe("light")
    expect(applyThemeToDocument("system")).toBe("light")
    expect(document.documentElement).not.toHaveClass("dark")
    expect(document.documentElement).not.toHaveAttribute("data-theme")

    installMatchMediaMock(true)
    expect(resolveTheme("system")).toBe("dark")
    expect(applyThemeToDocument("system")).toBe("dark")
    expect(document.documentElement).toHaveClass("dark")
    expect(document.documentElement).not.toHaveAttribute("data-theme")
  })

  it("applies explicit dark and light overrides regardless of system media", () => {
    installMatchMediaMock(false)
    expect(setThemePreference("dark")).toBe("dark")
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark")
    expect(document.documentElement).toHaveClass("dark")
    expect(document.documentElement).toHaveAttribute("data-theme", "dark")

    installMatchMediaMock(true)
    expect(setThemePreference("light")).toBe("light")
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("light")
    expect(document.documentElement).not.toHaveClass("dark")
    expect(document.documentElement).toHaveAttribute("data-theme", "light")
  })

  it("responds to system media changes only when preference is system", () => {
    const mql = installMatchMediaMock(false)
    const listener = vi.fn()
    const unsubscribe = subscribeTheme(listener)

    act(() => {
      mql.dispatchChange(true)
    })
    expect(listener).toHaveBeenCalledTimes(1)
    expect(document.documentElement).toHaveClass("dark")
    expect(document.documentElement).not.toHaveAttribute("data-theme")

    setThemePreference("light")
    listener.mockClear()
    act(() => {
      mql.dispatchChange(false)
      mql.dispatchChange(true)
    })
    expect(listener).not.toHaveBeenCalled()
    expect(document.documentElement).not.toHaveClass("dark")
    expect(document.documentElement).toHaveAttribute("data-theme", "light")

    unsubscribe()
  })

  it("syncs on cross-tab storage events for reliaforge.theme", () => {
    const listener = vi.fn()
    const unsubscribe = subscribeTheme(listener)

    window.localStorage.setItem(THEME_STORAGE_KEY, "dark")
    fireEvent(window, new StorageEvent("storage", { key: THEME_STORAGE_KEY, newValue: "dark" }))
    expect(listener).toHaveBeenCalledTimes(1)
    expect(document.documentElement).toHaveClass("dark")
    expect(document.documentElement).toHaveAttribute("data-theme", "dark")

    fireEvent(window, new StorageEvent("storage", { key: "other.key", newValue: "x" }))
    expect(listener).toHaveBeenCalledTimes(1)

    unsubscribe()
  })
})

describe("ThemeProvider and useTheme", () => {
  it("applies persisted preference on mount and toggles between dark and light", async () => {
    const user = userEvent.setup()
    window.localStorage.setItem(THEME_STORAGE_KEY, "dark")

    render(
      <ThemeProvider>
        <ThemeProbe id="main" />
      </ThemeProvider>,
    )

    expect(screen.getByTestId("pref-main")).toHaveTextContent("dark")
    expect(screen.getByTestId("resolved-main")).toHaveTextContent("dark")
    expect(document.documentElement).toHaveClass("dark")
    expect(document.documentElement).toHaveAttribute("data-theme", "dark")

    await user.click(screen.getByTestId("toggle-main"))
    expect(screen.getByTestId("pref-main")).toHaveTextContent("light")
    expect(screen.getByTestId("resolved-main")).toHaveTextContent("light")
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("light")
    expect(document.documentElement).not.toHaveClass("dark")
    expect(document.documentElement).toHaveAttribute("data-theme", "light")

    await user.click(screen.getByTestId("toggle-main"))
    expect(screen.getByTestId("pref-main")).toHaveTextContent("dark")
    expect(screen.getByTestId("resolved-main")).toHaveTextContent("dark")
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark")
    expect(document.documentElement).toHaveClass("dark")
    expect(document.documentElement).toHaveAttribute("data-theme", "dark")
  })

  it("updates ThemeProvider when OS color scheme changes in system mode", () => {
    const mql = installMatchMediaMock(true)

    render(
      <ThemeProvider>
        <ThemeProbe id="sys" />
      </ThemeProvider>,
    )

    expect(screen.getByTestId("pref-sys")).toHaveTextContent("system")
    expect(screen.getByTestId("resolved-sys")).toHaveTextContent("dark")
    expect(document.documentElement).toHaveClass("dark")
    expect(document.documentElement).not.toHaveAttribute("data-theme")

    act(() => {
      mql.dispatchChange(false)
    })

    expect(screen.getByTestId("resolved-sys")).toHaveTextContent("light")
    expect(document.documentElement).not.toHaveClass("dark")
    expect(document.documentElement).not.toHaveAttribute("data-theme")
  })

  it("synchronizes standalone useTheme consumers rendered without ThemeProvider", async () => {
    const user = userEvent.setup()
    installMatchMediaMock(true)

    render(
      <>
        <ThemeProbe id="shell" />
        <ThemeProbe id="palette" />
      </>,
    )

    expect(screen.getByTestId("resolved-shell")).toHaveTextContent("dark")
    expect(screen.getByTestId("resolved-palette")).toHaveTextContent("dark")

    await user.click(screen.getByTestId("toggle-shell"))
    expect(screen.getByTestId("pref-shell")).toHaveTextContent("light")
    expect(screen.getByTestId("pref-palette")).toHaveTextContent("light")
    expect(screen.getByTestId("resolved-palette")).toHaveTextContent("light")
    expect(document.documentElement).not.toHaveClass("dark")
    expect(document.documentElement).toHaveAttribute("data-theme", "light")

    await user.click(screen.getByTestId("dark-palette"))
    expect(screen.getByTestId("pref-shell")).toHaveTextContent("dark")
    expect(screen.getByTestId("resolved-shell")).toHaveTextContent("dark")
    expect(document.documentElement).toHaveClass("dark")

    await user.click(screen.getByTestId("system-shell"))
    expect(screen.getByTestId("pref-palette")).toHaveTextContent("system")
    expect(screen.getByTestId("resolved-palette")).toHaveTextContent("dark")
    expect(document.documentElement).not.toHaveAttribute("data-theme")
  })
})
