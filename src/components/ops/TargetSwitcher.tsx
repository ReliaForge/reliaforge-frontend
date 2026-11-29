import { Check, ChevronDown } from "lucide-react"
import { useCallback, useEffect, useId, useRef, useState } from "react"
import type {
  TargetSwitcherItem,
  TargetSwitcherProps,
  TargetSwitcherStatus,
} from "@reliaforge/plugin-sdk"
import type { Locale } from "@/i18n/messages"
import { useLocale } from "@/i18n/useLocale"
import { cn } from "@/lib/utils"

export type { TargetSwitcherItem, TargetSwitcherProps, TargetSwitcherStatus }

const STATUS_META: Record<TargetSwitcherStatus, { dot: string; en: string; zh: string }> = {
  healthy: { dot: "bg-success", en: "Healthy", zh: "健康" },
  degraded: { dot: "bg-warning", en: "Degraded", zh: "降级" },
  offline: { dot: "bg-muted/60", en: "Offline", zh: "离线" },
}

const UI_COPY = {
  en: { empty: "No targets", selectPlaceholder: "Select target", listSuffix: "targets" },
  zh: { empty: "暂无目标", selectPlaceholder: "选择目标", listSuffix: "目标列表" },
} as const

function resolveStatusLabel(status: TargetSwitcherStatus, locale: Locale): string {
  const spec = STATUS_META[status]
  return locale === "zh" ? spec.zh : spec.en
}

function StatusIndicator({
  status,
  locale,
  withSrText = false,
}: {
  status?: TargetSwitcherStatus
  locale: Locale
  withSrText?: boolean
}) {
  if (!status) return null
  const label = resolveStatusLabel(status, locale)
  return (
    <>
      <span
        className={cn("h-1.5 w-1.5 shrink-0 rounded-full", STATUS_META[status].dot)}
        title={label}
        aria-hidden="true"
      />
      {withSrText ? <span className="sr-only">{label}</span> : null}
    </>
  )
}

function findSelectedIndex(targets: TargetSwitcherItem[], value: string): number {
  return targets.findIndex((item) => item.id === value)
}

function computeNextIndex(current: number, key: string, count: number): number | null {
  if (key === "ArrowDown") return (current + 1) % count
  if (key === "ArrowUp") return (current - 1 + count) % count
  if (key === "Home") return 0
  if (key === "End") return count - 1
  return null
}

function useOutsideDismiss(
  containerRef: React.RefObject<HTMLDivElement>,
  open: boolean,
  onDismiss: () => void,
) {
  useEffect(() => {
    if (!open) return
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null
      if (containerRef.current?.contains(target)) return
      onDismiss()
    }
    document.addEventListener("pointerdown", handlePointerDown)
    return () => document.removeEventListener("pointerdown", handlePointerDown)
  }, [containerRef, onDismiss, open])
}

