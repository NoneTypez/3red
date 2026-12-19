import type { TFunction } from 'i18next'
import {
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState
} from 'react'
import { useStore } from 'zustand'
import type { AgentStatus } from '../../../shared/ipc'
import type { AgentStore, FeedLine } from '../agent/store'
import { type ChatBlock, chatBlocks, formatRunTime } from './blocks'
import { Markdown } from './Markdown'

/**
 * Send and Stop share the DESIGN.md button shape (mockup B `.act`): 34 px high, 14 px side
 * padding, control radius, 1 px border, Body 14 px at weight 500, pointer cursor, colour
 * transitions of .15 s.
 */
const buttonClasses =
  'flex h-8.5 flex-none items-center gap-sm rounded-control border px-3.5 text-body font-medium enabled:cursor-pointer transition-colors duration-150 ease-[ease-out] motion-reduce:transition-none'

/** Send: indigo fill and border; disabled is transparent with a hairline border, muted, weight 400. */
const sendClasses =
  'border-indigo bg-indigo text-indigo-ink enabled:hover:bg-indigo-hover disabled:cursor-not-allowed disabled:border-hairline disabled:bg-transparent disabled:font-normal disabled:text-text-muted'

/** Stop: red tint at .12 with a .45 border, red text; hover raises the tint to .2. */
const stopClasses = 'border-red/45 bg-red/12 text-red-text enabled:hover:bg-red/20'

/** System lines (mockup B `.sys`): icon and Body Small text, muted; errors in the red text variant. */
const systemClasses = 'flex items-center gap-row-gap text-body-small tabular-nums'

const statusKeys = {
  idle: 'status.ready',
  running: 'status.running',
  done: 'status.done',
  error: 'status.error',
  stopped: 'status.stopped'
} as const

/**
 * The chat column of mockup B: messages (the owner's bubbles, the agent's markdown replies beside
 * its avatar, system lines), the empty state, and the composer; Stop replaces Send during a run.
 */
export function ChatPanel({
  store,
  t,
  sendPrompt,
  stopRun
}: {
  store: AgentStore
  t: TFunction
  sendPrompt: (text: string) => Promise<void>
  stopRun: () => Promise<void>
}) {
  const status = useStore(store, (state) => state.status)
  const lines = useStore(store, (state) => state.lines)
  const stopping = useStore(store, (state) => state.stopping)
  return (
    <ChatView
      t={t}
      status={status}
      lines={lines}
      stopping={stopping}
      onSend={(text) => void store.getState().send(text, sendPrompt)}
      onStop={() => void store.getState().stop(stopRun)}
    />
  )
}

/** The chat column for a given state; `onSend` gets the trimmed text of a prompt. */
export function ChatView({
  t,
  status,
  lines,
  stopping,
  onSend,
  onStop
}: {
  t: TFunction
  status: AgentStatus
  lines: readonly FeedLine[]
  stopping: boolean
  onSend: (text: string) => void
  onStop: () => void
}) {
  const [draft, setDraft] = useState('')
  const logRef = useRef<HTMLDivElement>(null)

  const running = status === 'running'
  const blocks = chatBlocks(lines, running)

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll on every new line and run change
  useEffect(() => {
    const log = logRef.current
    if (log) log.scrollTop = log.scrollHeight
  }, [lines, running])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const text = draft.trim()
    if (!text || running) return
    setDraft('')
    onSend(text)
  }
  // Enter sends, Shift+Enter breaks the line; Enter that confirms an IME composition does neither.
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
    event.preventDefault()
    event.currentTarget.form?.requestSubmit()
  }

  const placeholder = t(running ? 'chat.replyPlaceholder' : 'chat.placeholder')
  return (
    // Colours, type, radii and spacing are DESIGN.md tokens (styles/app.css).
    <div className="flex min-h-0 flex-1 flex-col text-body text-text">
      {/* The run status is shown in the right panel (3.7); here it is only announced. */}
      <div role="status" className="sr-only">
        {t(statusKeys[status])}
      </div>
      <div
        ref={logRef}
        role="log"
        className="flex flex-1 flex-col gap-lg overflow-y-auto px-chat py-7"
      >
        {blocks.length === 0 ? (
          <div className="m-auto flex max-w-90 flex-col gap-sm text-center text-text-muted">
            <span className="text-empty-title text-text">{t('chat.empty.title')}</span>
            <span>{t('chat.empty.hint')}</span>
          </div>
        ) : (
          blocks.map((block) => <Block key={block.key} block={block} t={t} />)
        )}
      </div>
      <form
        onSubmit={submit}
        className="mx-chat mb-xl rounded-composer border border-hairline bg-surface pt-3.5 pr-3.5 pb-2.5 pl-4"
      >
        <textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          aria-label={placeholder}
          className="block h-11 w-full resize-none bg-transparent text-text outline-none placeholder:text-text-muted"
        />
        <div className="flex items-center justify-between gap-3">
          <span className="text-label font-normal text-text-muted">
            {t(running ? 'chat.runningHint' : 'chat.enterHint')}
          </span>
          {running ? (
            // Distinct keys: React must swap the node, or a click on Stop that lands just after the
            // run ends would hit a reused node that is already the submit button.
            <button
              key="stop"
              type="button"
              disabled={stopping}
              onClick={onStop}
              className={`${buttonClasses} ${stopClasses}`}
            >
              {/* DESIGN.md: a 10 px red square with a 2 px radius before the label. */}
              <span aria-hidden="true" className="size-2.5 rounded-[2px] bg-red" />
              {t('chat.stop')}
            </button>
          ) : (
            <button
              key="send"
              type="submit"
              disabled={!draft.trim()}
              className={`${buttonClasses} ${sendClasses}`}
            >
              {t('chat.send')}
            </button>
          )}
        </div>
      </form>
    </div>
  )
}

