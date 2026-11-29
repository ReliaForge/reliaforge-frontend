import { Check, Columns2, Copy, Rows2 } from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"
import type { CodeDiffViewerProps } from "@reliaforge/plugin-sdk"
import { Button } from "@/components/ui/button"
import { useLocale } from "@/i18n/useLocale"
import { cn } from "@/lib/utils"

export type { CodeDiffViewerProps }

type DiffViewMode = "unified" | "split"
type DiffLineKind = "context" | "added" | "removed" | "hunk"

interface DiffLine {
  kind: DiffLineKind
  oldLineNumber: number | null
  newLineNumber: number | null
  content: string
}

interface SplitCellData {
  kind: "context" | "added" | "removed"
  lineNumber: number | null
  content: string
}

type SplitRow =
  | { type: "hunk"; content: string }
  | { type: "pair"; left: SplitCellData | null; right: SplitCellData | null }

interface UnifiedParseState {
  oldLine: number
  newLine: number
  oldRemaining: number
  newRemaining: number
  inHunk: boolean
}

const MAX_LCS_CELLS = 250_000
const HUNK_HEADER_RE = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$/
const METADATA_PREFIXES = ["diff ", "index ", "--- ", "+++ ", "new file ", "deleted file ", "rename ", "similarity "]

const UI_COPY = {
  en: {
    unified: "Unified",
    split: "Split",
    copy: "Copy",
    copied: "Copied",
    empty: "No changes",
    viewModeGroup: "Diff view mode",
    diffRegion: "Code diff",
  },
  zh: {
    unified: "单栏",
    split: "双栏",
    copy: "复制",
    copied: "已复制",
    empty: "无变更",
    viewModeGroup: "差异视图模式",
    diffRegion: "代码差异",
  },
} as const

const UNIFIED_ROW_STYLES: Record<DiffLineKind, { row: string; sign: string; signClass: string }> = {
  added: { row: "bg-success-soft/55 text-ink", sign: "+", signClass: "text-success-ink font-semibold" },
  removed: { row: "bg-danger-soft/55 text-ink", sign: "-", signClass: "text-danger-ink font-semibold" },
  context: { row: "text-ink", sign: " ", signClass: "text-muted/70" },
  hunk: { row: "bg-info-soft/45 text-info-ink", sign: "@@", signClass: "text-info-ink" },
}

const SPLIT_CELL_STYLES: Record<SplitCellData["kind"], { cell: string; sign: string; signClass: string }> = {
  added: { cell: "bg-success-soft/55 text-ink", sign: "+", signClass: "text-success-ink font-semibold" },
  removed: { cell: "bg-danger-soft/55 text-ink", sign: "-", signClass: "text-danger-ink font-semibold" },
  context: { cell: "text-ink", sign: " ", signClass: "text-muted/70" },
}

function hasClipboardApi(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.clipboard?.writeText === "function"
}

async function copyToClipboard(text: string): Promise<boolean> {
  const writeText = navigator?.clipboard?.writeText
  if (typeof writeText !== "function") return false
  try {
    await writeText.call(navigator.clipboard, text)
    return true
  } catch {
    return false
  }
}

function parseHunkHeader(line: string) {
  const match = HUNK_HEADER_RE.exec(line)
  if (!match) return null
  return {
    oldStart: Number(match[1]),
    oldCount: match[2] === undefined ? 1 : Number(match[2]),
    newStart: Number(match[3]),
    newCount: match[4] === undefined ? 1 : Number(match[4]),
  }
}

function isDiffMetadataHeader(line: string): boolean {
  return METADATA_PREFIXES.some((prefix) => line.startsWith(prefix))
}

function shouldSkipOutsideHunk(line: string, state: UnifiedParseState): boolean {
  const countsRemaining = state.oldRemaining > 0 || state.newRemaining > 0
  if (!countsRemaining && isDiffMetadataHeader(line)) {
    state.inHunk = false
    return true
  }
  return !state.inHunk || line.startsWith("\\")
}

