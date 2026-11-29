import type { Locale } from "@/i18n/messages"

function pad2(value: number): string {
  return String(value).padStart(2, "0")
}

function formatCalendarTime(date: Date): string {
  return `${pad2(date.getMonth() + 1)}/${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`
}

const CLOCK_SKEW_TOLERANCE_MS = 5000

function formatFutureDuration(futureSec: number, locale: Locale): string {
  const minutes = Math.floor(futureSec / 60)
  const hours = Math.floor(minutes / 60)
  const days = Math.floor(hours / 24)
  const [value, enUnit, zhUnit] =
    futureSec < 60
      ? [futureSec, "s", "秒"]
      : minutes < 60
        ? [minutes, "m", "分钟"]
        : hours < 24
          ? [hours, "h", "小时"]
          : [days, "d", "天"]
  return locale === "zh" ? `${value} ${zhUnit}后` : `in ${value}${enUnit}`
}

function formatPastDuration(diffSec: number, locale: Locale): string {
  if (diffSec < 60) {
    return locale === "zh" ? `${diffSec} 秒前` : `${diffSec}s ago`
  }
  const minutes = Math.floor(diffSec / 60)
  if (minutes < 60) {
    return locale === "zh" ? `${minutes} 分钟前` : `${minutes}m ago`
  }
  const hours = Math.floor(minutes / 60)
  if (hours < 24) {
    return locale === "zh" ? `${hours} 小时前` : `${hours}h ago`
  }
  return ""
}

export function formatRelativeTime(date: Date, nowMs: number, locale: Locale): string {
  const diffMs = nowMs - date.getTime()
  if (Math.abs(diffMs) <= CLOCK_SKEW_TOLERANCE_MS) {
    return locale === "zh" ? "刚刚" : "just now"
  }
  if (diffMs < 0) {
    return formatFutureDuration(Math.floor(Math.abs(diffMs) / 1000), locale)
  }
  return formatPastDuration(Math.floor(diffMs / 1000), locale) || formatCalendarTime(date)
}
