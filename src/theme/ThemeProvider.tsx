/* eslint-disable react-refresh/only-export-components */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react"
import {
  applyThemeToDocument,
  readThemePreference,
  resolveTheme,
  setThemePreference,
  subscribeTheme,
  type ResolvedTheme,
  type ThemePreference,
} from "@/theme/theme"

export interface ThemeContextValue {
  preference: ThemePreference
  resolved: ResolvedTheme
  setPreference: (next: ThemePreference) => void
  toggleTheme: () => void
}

type ThemeSnapshot = `${ThemePreference}:${ResolvedTheme}`

const ThemeContext = createContext<ThemeContextValue | null>(null)

function readThemeSnapshot(): ThemeSnapshot {
  const preference = readThemePreference()
  const resolved = resolveTheme(preference)
  return `${preference}:${resolved}`
}

function readServerThemeSnapshot(): ThemeSnapshot {
  return "system:light"
}

function parseThemeSnapshot(snapshot: ThemeSnapshot): {
  preference: ThemePreference
  resolved: ResolvedTheme
} {
  const [preference, resolved] = snapshot.split(":") as [ThemePreference, ResolvedTheme]
  return { preference, resolved }
}

function useThemeStore(): ThemeContextValue {
  const snapshot = useSyncExternalStore(subscribeTheme, readThemeSnapshot, readServerThemeSnapshot)
  const { preference, resolved } = parseThemeSnapshot(snapshot)

  const setPreference = useCallback((next: ThemePreference) => {
    setThemePreference(next)
  }, [])

  const toggleTheme = useCallback(() => {
    const current = resolveTheme(readThemePreference())
    setThemePreference(current === "dark" ? "light" : "dark")
  }, [])

  return useMemo(
    () => ({ preference, resolved, setPreference, toggleTheme }),
    [preference, resolved, setPreference, toggleTheme],
  )
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const value = useThemeStore()

  useEffect(() => {
    applyThemeToDocument(value.preference)
  }, [value.preference, value.resolved])

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext)
  const fallback = useThemeStore()
  return context ?? fallback
}
