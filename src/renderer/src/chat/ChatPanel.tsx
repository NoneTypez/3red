import type { TFunction } from 'i18next'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import { useStore } from 'zustand'
import type { AgentStore } from '../agent/store'

/** Feed line colours by kind: tool calls muted, errors in the red text variant (DESIGN.md: no mono). */
const lineClasses = {
  /** The owner's message: the mockup B user bubble, right-aligned, at most 75% wide. */
  user: 'max-w-3/4 self-end rounded-bubble bg-surface px-3.5 py-2.5 text-text',
  text: 'text-text',
  tool: 'text-text-muted',
  error: 'font-semibold text-red-text'
} as const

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

const statusKeys = {
  running: 'status.running',
  done: 'status.done',
  error: 'status.error',
  stopped: 'status.stopped'
} as const

/** Chat column content: run status, feed lines, prompt input; Stop replaces Send during a run. */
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
  const [draft, setDraft] = useState('')
  const feedRef = useRef<HTMLDivElement>(null)

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll on every new line
  useEffect(() => {
    const feed = feedRef.current
    if (feed) feed.scrollTop = feed.scrollHeight
  }, [lines])

  const running = status === 'running'
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const text = draft.trim()
    if (!text || running) return
    setDraft('')
    void store.getState().send(text, sendPrompt)
  }
  return (
    // Colours, type, radii and spacing are DESIGN.md tokens (styles/app.css). Fills the chat
    // column of AppLayout; the mockup B chat itself comes in 3.6.
    <div className="flex min-h-0 flex-1 flex-col text-body-small text-text">
      <div role="status" className="min-h-5 px-panel py-sm text-text-muted">
        {status === 'idle' ? '' : t(statusKeys[status])}
      </div>
      <div ref={feedRef} role="log" className="flex flex-1 flex-col overflow-y-auto px-panel">
        {lines.map((line) => (
          <p
            key={line.id}
            data-kind={line.kind}
            className={`mb-sm whitespace-pre-wrap ${lineClasses[line.kind]}`}
          >
            {line.text}
          </p>
        ))}
      </div>
      <form onSubmit={submit} className="flex gap-sm border-t border-hairline p-panel">
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={t('chat.placeholder')}
          aria-label={t('chat.placeholder')}
          className="flex-1 rounded-control border-none bg-surface px-sm text-text placeholder:text-text-muted"
        />
        {running ? (
          // Distinct keys: React must swap the node, or a click on Stop that lands just after the run
          // ends would hit a reused node that is already the submit button.
          <button
            key="stop"
            type="button"
            disabled={stopping}
            onClick={() => void store.getState().stop(stopRun)}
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
      </form>
    </div>
  )
}
