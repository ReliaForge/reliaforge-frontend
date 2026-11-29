import React from "react"
import ReactDOM from "react-dom/client"
import { App } from "@/App"
import { AppErrorBoundary } from "@/components/common/AppErrorBoundary"
import { LocaleProvider } from "@/i18n/LocaleProvider"
import { AppRouter } from "@/routing/AppRouter"
import { installHostBridge } from "@/runtime/hostBridge"
import { ThemeProvider } from "@/theme/ThemeProvider"
import { applyThemeToDocument, readThemePreference } from "@/theme/theme"
import "@/styles.css"

applyThemeToDocument(readThemePreference())
installHostBridge()

const rootElement = document.getElementById("root")
if (rootElement === null) throw new Error("ReliaForge root element is missing")

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <AppRouter>
      <LocaleProvider>
        <ThemeProvider>
          <AppErrorBoundary>
            <App />
          </AppErrorBoundary>
        </ThemeProvider>
      </LocaleProvider>
    </AppRouter>
  </React.StrictMode>,
)
