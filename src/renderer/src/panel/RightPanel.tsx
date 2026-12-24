import type { TFunction } from 'i18next'
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import { useStore } from 'zustand'
import {
  type AgentStatus,
  busy,
  EXPORT_FORMATS,
  type ExportFormat,
  type LimitEvent,
  type ThreeRedApi
} from '../../../shared/ipc'
import { isGroup, type SceneDocument } from '../../../shared/scene'
import type { ViewAngle } from '../../../shared/view'
import type { AgentStore, FeedLine, SubagentRow } from '../agent/store'
import { formatRunTime } from '../chat/blocks'
import { exportScene } from '../scene/export'
import { SceneView } from '../scene/SceneView'
import {
  AlertIcon,
  AskIcon,
  BoxIcon,
  CheckIcon,
  ChevronDownIcon,
  ClockIcon,
  CloseIcon,
  DownloadIcon,
  MoveIcon,
  PaintIcon,
  SquareIcon,
  UndoIcon
} from '../ui/Icon'
import { type FeedRow, feedRows, objectOfRow, type ToolIconName } from './feed'
import { clockOf, type LimitMeter, limitMeter, weekClockOf } from './limit'

/**
 * The right panel (task 3.7, mockup B): the status card, the 3D view card and the action feed card.
 * The feed card has the Subagents tab (5.3); the limit bar waits for 5.5.
 */
export function RightPanel({ store, t }: { store: AgentStore; t: TFunction }) {
  const status = useStore(store, (state) => state.status)
  const lines = useStore(store, (state) => state.lines)
  const scene = useStore(store, (state) => state.scene)
  const conversationId = useStore(store, (state) => state.conversationId)
  const runStartedAt = useStore(store, (state) => state.runStartedAt)
  const runFirstLineId = useStore(store, (state) => state.runFirstLineId)
  const doneFirstLineId = useStore(store, (state) =>
    state.status === 'done' ? state.lastRunFirstLineId : null
  )
  const lastRunMs = useStore(store, (state) => state.lastRunMs)
  const runMs = useRunTime(runStartedAt, lastRunMs)
  const subagents = useStore(store, (state) => state.subagents)
  const now = useNow(subagents.some((row) => row.status === 'running'))
  const meter = useLimitMeter(useStore(store, (state) => state.limit))
  const costUsd = useStore(store, (state) => state.runCostUsd)
  // byte-prompt's question (6.3) comes before the run: the last run's time and cost are not this one's.
  const beforeRun = status === 'waiting' && runStartedAt === null
  return (
    <PanelView
      t={t}
      status={status}
      runMs={beforeRun ? null : runMs}
      scene={scene}
      conversationId={conversationId}
      lines={lines}
      runFirstLineId={runFirstLineId}
      doneFirstLineId={doneFirstLineId}
      subagents={subagents}
      now={now}
      meter={meter}
      costUsd={beforeRun ? null : costUsd}
      onRenderRequest={window.threeRed.onRenderRequest}
      onExport={async (doc, format) =>
        window.threeRed.exportScene(format, await exportScene(doc, format))
      }
      onRollback={(toolUseId) =>
        window.threeRed.rollback(toolUseId).catch((error: unknown) => {
          store.getState().addError(error instanceof Error ? error.message : String(error))
        })
      }
    />
  )
}

/** How long the saved / failed note stays next to the export button (7.1, owner: 3 s). */
const EXPORT_NOTE_MS = 3000

/**
 * The 3D card's Export button (7.1) and its format menu (9.1): saves what is on screen, also during
 * a run; a note says where it went, or that it failed, for 3 s. One export at a time. The menu opens
 * on the first item, arrows move, Esc closes it back to the button, a click outside or Tab closes it.
 */