function TargetOption({
  item,
  selected,
  active,
  locale,
  optionRef,
  onSelect,
}: {
  item: TargetSwitcherItem
  selected: boolean
  active: boolean
  locale: Locale
  optionRef: (el: HTMLButtonElement | null) => void
  onSelect: (id: string) => void
}) {
  return (
    <button
      ref={optionRef}
      type="button"
      role="option"
      aria-selected={selected}
      tabIndex={active ? 0 : -1}
      onClick={() => onSelect(item.id)}
      className={cn(
        "flex w-full items-center justify-between gap-2 rounded px-2.5 py-1.5 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
        selected ? "bg-neutral-soft font-medium text-ink" : "text-ink hover:bg-neutral-soft",
      )}
    >
      <span className="flex min-w-0 items-center gap-2">
        <StatusIndicator status={item.status} locale={locale} withSrText />
        <span className="truncate">{item.label}</span>
        {item.meta ? <span className="truncate text-[11px] font-normal text-muted">{item.meta}</span> : null}
      </span>
      {selected ? <Check className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" /> : null}
    </button>
  )
}

function TriggerLabel({
  activeTarget,
  empty,
  value,
  locale,
  valueId,
}: {
  activeTarget: TargetSwitcherItem | null
  empty: boolean
  value: string
  locale: Locale
  valueId: string
}) {
  if (empty) {
    return (
      <span id={valueId} className="truncate text-muted">
        {UI_COPY[locale].empty}
      </span>
    )
  }
  if (!activeTarget) {
    return (
      <span id={valueId} className="truncate text-muted">
        {value || UI_COPY[locale].selectPlaceholder}
      </span>
    )
  }
  return (
    <>
      <StatusIndicator status={activeTarget.status} locale={locale} />
      <span id={valueId} className="truncate">
        {activeTarget.label}
      </span>
      {activeTarget.meta ? (
        <span className="hidden max-w-[10rem] truncate text-[11px] font-normal text-muted min-[400px]:inline">
          {activeTarget.meta}
        </span>
      ) : null}
    </>
  )
}

export function TargetSwitcher({ targets, value, onChange, label, className }: TargetSwitcherProps) {
  const { locale } = useLocale()
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const containerRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([])
  const labelId = useId()
  const valueId = useId()

  const empty = targets.length === 0
  const selectedIndex = findSelectedIndex(targets, value)
  const activeTarget = selectedIndex >= 0 ? targets[selectedIndex] : null

  const closeList = useCallback((restoreFocus: boolean) => {
    setOpen(false)
    if (restoreFocus) triggerRef.current?.focus()
  }, [])

  const openAt = useCallback((index: number) => {
    const clamped = Math.max(0, Math.min(index, targets.length - 1))
    setActiveIndex(clamped)
    setOpen(true)
  }, [targets.length])

  const selectTarget = useCallback((id: string) => {
    onChange(id)
    closeList(true)
  }, [closeList, onChange])

  useOutsideDismiss(containerRef, open, useCallback(() => closeList(false), [closeList]))

  useEffect(() => {
    if (open) {
      optionRefs.current[activeIndex]?.focus()
    }
  }, [activeIndex, open])

  const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    const defaultStart = selectedIndex >= 0 ? selectedIndex : 0
    if (event.key === "ArrowDown") {
      event.preventDefault()
      openAt(defaultStart)
    } else if (event.key === "ArrowUp") {
      event.preventDefault()
      openAt(selectedIndex >= 0 ? selectedIndex : targets.length - 1)
    } else if (event.key === "Home") {
      event.preventDefault()
      openAt(0)
    } else if (event.key === "End") {
      event.preventDefault()
      openAt(targets.length - 1)
    }
  }

  const handleListboxKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const next = computeNextIndex(activeIndex, event.key, targets.length)
    if (next !== null) {
      event.preventDefault()
      setActiveIndex(next)
      return
    }
    if (event.key === "Escape") {
      event.preventDefault()
      event.stopPropagation()
      closeList(true)
      return
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault()
      const item = targets[activeIndex]
      if (item) selectTarget(item.id)
      return
    }
    if (event.key === "Tab") {
      closeList(false)
    }
  }

  const defaultOpenIndex = selectedIndex >= 0 ? selectedIndex : 0

  return (
    <div
      ref={containerRef}
      data-testid="target-switcher"
      className={cn("inline-flex max-w-full items-center gap-2", className)}
    >
      {label ? (
        <span id={labelId} className="shrink-0 text-xs font-medium text-muted">
          {label}
        </span>
      ) : null}

      <div className="relative min-w-0">
        <button
          ref={triggerRef}
          type="button"
          disabled={empty}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-labelledby={label ? `${labelId} ${valueId}` : undefined}
          onClick={() => (open ? closeList(true) : openAt(defaultOpenIndex))}
          onKeyDown={handleTriggerKeyDown}
          className="inline-flex h-8 max-w-full items-center gap-2 rounded-md border border-line bg-panel px-2.5 text-xs font-medium text-ink shadow-panel transition-colors hover:bg-neutral-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <TriggerLabel activeTarget={activeTarget} empty={empty} value={value} locale={locale} valueId={valueId} />
          <ChevronDown
            className={cn("h-3.5 w-3.5 shrink-0 text-muted transition-transform", open && "rotate-180")}
            aria-hidden="true"
          />
        </button>

        {open && !empty ? (
          <div
            role="listbox"
            aria-label={label ?? UI_COPY[locale].listSuffix}
            onKeyDown={handleListboxKeyDown}
            className="absolute left-0 top-full z-50 mt-1 max-h-64 min-w-full max-w-[min(22rem,calc(100vw-2rem))] overflow-y-auto rounded-md border border-line bg-panel p-1 shadow-lift"
          >
            {targets.map((item, index) => (
              <TargetOption
                key={item.id}
                item={item}
                selected={item.id === value}
                active={index === activeIndex}
                locale={locale}
                optionRef={(el) => {
                  optionRefs.current[index] = el
                }}
                onSelect={selectTarget}
              />
            ))}
          </div>
        ) : null}
      </div>
    </div>
  )
}