function parseHunkBodyLine(line: string, state: UnifiedParseState): DiffLine | null {
  if (line.startsWith("+")) {
    const item: DiffLine = { kind: "added", oldLineNumber: null, newLineNumber: state.newLine, content: line.slice(1) }
    state.newLine += 1
    if (state.newRemaining > 0) state.newRemaining -= 1
    return item
  }
  if (line.startsWith("-")) {
    const item: DiffLine = { kind: "removed", oldLineNumber: state.oldLine, newLineNumber: null, content: line.slice(1) }
    state.oldLine += 1
    if (state.oldRemaining > 0) state.oldRemaining -= 1
    return item
  }
  if (line.startsWith(" ") || line === "") {
    const item: DiffLine = {
      kind: "context",
      oldLineNumber: state.oldLine,
      newLineNumber: state.newLine,
      content: line === "" ? "" : line.slice(1),
    }
    state.oldLine += 1
    state.newLine += 1
    if (state.oldRemaining > 0) state.oldRemaining -= 1
    if (state.newRemaining > 0) state.newRemaining -= 1
    return item
  }
  return null
}

function parseUnifiedDiff(raw: string): DiffLine[] {
  const rawLines = raw.replace(/\r?\n$/, "").split(/\r?\n/)
  const lines: DiffLine[] = []
  const state: UnifiedParseState = {
    oldLine: 1,
    newLine: 1,
    oldRemaining: 0,
    newRemaining: 0,
    inHunk: false,
  }

  for (const line of rawLines) {
    const hunk = parseHunkHeader(line)
    if (hunk) {
      state.oldLine = hunk.oldStart
      state.newLine = hunk.newStart
      state.oldRemaining = hunk.oldCount
      state.newRemaining = hunk.newCount
      state.inHunk = true
      lines.push({ kind: "hunk", oldLineNumber: null, newLineNumber: null, content: line })
      continue
    }
    if (shouldSkipOutsideHunk(line, state)) continue
    const parsed = parseHunkBodyLine(line, state)
    if (parsed) lines.push(parsed)
  }

  return lines
}

function computePrefixSuffixBounds(oldLines: string[], newLines: string[]) {
  const minLen = Math.min(oldLines.length, newLines.length)
  let prefixLen = 0
  while (prefixLen < minLen && oldLines[prefixLen] === newLines[prefixLen]) {
    prefixLen += 1
  }

  let suffixLen = 0
  while (
    suffixLen < minLen - prefixLen
    && oldLines[oldLines.length - 1 - suffixLen] === newLines[newLines.length - 1 - suffixLen]
  ) {
    suffixLen += 1
  }

  return { prefixLen, suffixLen }
}

function buildLcsMatrix(oldLines: string[], newLines: string[]): Uint32Array {
  const m = oldLines.length
  const n = newLines.length
  const width = n + 1
  const dp = new Uint32Array((m + 1) * width)

  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      dp[i * width + j] = oldLines[i] === newLines[j]
        ? 1 + dp[(i + 1) * width + (j + 1)]
        : Math.max(dp[(i + 1) * width + j], dp[i * width + (j + 1)])
    }
  }
  return dp
}

function backtrackLcs(
  oldLines: string[],
  newLines: string[],
  dp: Uint32Array,
  oldStart: number,
  newStart: number,
): DiffLine[] {
  const m = oldLines.length
  const n = newLines.length
  const width = n + 1
  const result: DiffLine[] = []
  let i = 0
  let j = 0
  let oldNum = oldStart
  let newNum = newStart

  while (i < m && j < n) {
    if (oldLines[i] === newLines[j]) {
      result.push({ kind: "context", oldLineNumber: oldNum++, newLineNumber: newNum++, content: oldLines[i] })
      i += 1
      j += 1
    } else if (dp[(i + 1) * width + j] >= dp[i * width + (j + 1)]) {
      result.push({ kind: "removed", oldLineNumber: oldNum++, newLineNumber: null, content: oldLines[i++] })
    } else {
      result.push({ kind: "added", oldLineNumber: null, newLineNumber: newNum++, content: newLines[j++] })
    }
  }
  while (i < m) result.push({ kind: "removed", oldLineNumber: oldNum++, newLineNumber: null, content: oldLines[i++] })
  while (j < n) result.push({ kind: "added", oldLineNumber: null, newLineNumber: newNum++, content: newLines[j++] })
  return result
}