/** One chat block as mockup B draws it. */
export function Block({ block, t }: { block: ChatBlock; t: TFunction }) {
  switch (block.kind) {
    case 'user':
      // The owner's message: plain text, right-aligned bubble at most 75% wide.
      return (
        <p
          data-kind="user"
          className="max-w-3/4 self-end whitespace-pre-wrap break-words rounded-bubble bg-surface px-3.5 py-2.5"
        >
          {block.text}
        </p>
      )
    case 'agent':
      return (
        <div className="flex gap-3">
          {/* Muted, not indigo: the avatar is not live (DESIGN.md Live Indigo Rule; owner, 3.6). */}
          <div className="grid size-7 flex-none place-items-center rounded-row border border-hairline bg-surface-raised text-text-muted">
            <Icon>
              <path d="M8 2v3M8 11v3M2 8h3M11 8h3M4 4l2 2M10 10l2 2M12 4l-2 2M6 10l-2 2" />
            </Icon>
          </div>
          <div className="flex min-w-0 flex-col gap-row-gap">
            {block.texts.map((item) => (
              <div key={item.key} data-kind="text">
                <Markdown text={item.text} />
              </div>
            ))}
            {block.working && (
              <div className="flex items-center gap-sm text-body-small text-text-muted">
                {/* The typing dot is live: indigo by the Live Indigo Rule. */}
                <span aria-hidden="true" className="size-1.5 flex-none rounded-full bg-indigo" />
                {t('chat.working')}
              </div>
            )}
          </div>
        </div>
      )
    case 'stopped':
      return (
        <p data-kind="stopped" className={`${systemClasses} text-text-muted`}>
          <Icon>
            <rect x="4" y="4" width="8" height="8" rx="1.5" />
          </Icon>
          <span>{t('chat.stoppedAt', { time: formatRunTime(block.runMs) })}</span>
        </p>
      )
    case 'failed':
      return (
        <p data-kind="failed" className={`${systemClasses} text-red-text`}>
          <AlertIcon />
          <span>
            {t('chat.failedAt', {
              time: formatRunTime(block.runMs),
              // Main reports errors as text for now; they get dictionary reasons in a later task.
              // The text ends with its own full stop; the sentence adds one after the reason.
              reason: block.reason.replace(/[\s.]+$/, '') || t('status.error')
            })}
          </span>
        </p>
      )
    case 'error':
      return (
        <p data-kind="error" className={`${systemClasses} text-red-text`}>
          <AlertIcon />
          <span className="whitespace-pre-wrap break-words">{block.text}</span>
        </p>
      )
  }
}

/** A mockup B line icon: 16 px, stroke 1.6, round caps and joins. */
function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      className="size-4 flex-none fill-none stroke-current stroke-[1.6] [stroke-linecap:round] [stroke-linejoin:round]"
    >
      {children}
    </svg>
  )
}

function AlertIcon() {
  return (
    <Icon>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 5v3.5M8 11v.01" />
    </Icon>
  )
}
