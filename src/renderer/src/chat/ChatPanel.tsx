import type { TFunction } from 'i18next'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import { useStore } from 'zustand'
import type { AgentStore } from '../agent/store'

// Temporary greys until the Stage 2 mockup (owner, 2026-12-17). Only the background #1e1f22 was
// agreed; the text, muted and border greys and the 360 px width are assumptions.
const colors = { background: '#1e1f22', text: '#d4d6db', muted: '#8b8e94', border: '#2f3136' }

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
  const buttonStyle = {
    background: colors.border,
    color: colors.text,
    border: 'none',
    borderRadius: 6,
    padding: '6px 12px',
    font: 'inherit'
  }

  return (
    <aside
      style={{
        width: 360,
        display: 'flex',
        flexDirection: 'column',
        background: colors.background,
        color: colors.text,
        borderLeft: `1px solid ${colors.border}`,
        font: '13px/1.5 system-ui, sans-serif'
      }}
    >
      <div role="status" style={{ padding: '8px 12px', color: colors.muted, minHeight: 20 }}>
        {status === 'idle' ? '' : t(statusKeys[status])}
      </div>
      <div ref={feedRef} role="log" style={{ flex: 1, overflowY: 'auto', padding: '0 12px' }}>
        {lines.map((line) => (
          <p
            key={line.id}
            data-kind={line.kind}
            style={{
              margin: '0 0 8px',
              whiteSpace: 'pre-wrap',
              color: line.kind === 'tool' ? colors.muted : colors.text,
              fontFamily: line.kind === 'tool' ? 'ui-monospace, monospace' : undefined,
              fontWeight: line.kind === 'error' ? 600 : undefined
            }}
          >
            {line.text}
          </p>
        ))}
      </div>
      <form
        onSubmit={submit}
        style={{ display: 'flex', gap: 8, padding: 12, borderTop: `1px solid ${colors.border}` }}
      >
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={t('chat.placeholder')}
          aria-label={t('chat.placeholder')}
          style={{
            flex: 1,
            background: colors.border,
            color: colors.text,
            border: 'none',
            borderRadius: 6,
            padding: '6px 8px',
            font: 'inherit'
          }}
        />
        {running ? (
          // Distinct keys: React must swap the node, or a click on Stop that lands just after the run
          // ends would hit a reused node that is already the submit button.
          <button
            key="stop"
            type="button"
            disabled={stopping}
            onClick={() => void store.getState().stop(stopRun)}
            style={buttonStyle}
          >
            {t('chat.stop')}
          </button>
        ) : (
          <button key="send" type="submit" disabled={!draft.trim()} style={buttonStyle}>
            {t('chat.send')}
          </button>
        )}
      </form>
    </aside>
  )
}