function buildFallbackBlockDiff(
  oldLines: string[],
  newLines: string[],
  oldStart: number,
  newStart: number,
): DiffLine[] {
  const result: DiffLine[] = []
  for (let i = 0; i < oldLines.length; i += 1) {
    result.push({ kind: "removed", oldLineNumber: oldStart + i, newLineNumber: null, content: oldLines[i] })
  }
  for (let j = 0; j < newLines.length; j += 1) {
    result.push({ kind: "added", oldLineNumber: null, newLineNumber: newStart + j, content: newLines[j] })
  }
  return result
}

function computeLineDiff(oldValue?: string, newValue?: string): DiffLine[] {
  const oldLines = (oldValue ?? "").split(/\r?\n/)
  const newLines = (newValue ?? "").split(/\r?\n/)
  const { prefixLen, suffixLen } = computePrefixSuffixBounds(oldLines, newLines)

  if (prefixLen === oldLines.length && prefixLen === newLines.length) {
    return []
  }

  const midOld = oldLines.slice(prefixLen, oldLines.length - suffixLen)
  const midNew = newLines.slice(prefixLen, newLines.length - suffixLen)

  const prefixRows: DiffLine[] = oldLines.slice(0, prefixLen).map((content, idx) => ({
    kind: "context",
    oldLineNumber: idx + 1,
    newLineNumber: idx + 1,
    content,
  }))

  const middleRows = oldLines.length * newLines.length > MAX_LCS_CELLS
    ? buildFallbackBlockDiff(midOld, midNew, prefixLen + 1, prefixLen + 1)
    : backtrackLcs(midOld, midNew, buildLcsMatrix(midOld, midNew), prefixLen + 1, prefixLen + 1)

  const oldSuffixStart = oldLines.length - suffixLen
  const newSuffixStart = newLines.length - suffixLen
  const suffixRows: DiffLine[] = oldLines.slice(oldSuffixStart).map((content, idx) => ({
    kind: "context",
    oldLineNumber: oldSuffixStart + idx + 1,
    newLineNumber: newSuffixStart + idx + 1,
    content,
  }))

  return [...prefixRows, ...middleRows, ...suffixRows]
}

function collectRun(lines: DiffLine[], start: number, kind: "removed" | "added"): DiffLine[] {
  const run: DiffLine[] = []
  let idx = start
  while (idx < lines.length && lines[idx].kind === kind) {
    run.push(lines[idx])
    idx += 1
  }
  return run
}

function pushPairedChangeRows(rows: SplitRow[], removed: DiffLine[], added: DiffLine[]) {
  const count = Math.max(removed.length, added.length)
  for (let idx = 0; idx < count; idx += 1) {
    const rem = removed[idx]
    const add = added[idx]
    rows.push({
      type: "pair",
      left: rem ? { kind: "removed", lineNumber: rem.oldLineNumber, content: rem.content } : null,
      right: add ? { kind: "added", lineNumber: add.newLineNumber, content: add.content } : null,
    })
  }
}

function toSplitRows(lines: DiffLine[]): SplitRow[] {
  const rows: SplitRow[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (line.kind === "hunk") {
      rows.push({ type: "hunk", content: line.content })
      i += 1
      continue
    }
    if (line.kind === "context") {
      rows.push({
        type: "pair",
        left: { kind: "context", lineNumber: line.oldLineNumber, content: line.content },
        right: { kind: "context", lineNumber: line.newLineNumber, content: line.content },
      })
      i += 1
      continue
    }
    const removed = line.kind === "removed" ? collectRun(lines, i, "removed") : []
    const afterRemoved = i + removed.length
    const added = collectRun(lines, afterRemoved, "added")
    pushPairedChangeRows(rows, removed, added)
    i = afterRemoved + added.length
  }
  return rows
}

function countDiffStats(lines: DiffLine[]): { added: number; removed: number } {
  let added = 0
  let removed = 0
  for (const line of lines) {
    if (line.kind === "added") added += 1
    else if (line.kind === "removed") removed += 1
  }
  return { added, removed }
}

