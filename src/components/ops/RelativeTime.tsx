import { useEffect, useState } from "react"
import type { RelativeTimeProps } from "@reliaforge/plugin-sdk"
import { formatRelativeTime } from "@/components/ops/relativeTimeFormat"
import { useLocale } from "@/i18n/useLocale"
import { cn } from "@/lib/utils"

export type { RelativeTimeProps }

const REFRESH_INTERVAL_MS = 30_000

function parseDateValue(value: string | number | Date | null | undefined): Date | null {
  if (value === null || value === undefined || value === "") return null
  const parsed = value instanceof Date ? value : new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

function RelativeTimeDisplay({ date, className }: { date: Date; className?: string }) {
  const { locale } = useLocale()
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), REFRESH_INTERVAL_MS)
    return () => window.clearInterval(timer)
  }, [])

  const label = formatRelativeTime(date, nowMs, locale)
  const absolute = date.toLocaleString(locale === "zh" ? "zh-CN" : "en-US")

  return (
    <time
      dateTime={date.toISOString()}
      title={absolute}
      className={cn("whitespace-nowrap tabular-nums", className)}
    >
      {label}
    </time>
  )
}

export function RelativeTime({ value, className }: RelativeTimeProps) {
  const date = parseDateValue(value)

  if (!date) {
    return <span className={cn("text-muted", className)}>—</span>
  }

  return <RelativeTimeDisplay key={date.getTime()} date={date} className={className} />
}
