import { Children } from "react"
import type { StatGridProps, StatTileProps } from "@reliaforge/plugin-sdk"
import { cn } from "@/lib/utils"

export type { StatGridProps, StatTileProps }

const TILE_TONE_ACCENTS: Record<NonNullable<StatTileProps["tone"]>, string> = {
  default: "text-ink",
  success: "text-success-ink",
  warning: "text-warning-ink",
  danger: "text-danger-ink",
  info: "text-info-ink",
}

const GRID_COLUMNS_BY_COUNT: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-3",
  4: "grid-cols-2 xl:grid-cols-4",
  5: "grid-cols-2 sm:grid-cols-3 xl:grid-cols-5",
  6: "grid-cols-2 md:grid-cols-3",
}

const EXPLICIT_GRID_COLUMNS: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-3",
  4: "grid-cols-2 xl:grid-cols-4",
  5: "grid-cols-2 sm:grid-cols-3 xl:grid-cols-5",
  6: "grid-cols-2 md:grid-cols-3",
}

function gridColumnsClass(count: number, columns?: StatGridProps["columns"]): string {
  if (columns !== undefined) {
    return EXPLICIT_GRID_COLUMNS[columns] ?? "grid-cols-1 sm:grid-cols-2"
  }
  return GRID_COLUMNS_BY_COUNT[count] ?? "grid-cols-2 md:grid-cols-3 xl:grid-cols-4"
}

export function StatGrid({ children, columns, className, ...props }: StatGridProps) {
  const count = Children.toArray(children).filter(Boolean).length
  return (
    <div className={cn("grid gap-3", gridColumnsClass(count, columns), className)} {...props}>
      {children}
    </div>
  )
}

export function StatTile({
  label,
  value,
  meta,
  detail,
  chart,
  icon,
  tone = "default",
  className,
  ...props
}: StatTileProps) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-1.5 rounded-lg border border-line bg-panel px-4 py-3 shadow-panel",
        className,
      )}
      {...props}
    >
      <div className="flex items-center justify-between gap-2 text-xs text-muted">
        <span className="flex min-w-0 items-center gap-1.5 truncate">
          {icon ? <span className="shrink-0">{icon}</span> : null}
          <span className="truncate">{label}</span>
        </span>
        {meta ? <span className="shrink-0 tabular-nums">{meta}</span> : null}
      </div>
      <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
        <div
          className={cn(
            chart
              ? "min-w-0 whitespace-nowrap text-lg font-semibold tracking-tight tabular-nums sm:text-xl"
              : "min-w-0 truncate text-xl font-semibold tracking-tight tabular-nums",
            TILE_TONE_ACCENTS[tone],
          )}
        >
          {value}
        </div>
        {chart ? <div className="shrink-0">{chart}</div> : null}
      </div>
      {detail ? <div className="truncate text-xs text-muted">{detail}</div> : null}
    </div>
  )
}