function formatDiffText(unifiedDiff: string | undefined, lines: DiffLine[]): string {
  if (unifiedDiff && unifiedDiff.trim().length > 0) return unifiedDiff
  return lines.map((line) => {
    if (line.kind === "hunk") return line.content
    const prefix = line.kind === "added" ? "+" : line.kind === "removed" ? "-" : " "
    return `${prefix}${line.content}`
  }).join("\n")
}

function DiffToolbar({
  title,
  added,
  removed,
  mode,
  copied,
  canCopy,
  locale,
  onModeChange,
  onCopy,
}: {
  title?: string
  added: number
  removed: number
  mode: DiffViewMode
  copied: boolean
  canCopy: boolean
  locale: "en" | "zh"
  onModeChange: (nextMode: DiffViewMode) => void
  onCopy: () => void
}) {
  const copy = UI_COPY[locale]
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-panel px-3 py-2">
      <div className="flex min-w-0 items-center gap-2">
        {title ? <h3 className="truncate text-xs font-semibold text-ink">{title}</h3> : null}
        <div className="flex items-center gap-1.5 font-mono text-[11px] font-medium">
          <span className="rounded bg-success-soft/75 px-1.5 py-0.5 tabular-nums text-success-ink">+{added}</span>
          <span className="rounded bg-danger-soft/75 px-1.5 py-0.5 tabular-nums text-danger-ink">-{removed}</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <div
          role="group"
          aria-label={copy.viewModeGroup}
          className="inline-flex items-center rounded-md border border-line bg-panel-inset p-0.5"
        >
          <button
            type="button"
            aria-pressed={mode === "unified"}
            onClick={() => onModeChange("unified")}
            className={cn(
              "inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
              mode === "unified" ? "bg-panel text-ink shadow-panel" : "text-muted hover:text-ink",
            )}
          >
            <Rows2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{copy.unified}</span>
          </button>
          <button
            type="button"
            aria-pressed={mode === "split"}
            onClick={() => onModeChange("split")}
            className={cn(
              "inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
              mode === "split" ? "bg-panel text-ink shadow-panel" : "text-muted hover:text-ink",
            )}
          >
            <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{copy.split}</span>
          </button>
        </div>

        <Button type="button" variant="secondary" size="small" disabled={!canCopy} onClick={onCopy}>
          {copied ? <Check className="h-3.5 w-3.5 text-accent" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
          <span>{copied ? copy.copied : copy.copy}</span>
        </Button>
      </div>
    </div>
  )
}

function UnifiedDiffRow({ line }: { line: DiffLine }) {
  if (line.kind === "hunk") {
    return (
      <tr className="bg-info-soft/45 text-info-ink">
        <td colSpan={4} className="whitespace-pre px-3 py-1 font-medium">
          {line.content}
        </td>
      </tr>
    )
  }

  const style = UNIFIED_ROW_STYLES[line.kind]
  return (
    <tr className={style.row}>
      <td className="w-10 min-w-[2.5rem] select-none px-2 py-0.5 text-right align-top text-muted/70">
        {line.oldLineNumber ?? ""}
      </td>
      <td className="w-10 min-w-[2.5rem] select-none border-r border-line/70 px-2 py-0.5 text-right align-top text-muted/70">
        {line.newLineNumber ?? ""}
      </td>
      <td className={cn("w-6 min-w-[1.5rem] select-none px-1.5 py-0.5 text-center align-top", style.signClass)}>
        {style.sign}
      </td>
      <td className="w-full whitespace-pre px-2 py-0.5 align-top">{line.content}</td>
    </tr>
  )
}

function UnifiedDiffView({ lines }: { lines: DiffLine[] }) {
  return (
    <table className="w-full border-collapse">
      <tbody>
        {lines.map((line, index) => (
          <UnifiedDiffRow key={`${line.kind}-${line.oldLineNumber ?? "x"}-${line.newLineNumber ?? "x"}-${index}`} line={line} />
        ))}
      </tbody>
    </table>
  )
}