function ExportButton({
  t,
  scene,
  disabled,
  onExport
}: {
  t: TFunction
  scene: SceneDocument
  disabled: boolean
  onExport: (scene: SceneDocument, format: ExportFormat) => Promise<string | null>
}) {
  const [exporting, setExporting] = useState(false)
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  // The scene can lose its last shape while the menu is open (a run goes on): close it then.
  useEffect(() => {
    if (disabled) setOpen(false)
  }, [disabled])
  useEffect(() => {
    if (!open) return
    box.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
    const close = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])
  const onMenuKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]')]
    const at = items.indexOf(document.activeElement as HTMLElement)
    if (event.key === 'Escape') {
      event.preventDefault()
      // Esc also clears the 3D selection (4.8); here it only closes the menu.
      event.stopPropagation()
      setOpen(false)
      button.current?.focus()
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      items[(at + step + items.length) % items.length]?.focus()
    } else if (event.key === 'Tab') setOpen(false)
  }
  const [note, setNote] = useState<{ text: string; failed: boolean } | null>(null)
  useEffect(() => {
    if (note === null) return
    const timer = setTimeout(() => setNote(null), EXPORT_NOTE_MS)
    return () => clearTimeout(timer)
  }, [note])
  const run = async (format: ExportFormat) => {
    setOpen(false)
    button.current?.focus()
    setExporting(true)
    setNote(null)
    try {
      const name = await onExport(scene, format)
      if (name !== null) setNote({ text: t('scene.exported', { name }), failed: false })
    } catch (error) {
      console.error('3red: export failed', error)
      setNote({ text: t('scene.exportFailed'), failed: true })
    } finally {
      setExporting(false)
    }
  }
  return (
    <div className="absolute top-2 right-2 flex items-center gap-sm">
      <span
        role="status"
        className={`text-label font-normal ${note?.failed ? 'text-red-text' : 'text-text-muted'}`}
      >
        {note?.text}
      </span>
      <div ref={box} className="relative">
        <button
          ref={button}
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          disabled={disabled || exporting}
          onClick={() => setOpen((was) => !was)}
          className="flex h-7 items-center gap-1.5 rounded-control border border-hairline bg-surface/80 px-2.5 text-label font-medium text-text transition-colors duration-150 ease-[ease-out] enabled:cursor-pointer enabled:hover:bg-surface-raised enabled:active:bg-surface disabled:cursor-not-allowed disabled:text-text-muted motion-reduce:transition-none"
        >
          <DownloadIcon />
          {t('scene.export')}
          <ChevronDownIcon
            className={`text-text-muted transition-transform duration-150 ease-[ease-out] motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
          />
        </button>
        {open && (
          <div
            role="menu"
            aria-label={t('scene.export')}
            onKeyDown={onMenuKey}
            className="absolute top-full right-0 z-10 mt-1 flex min-w-full flex-col rounded-control border border-hairline bg-surface p-1"
          >
            {EXPORT_FORMATS.map((format) => (
              <button
                key={format}
                type="button"
                role="menuitem"
                tabIndex={-1}
                onClick={() => void run(format)}
                className="flex h-7 cursor-pointer items-center rounded-row px-2 text-left text-label font-medium text-text transition-colors duration-150 ease-[ease-out] outline-none hover:bg-surface-raised focus-visible:bg-surface-raised active:bg-ground motion-reduce:transition-none"
              >
                {format.toUpperCase()}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

/** The limit meter, recomputed each minute while shown so a passed reset (even after sleep) hides it. */
function useLimitMeter(limit: LimitEvent | null) {
  const [, setTick] = useState(0)
  const meter = limitMeter(limit, Date.now())
  const shown = meter !== null
  useEffect(() => {
    if (!shown) return
    const timer = setInterval(() => setTick((tick) => tick + 1), 60_000)
    return () => clearInterval(timer)
  }, [shown])
  return meter
}

/** The run time to show: counting each second while a run goes on, else the last run's. */
function useRunTime(runStartedAt: number | null, lastRunMs: number | null): number | null {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (runStartedAt === null) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [runStartedAt])
  return runStartedAt === null ? lastRunMs : Math.max(0, now - runStartedAt)
}

/** The clock, ticking each second while `ticking`. */
function useNow(ticking: boolean): number {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!ticking) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [ticking])
  return now
}

export interface PanelViewProps {
  t: TFunction
  status: AgentStatus
  /** The run time to show; null when there is none (no run yet in this chat). */
  runMs: number | null
  scene: SceneDocument
  /** The open conversation; a new one gets a freshly framed view. */
  conversationId?: string | null
  lines: readonly FeedLine[]
  runFirstLineId: number | null
  /** The first line id of the run that ended done, whose last step is marked; null otherwise. */
  doneFirstLineId?: number | null
  /** The subagents of the current or last run (5.3). */
  subagents?: readonly SubagentRow[]
  /** The clock the subagent times are measured with (the store's `now`). */
  now?: number
  /** The feed card tab shown first. */
  feedTab?: FeedTab
  /** The five-hour limit window to show (5.5); null when unknown or reset. */
  meter?: LimitMeter | null
  /** The last run's cost estimate in USD (5.5). */
  costUsd?: number | null
  /** Answers main's snapshot requests with the 3D view (render_view, 4.6). */
  onRenderRequest?: ThreeRedApi['onRenderRequest']
  /** Saves the scene as GLB (7.1): the saved file's name, or null when the owner cancelled. */
  onExport?: (scene: SceneDocument, format: ExportFormat) => Promise<string | null>
  /** Sets the scene back to the one after the step of this call (10.2). */
  onRollback?: (toolUseId: string) => void
}

/** The panel as a pure view of its props. */
export function PanelView({
  t,
  status,
  runMs,
  scene,
  conversationId = null,
  lines,
  runFirstLineId,
  doneFirstLineId = null,
  subagents = [],
  now = 0,
  feedTab = 'feed',
  meter = null,
  costUsd = null,
  onRenderRequest,
  onExport,
  onRollback
}: PanelViewProps) {
  const rows = useMemo(
    () => feedRows(lines, runFirstLineId, doneFirstLineId),
    [lines, runFirstLineId, doneFirstLineId]
  )
  // The step the run is on: the 3D view animates and glows its changes while it is current (4.7).
  const liveStep = rows.find((row) => row.kind === 'tool' && row.current)?.id ?? null
  // The feed row whose snapshot is shown large (4.6); closed on a conversation switch and with Esc.
  const [openSnapshot, setOpenSnapshot] = useState<number | null>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: closes when the conversation changes.
  useEffect(() => setOpenSnapshot(null), [conversationId])
  // The feed row whose object is outlined in the 3D view (4.8).
  const [selectedRow, setSelectedRow] = useState<number | null>(null)
  const selectedObject = useMemo(() => {
    const row = rows.find((r) => r.id === selectedRow)
    return row === undefined ? null : objectOfRow(scene, row)
  }, [scene, rows, selectedRow])
  // Cleared when the object is gone (removed) and on a conversation switch.
  // biome-ignore lint/correctness/useExhaustiveDependencies: clears when the conversation changes.
  useEffect(() => setSelectedRow(null), [conversationId])
  useEffect(() => {
    if (selectedRow !== null && selectedObject === null) setSelectedRow(null)
  }, [selectedRow, selectedObject])
  // Esc closes an open snapshot first, else clears the selection.
  useEffect(() => {
    if (openSnapshot === null && selectedRow === null) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (openSnapshot !== null) setOpenSnapshot(null)
      else setSelectedRow(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [openSnapshot, selectedRow])
  const shown = rows.find((row) => row.id === openSnapshot && row.kind === 'tool')
  const toggleSnapshot = (id: number) => setOpenSnapshot((open) => (open === id ? null : id))
  const toggleSelect = (id: number) => setSelectedRow((row) => (row === id ? null : id))
  // Groups are empty nodes (task 4.4): the title counts the shapes on screen.
  const count = scene.objects.filter((o) => !isGroup(o)).length
  return (
    <>
      <StatusCard t={t} status={status} runMs={runMs} meter={meter} costUsd={costUsd} />
      <div
        data-card="scene"
        className="relative min-h-0 flex-1 overflow-hidden rounded-card border border-hairline bg-viewport"
      >
        <SceneView
          document={scene}
          viewKey={conversationId}
          label={t('scene.label')}
          onRenderRequest={onRenderRequest}
          liveStep={liveStep}
          selected={selectedObject}
        />
        <span className="pointer-events-none absolute top-3 left-3.5 text-label font-normal text-text-muted tabular-nums">
          {t('scene.title', { count })}
        </span>
        {onExport && (
          <ExportButton t={t} scene={scene} disabled={count === 0} onExport={onExport} />
        )}
        {count === 0 && (
          <p className="pointer-events-none absolute inset-x-0 top-[43%] text-center text-body-small text-text-muted">
            {t('scene.empty')}
          </p>
        )}
        {shown?.kind === 'tool' && shown.snapshot !== undefined && shown.angle !== undefined && (
          <SnapshotPanel
            t={t}
            url={shown.snapshot}
            angle={shown.angle}
            onClose={() => setOpenSnapshot(null)}
          />
        )}
      </div>
      <FeedCard
        t={t}
        rows={rows}
        scene={scene}
        openSnapshot={openSnapshot}
        onSnapshot={toggleSnapshot}
        selectedRow={selectedRow}
        onSelect={toggleSelect}
        lines={lines}
        subagents={subagents}
        now={now}
        initialTab={feedTab}
        waiting={status === 'waiting'}
        // No rollback while the agent or the prompt card holds the scene (10.2).
        onRollback={busy(status) ? undefined : onRollback}
      />
    </>
  )
}

const pillStyles: Record<AgentStatus, string> = {
  idle: 'bg-surface-raised text-text-muted',
  running: 'bg-indigo/14 text-indigo-text',
  waiting: 'bg-amber/16 text-amber-text',
  done: 'bg-surface-raised text-text',
  stopped: 'bg-surface-raised text-text-muted',
  error: 'bg-red/16 text-red-text',
  limit: 'bg-red/16 text-red-text',
  formatting: 'bg-indigo/14 text-indigo-text',
  confirm: 'bg-amber/16 text-amber-text'
}

const pillTexts: Record<AgentStatus, string> = {
  idle: 'status.ready',
  running: 'status.running',
  waiting: 'status.waiting',
  done: 'status.done',
  stopped: 'status.stopped',
  error: 'status.error',
  limit: 'status.limitReached',
  formatting: 'status.preparing',
  confirm: 'status.confirm'
}

/** The pill's mark: a check for Done, a dot otherwise. */
function PillMark({ status }: { status: AgentStatus }) {
  return status === 'done' ? (
    <CheckIcon size="size-3" />
  ) : (
    <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
  )
}

function StatusCard({
  t,
  status,
  runMs,
  meter,
  costUsd
}: {
  t: TFunction
  status: AgentStatus
  runMs: number | null
  meter: LimitMeter | null
  costUsd: number | null
}) {
  // Mockup B: a red card for error and limit, an amber one while the agent waits for an answer or
  // the prompt card waits for a confirm (6.2).
  const card =
    status === 'error' || status === 'limit'
      ? 'border-red/50 bg-red-card'
      : status === 'waiting' || status === 'confirm'
        ? 'border-amber/55 bg-amber-card'
        : 'border-hairline bg-surface'
  // The new request has not run yet: the last run's time and cost belong to the request before.
  const preparing = status === 'formatting' || status === 'confirm'
  return (
    <div
      data-card="status"
      className={`flex h-12 flex-none items-center gap-md rounded-card border px-md text-body-small tabular-nums ${card}`}
    >
      <span
        data-status={status}
        className={`inline-flex h-6 items-center gap-1.5 rounded-card px-2.5 text-label ${pillStyles[status]}`}
      >
        <PillMark status={status} />
        {t(pillTexts[status])}
      </span>
      <span aria-hidden="true" className="h-5 w-px bg-hairline" />
      {runMs === null || preparing ? (
        <span className="text-text-muted">{t('status.noRun')}</span>
      ) : (
        <span>
          <span className="text-text-muted">{t('status.runTime')}</span> {formatRunTime(runMs)}
        </span>
      )}
      {costUsd !== null && !preparing && (
        <span className="text-text-muted">{t('status.cost', { cost: costUsd.toFixed(2) })}</span>
      )}
      {meter && <LimitRow t={t} meter={meter} />}
    </div>
  )
}

const meterFill = { normal: 'bg-indigo', warning: 'bg-amber', full: 'bg-red' } as const
const meterText = { normal: '', warning: 'text-amber-text', full: 'text-red-text' } as const

/** The five-hour limit bar of mockup B; the weekly window is its tooltip (5.5). */
function LimitRow({ t, meter }: { t: TFunction; meter: LimitMeter }) {
  const { percent, tone, resetsAt, week } = meter
  const title = week
    ? t('status.week', { percent: week.percent, time: weekClockOf(week.resetsAt) })
    : undefined
  return (
    <div className="ml-auto flex items-center gap-row-gap" title={title}>
      <span className="text-text-muted">{t('status.limit')}</span>
      <div
        // The text next to it says the same; the bar is for the eye.
        aria-hidden="true"
        className="h-1.5 w-40 overflow-hidden rounded-track bg-surface-raised"
      >
        <i
          className={`block h-full rounded-track ${meterFill[tone]}`}
          style={{ width: `${percent}%` }}
        />
      </div>
      <span className={meterText[tone]}>
        {t(tone === 'warning' ? 'status.nearLimit' : 'status.used', { percent })}
      </span>
      {resetsAt !== undefined && (
        <span className="text-text-muted">{t('status.resets', { time: clockOf(resetsAt) })}</span>
      )}
    </div>
  )
}

/** The large snapshot in the bottom-right corner of the 3D card (render_view, 4.6). */
export function SnapshotPanel({
  t,
  url,
  angle,
  onClose
}: {
  t: TFunction
  url: string
  angle: ViewAngle
  onClose: () => void
}) {
  return (
    <figure
      data-snapshot
      className="absolute right-3 bottom-3 m-0 w-64 rounded-card border border-hairline bg-surface p-1.5"
    >
      <img
        src={url}
        alt={t('feed.snapshot.alt', { angle: t(`feed.angles.${angle}`) })}
        className="block aspect-square w-full rounded-feed-row"
      />
      <button
        type="button"
        aria-label={t('feed.snapshot.close')}
        onClick={onClose}
        className="absolute top-2.5 right-2.5 flex size-6 items-center justify-center rounded-feed-row bg-surface/80 text-text-muted hover:text-text"
      >
        <CloseIcon />
      </button>
    </figure>
  )
}

function FeedCard({
  t,
  rows,
  scene,
  openSnapshot,
  onSnapshot,
  selectedRow,
  onSelect,
  lines,
  subagents,
  now,
  initialTab,
  waiting,
  onRollback
}: {
  t: TFunction
  rows: readonly FeedRow[]
  scene: SceneDocument
  openSnapshot: number | null
  onSnapshot: (id: number) => void
  selectedRow: number | null
  onSelect: (id: number) => void
  lines: readonly FeedLine[]
  subagents: readonly SubagentRow[]
  now: number
  initialTab: FeedTab
  /** The agent waits for the owner's answer: its current step is the question, in amber (5.4). */
  waiting: boolean
  /** Rolls the scene back to a step (10.2); undefined while that is not allowed. */
  onRollback?: (toolUseId: string) => void
}) {
  const [tab, setTab] = useState(initialTab)
  const running = subagents.filter((row) => row.status === 'running').length
  // A saved export (7.2) or a rollback (10.2) is a feed row but no step of the agent.
  const steps = rows.filter((row) => row.kind !== 'export' && row.kind !== 'rollback').length
  const listRef = useRef<HTMLOListElement>(null)
  // The newest step stays in sight, as in a log, also when the Feed tab is opened again.
  // biome-ignore lint/correctness/useExhaustiveDependencies: scrolls when the rows or the tab change.
  useEffect(() => {
    const list = listRef.current
    if (list) list.scrollTop = list.scrollHeight
  }, [rows, tab])
  return (
    <div
      data-card="feed"
      className="flex h-[226px] flex-none flex-col overflow-hidden rounded-card border border-hairline bg-surface"
    >
      <div className="flex h-10 flex-none items-center gap-lg border-b border-hairline px-md text-body-small">
        <div role="tablist" className="flex h-10 items-center gap-lg">
          <TabButton selected={tab === 'feed'} onClick={() => setTab('feed')}>
            {t('feed.tab')}
          </TabButton>
          <TabButton selected={tab === 'subagents'} onClick={() => setTab('subagents')}>
            {t('feed.subagentsTab')}
            <span className="rounded-full bg-surface-raised px-1.5 text-micro leading-[18px] text-text-muted tabular-nums">
              {subagents.length}
            </span>
          </TabButton>
        </div>
        {tab === 'feed' && steps > 0 && (
          <span className="ml-auto text-label font-normal text-text-muted tabular-nums">
            {t('feed.steps', { count: steps })}
          </span>
        )}
        {tab === 'subagents' && running > 0 && (
          <span className="ml-auto text-label font-normal text-text-muted tabular-nums">
            {t('subagents.running', { count: running })}
          </span>
        )}
      </div>
      {tab === 'subagents' ? (
        <SubagentList t={t} subagents={subagents} lines={lines} now={now} />
      ) : rows.length === 0 ? (
        <p className="m-auto text-body-small text-text-muted">{t('feed.empty')}</p>
      ) : (
        <ol
          ref={listRef}
          aria-label={t('feed.tab')}
          className="flex min-h-0 flex-1 flex-col overflow-y-auto p-1.5 tabular-nums"
        >
          {rows.map((row, index) => (
            <FeedRowView
              key={row.id}
              t={t}
              row={row}
              first={index === 0}
              open={openSnapshot === row.id}
              onSnapshot={onSnapshot}
              selectable={objectOfRow(scene, row) !== null}
              selected={selectedRow === row.id && objectOfRow(scene, row) !== null}
              dimLast={selectedRow !== null}
              onSelect={onSelect}
              waiting={waiting}
              onRollback={onRollback}
            />
          ))}
        </ol>
      )}
    </div>
  )
}

type FeedTab = 'feed' | 'subagents'

function TabButton({
  selected,
  onClick,
  children
}: {
  selected: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      onClick={onClick}
      className={`flex h-10 items-center gap-1.5 border-b-2 ${
        selected
          ? 'border-indigo font-semibold text-text'
          : 'border-transparent text-text-muted hover:text-text'
      }`}
    >
      {children}
    </button>
  )
}

/** The Subagents tab (mockup B `.subs`): name, status pill, last step, time. */
function SubagentList({
  t,
  subagents,
  lines,
  now
}: {
  t: TFunction
  subagents: readonly SubagentRow[]
  lines: readonly FeedLine[]
  now: number
}) {
  if (subagents.length === 0)
    return <p className="m-auto text-body-small text-text-muted">{t('subagents.empty')}</p>
  return (
    <ul className="min-h-0 flex-1 overflow-y-auto p-1.5 tabular-nums">
      {subagents.map((row) => {
        const line = lines.find((l) => l.id === row.stepLineId)
        const [step] = line === undefined ? [] : feedRows([line], null)
        return (
          <li
            data-subagent
            key={row.taskId}
            className="grid h-10 grid-cols-[140px_110px_1fr_40px] items-center gap-row-gap border-b border-hairline px-sm text-body-small text-text-muted last:border-b-0"
          >
            <span className="truncate font-medium text-text">{row.name}</span>
            <span
              data-status={row.status}
              className={`inline-flex h-6 items-center gap-1.5 justify-self-start rounded-card px-2.5 text-label ${pillStyles[row.status]}`}
            >
              <PillMark status={row.status} />
              {t(pillTexts[row.status])}
            </span>
            <span className="min-w-0 truncate">
              {step?.kind === 'tool' && <ToolText t={t} row={step} />}
            </span>
            <span className="text-right">
              {formatRunTime(Math.max(0, (row.endedAt ?? now) - row.startedAt))}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

function FeedRowView({
  t,
  row,
  first,
  open,
  onSnapshot,
  selectable,
  selected,
  dimLast,
  onSelect,
  waiting,
  onRollback
}: {
  t: TFunction
  row: FeedRow
  first: boolean
  open: boolean
  onSnapshot: (id: number) => void
  /** The row names an object in the scene: a click selects it in the 3D view (4.8). */
  selectable: boolean
  selected: boolean
  /** A row is selected: the last-step highlight is off, so only the selected row is raised. */
  dimLast: boolean
  onSelect: (id: number) => void
  waiting: boolean
  onRollback?: (toolUseId: string) => void
}) {
  // compare_reference's notes wrap onto a second line under the row (8.2).
  const notes = row.kind === 'tool' ? row.notes : undefined
  // The first row takes the free space above it, so a short feed sits at the bottom.
  const base = `flex ${
    notes === undefined ? 'h-[27px]' : 'min-h-[27px] flex-wrap gap-y-0.5 py-1'
  } flex-none items-center gap-x-row-gap rounded-feed-row px-sm text-body-small ${
    first ? 'mt-auto' : ''
  }`
  const time = (
    <span className="w-10 flex-none">
      {row.runMs === undefined ? '' : formatRunTime(row.runMs)}
    </span>
  )
  if (row.kind === 'stopped')
    return (
      <li data-row="stopped" className={`${base} bg-surface-raised text-text`}>
        {time}
        <SquareIcon />
        <span>{t('feed.stopped')}</span>
      </li>
    )
  if (row.kind === 'failed')
    return (
      <li data-row="failed" className={`${base} bg-red/10 text-red-text`}>
        {time}
        <AlertIcon />
        <span>{t('feed.runFailed')}</span>
      </li>
    )
  if (row.kind === 'export') {
    const failed = typeof row.errors === 'number' && row.errors > 0
    // An OBJ or STL has no validator (9.1): its row only says the file was saved.
    const unchecked = row.errors === undefined
    return (
      <li
        data-row="export"
        className={`${base} ${failed ? 'bg-red/10 text-red-text' : 'text-text-muted'}`}
      >
        {time}
        {unchecked ? (
          <DownloadIcon />
        ) : failed || row.errors === null ? (
          <AlertIcon />
        ) : (
          <CheckIcon />
        )}
        <span className="truncate">
          {unchecked
            ? t('feed.export.plain', { name: row.name })
            : t('feed.export.line', { name: row.name, result: exportResult(t, row) })}
        </span>
      </li>
    )
  }
  if (row.kind === 'rollback')
    return (
      <li data-row="rollback" className={`${base} text-text-muted`}>
        {time}
        <UndoIcon />
        <span className="min-w-0 truncate">
          {t('feed.rollback.line')}
          {row.step && (
            <>
              {' '}
              <ToolText t={t} row={row.step} />
            </>
          )}
        </span>
      </li>
    )
  if (row.kind === 'limit')
    return (
      <li data-row="limit" className={`${base} bg-red/10 text-red-text`}>
        {time}
        <ClockIcon />
        <span>{t('feed.limit')}</span>
      </li>
    )
  // Mockup B `li.amb`: the question the agent waits on, amber and without the now mark.
  const asking = row.current && waiting
  const { toolUseId } = row
  const rollback = onRollback && row.restorable && toolUseId !== undefined && (
    // Shown on hover or keyboard focus of the row; one click, no confirmation (10.2, owner).
    <button
      type="button"
      title={t('feed.rollback.action')}
      aria-label={t('feed.rollback.action')}
      onClick={() => onRollback(toolUseId)}
      className="ml-auto flex size-5 flex-none items-center justify-center rounded-[4px] text-text-muted opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 hover:bg-surface-raised hover:text-text"
    >
      <UndoIcon />
    </button>
  )
  return (
    <li
      data-row="tool"
      aria-current={row.current ? 'step' : undefined}
      data-last={row.last || undefined}
      className={`group ${base} ${
        asking
          ? 'bg-amber/10 text-text'
          : row.current
            ? 'bg-indigo/12 text-text'
            : selected || (row.last && !dimLast)
              ? 'bg-surface-raised text-text'
              : 'text-text-muted'
      }`}
    >
      {selectable ? (
        <button
          type="button"
          title={t(selected ? 'feed.deselect' : 'feed.select')}
          aria-pressed={selected}
          onClick={() => onSelect(row.id)}
          className="flex min-w-0 flex-1 items-center gap-row-gap self-stretch text-left"
        >
          <ToolRowContent t={t} row={row} time={time} asking={asking} />
        </button>
      ) : row.snapshot === undefined ? (
        <ToolRowContent t={t} row={row} time={time} asking={asking} />
      ) : (
        // A row with a snapshot opens it large in the 3D card (4.6).
        <button
          type="button"
          aria-label={t('feed.snapshot.show')}
          aria-pressed={open}
          onClick={() => onSnapshot(row.id)}
          className="flex min-w-0 flex-1 items-center gap-row-gap self-stretch text-left"
        >
          <ToolRowContent t={t} row={row} time={time} asking={asking} />
          <img
            src={row.snapshot}
            alt=""
            // The now mark already pushes to the end on the current row; the preview follows it.
            className={`${row.current ? '' : 'ml-auto '}h-[21px] w-[37px] flex-none rounded-[4px] border border-hairline object-cover`}
          />
        </button>
      )}
      {rollback}
      {notes !== undefined && (
        // Indented past the time (40px) and icon (16px) columns and their gaps, under the action.
        <p title={notes} className="m-0 line-clamp-2 basis-full pl-[76px] text-text-muted">
          {notes}
        </p>
      )}
    </li>
  )
}

/** The check part of an export row (7.2): valid or the error count, then any warnings. */
function exportResult(t: TFunction, row: Extract<FeedRow, { kind: 'export' }>): string {
  if (row.errors == null || row.warnings == null) return t('feed.export.notChecked')
  const head =
    row.errors > 0 ? t('feed.export.errors', { count: row.errors }) : t('feed.export.valid')
  return row.warnings > 0 ? `${head}, ${t('feed.export.warnings', { count: row.warnings })}` : head
}

function ToolRowContent({
  t,
  row,
  time,
  asking
}: {
  t: TFunction
  row: Extract<FeedRow, { kind: 'tool' }>
  time: ReactNode
  asking: boolean
}) {
  return (
    <>
      {time}
      <ToolIcon
        icon={row.icon}
        className={asking ? 'text-amber' : row.current ? 'text-indigo' : ''}
      />
      <span className="min-w-0 truncate">
        <ToolText t={t} row={row} />
      </span>
      {row.current && !asking && (
        <span className="ml-auto flex-none text-micro text-indigo-text">{t('feed.now')}</span>
      )}
    </>
  )
}

/** A tool step in words: the action, then its target in bold. */
function ToolText({ t, row }: { t: TFunction; row: Extract<FeedRow, { kind: 'tool' }> }) {
  // render_view names its angle (4.6), compare_reference its verdict (8.2) in the dictionary's words.
  const target =
    row.angle !== undefined
      ? t(`feed.angles.${row.angle}`)
      : row.verdict !== undefined
        ? t(`feed.verdicts.${row.verdict}`)
        : row.target
  return (
    <>
      {/* A tool without a dictionary action shows its SDK name: data, not a UI text. */}
      {row.action === null
        ? row.name
        : t(
            `feed.tools.${row.action}`,
            row.action === 'duplicate' ? { count: row.count ?? 1 } : {}
          )}
      {target !== undefined && (
        <>
          {' '}
          <b className="font-medium text-text">{target}</b>
        </>
      )}
    </>
  )
}

function ToolIcon({ icon, className }: { icon?: ToolIconName; className: string }): ReactNode {
  if (icon === 'ask') return <AskIcon className={className} />
  if (icon === 'box') return <BoxIcon className={className} />
  if (icon === 'paint') return <PaintIcon className={className} />
  if (icon === 'move') return <MoveIcon className={className} />
  // No mockup icon for other tools: keep the column.
  return <span aria-hidden="true" className="size-4 flex-none" />
}
