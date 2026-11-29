export type ThemePreference = "light" | "dark" | "system"
export type ResolvedTheme = "light" | "dark"

export const THEME_STORAGE_KEY = "reliaforge.theme"

const DARK_MEDIA_QUERY = "(prefers-color-scheme: dark)"
const themeListeners = new Set<() => void>()

function normalizeThemePreference(raw: string | null | undefined): ThemePreference {
  if (raw === "light" || raw === "dark" || raw === "system") return raw
  return "system"
}

function isSystemDark(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false
  }
  return Boolean(window.matchMedia(DARK_MEDIA_QUERY)?.matches)
}

function writeStoredThemePreference(next: ThemePreference): void {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, next)
  } catch {
    // Ignore restricted storage environments.
  }
}

function attachStorageListener(onThemeChange: () => void): () => void {
  if (typeof window === "undefined") return () => {}
  const handleStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== THEME_STORAGE_KEY) return
    applyThemeToDocument(readThemePreference())
    onThemeChange()
  }
  window.addEventListener("storage", handleStorage)
  return () => window.removeEventListener("storage", handleStorage)
}

function attachMediaListener(onSystemChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {}
  }
  const mediaQuery = window.matchMedia(DARK_MEDIA_QUERY)
  if (!mediaQuery || typeof mediaQuery.addEventListener !== "function") {
    return () => {}
  }
  const handleChange = () => {
    if (readThemePreference() !== "system") return
    applyThemeToDocument("system")
    onSystemChange()
  }
  mediaQuery.addEventListener("change", handleChange)
  return () => mediaQuery.removeEventListener?.("change", handleChange)
}

export function readThemePreference(): ThemePreference {
  if (typeof window === "undefined") return "system"
  try {
    return normalizeThemePreference(window.localStorage.getItem(THEME_STORAGE_KEY))
  } catch {
    return "system"
  }
}

export function resolveTheme(preference: ThemePreference): ResolvedTheme {
  if (preference === "light" || preference === "dark") return preference
  return isSystemDark() ? "dark" : "light"
}

export function applyThemeToDocument(preference: ThemePreference): ResolvedTheme {
  const resolved = resolveTheme(preference)
  if (typeof document === "undefined") return resolved
  const root = document.documentElement
  if (preference === "system") {
    root.removeAttribute("data-theme")
  } else {
    root.setAttribute("data-theme", preference)
  }
  root.classList.toggle("dark", resolved === "dark")
  return resolved
}

export function setThemePreference(next: ThemePreference): ResolvedTheme {
  writeStoredThemePreference(next)
  const resolved = applyThemeToDocument(next)
  for (const listener of Array.from(themeListeners)) {
    listener()
  }
  return resolved
}

export function subscribeTheme(listener: () => void): () => void {
  themeListeners.add(listener)
  const detachStorage = attachStorageListener(listener)
  const detachMedia = attachMediaListener(listener)
  return () => {
    themeListeners.delete(listener)
    detachStorage()
    detachMedia()
  }
}