function SplitCell({ cell, side }: { cell: SplitCellData | null; side: "left" | "right" }) {
  const borderClass = side === "left" ? "border-r border-line" : ""
  if (!cell) {
    return (
      <div className={cn("flex min-w-0 bg-neutral-soft/40", borderClass)}>
        <span className="w-10 shrink-0 select-none px-2 py-0.5 text-right text-muted/70" />
        <span className="w-5 shrink-0 select-none py-0.5 text-center" />
        <span className="min-w-0 flex-1 px-2 py-0.5" />
      </div>
    )
  }

  const style = SPLIT_CELL_STYLES[cell.kind]
  return (
    <div className={cn("flex min-w-0", borderClass, style.cell)}>
      <span className="w-10 shrink-0 select-none px-2 py-0.5 text-right text-muted/70">
        {cell.lineNumber ?? ""}
      </span>
      <span className={cn("w-5 shrink-0 select-none py-0.5 text-center", style.signClass)}>
        {style.sign}
      </span>
      <span className="min-w-0 flex-1 whitespace-pre-wrap break-words px-2 py-0.5">{cell.content}</span>
    </div>
  )
}

function SplitDiffView({ rows }: { rows: SplitRow[] }) {
  return (
    <div className="min-w-[36rem]" data-testid="code-diff-split">
      {rows.map((row, index) => {
        if (row.type === "hunk") {
          return (
            <div key={`hunk-${index}`} className="bg-info-soft/45 px-3 py-1 font-medium text-info-ink whitespace-pre">
              {row.content}
            </div>
          )
        }
        return (
          <div key={`pair-${index}`} className="grid grid-cols-2 border-b border-line/40 last:border-b-0">
            <SplitCell cell={row.left} side="left" />
            <SplitCell cell={row.right} side="right" />
          </div>
        )
      })}
    </div>
  )
}

function resolveDiffLines(unifiedDiff?: string, oldValue?: string, newValue?: string): DiffLine[] {
  if (unifiedDiff && unifiedDiff.trim().length > 0) {
    return parseUnifiedDiff(unifiedDiff)
  }
  if (oldValue !== undefined || newValue !== undefined) {
    return computeLineDiff(oldValue, newValue)
  }
  return []
}

export function CodeDiffViewer({
  unifiedDiff,
  oldValue,
  newValue,
  title,
  viewMode = "unified",
  emptyText,
  className,
}: CodeDiffViewerProps) {
  const { locale } = useLocale()
  const [modeState, setModeState] = useState<{ propMode: DiffViewMode; active: DiffViewMode }>({
    propMode: viewMode,
    active: viewMode,
  })
  const [copied, setCopied] = useState(false)
  const timerRef = useRef<number | null>(null)
  const mode = modeState.propMode === viewMode ? modeState.active : viewMode

  useEffect(() => () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
  }, [])

  const lines = useMemo(
    () => resolveDiffLines(unifiedDiff, oldValue, newValue),
    [newValue, oldValue, unifiedDiff],
  )
  const splitRows = useMemo(() => (mode === "split" ? toSplitRows(lines) : []), [lines, mode])
  const stats = useMemo(() => countDiffStats(lines), [lines])
  const copyText = useMemo(() => formatDiffText(unifiedDiff, lines), [lines, unifiedDiff])
  const canCopy = hasClipboardApi() && lines.length > 0
  const resolvedEmptyText = emptyText ?? UI_COPY[locale].empty

  const handleCopy = async () => {
    if (!copyText || !(await copyToClipboard(copyText))) return
    setCopied(true)
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => setCopied(false), 1500)
  }

  return (
    <section
      data-testid="code-diff-viewer"
      aria-label={title ?? UI_COPY[locale].diffRegion}
      className={cn("overflow-hidden rounded-lg border border-line bg-panel shadow-panel", className)}
    >
      <DiffToolbar
        title={title}
        added={stats.added}
        removed={stats.removed}
        mode={mode}
        copied={copied}
        canCopy={canCopy}
        locale={locale}
        onModeChange={(nextMode) => setModeState({ propMode: viewMode, active: nextMode })}
        onCopy={() => void handleCopy()}
      />

      {lines.length === 0 ? (
        <div className="bg-panel-inset px-4 py-8 text-center text-xs text-muted">{resolvedEmptyText}</div>
      ) : (
        <div className="overflow-x-auto bg-panel-inset font-mono text-xs leading-5 tabular-nums">
          {mode === "unified" ? <UnifiedDiffView lines={lines} /> : <SplitDiffView rows={splitRows} />}
        </div>
      )}
    </section>
  )
}
