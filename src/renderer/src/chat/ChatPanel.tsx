import type { TFunction } from 'i18next'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import { useStore } from 'zustand'
import type { AgentStore } from '../agent/store'

/** Feed line colours by kind: tool calls muted and monospace, errors in the red text variant. */
const lineClasses = {
  text: 'text-text',
  tool: 'font-mono text-text-muted',
  error: 'font-semibold text-red-text'
} as const

/** Send and Stop share the DESIGN.md button shape: 34 px high, 14 px side padding, control radius. */
const buttonClasses = 'h-8.5 rounded-control border-none px-3.5'

const statusKeys = {
  running: 'status.running',
  done: 'status.done',
  error: 'status.error',
  stopped: 'status.stopped'
} as const

/** Right-hand chat column: run status, feed lines, prompt input; Stop replaces Send during a run. */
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
    // Colours, type, radii and spacing are DESIGN.md tokens (styles/app.css). The 360 px width
    // stays an assumption until the layout of 3.2.
    <aside className="flex w-90 flex-col border-l border-hairline bg-ground text-body-small text-text">
      <div role="status" className="min-h-5 px-panel py-sm text-text-muted">
        {status === 'idle' ? '' : t(statusKeys[status])}
      </div>
      <div ref={feedRef} role="log" className="flex-1 overflow-y-auto px-panel">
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
            className={`${buttonClasses} bg-red/12 text-red-text enabled:hover:bg-red/20`}
          >
            {t('chat.stop')}
          </button>
        ) : (
          <button
            key="send"
            type="submit"
            disabled={!draft.trim()}
            className={`${buttonClasses} bg-indigo text-indigo-ink enabled:hover:bg-indigo-hover disabled:bg-transparent disabled:text-text-muted`}
          >
            {t('chat.send')}
          </button>
        )}
      </form>
    </aside>
  )
}
