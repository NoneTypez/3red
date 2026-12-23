import type { TFunction } from 'i18next'
import {
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState
} from 'react'
import { useStore } from 'zustand'
import type { PromptImage } from '../../../shared/image'
import { type AgentStatus, busy } from '../../../shared/ipc'
import type {
  AgentStore,
  FeedLine,
  LineImage,
  PromptCardState,
  QuestionState,
  SendAnswer,
  SendConfirm
} from '../agent/store'
import { recheckDelay, resetClockOf } from '../panel/limit'
import { AlertIcon, ClockIcon, CloseIcon, Icon } from '../ui/Icon'
import { firstFile, readAttachment } from './attach'
import { type ChatBlock, chatBlocks, formatRunTime, optionOfKey, submitsOnEnter } from './blocks'
import { Markdown } from './Markdown'
import { PromptCard, PromptCardView } from './PromptCard'
import { QuestionCard } from './QuestionCard'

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
  waiting: 'status.waiting',
  done: 'status.done',
  error: 'status.error',
  stopped: 'status.stopped',
  limit: 'status.limitReached',
  formatting: 'status.preparing',
  confirm: 'status.confirm'
} as const satisfies Record<AgentStatus, string>

/**
 * The chat column of mockup B: messages (the owner's bubbles, the agent's markdown replies beside
 * its avatar, system lines), the empty state, and the composer; Stop replaces Send during a run.
 */
export function ChatPanel({
  store,
  t,
  sendPrompt,
  stopRun,
  sendAnswer,
  confirmPrompt,
  loadImage
}: {
  store: AgentStore
  t: TFunction
  sendPrompt: (text: string, image?: PromptImage) => Promise<void>
  stopRun: () => Promise<void>
  sendAnswer: SendAnswer
  confirmPrompt: SendConfirm
  loadImage: LoadImage
}) {
  const status = useStore(store, (state) => state.status)
  const lines = useStore(store, (state) => state.lines)
  const stopping = useStore(store, (state) => state.stopping)
  const question = useStore(store, (state) => state.question)
  const promptCard = useStore(store, (state) => state.promptCard)
  const closedUntil = useStore(store, (state) => state.closedUntil)
  const opensAt = useOpensAt(closedUntil)
  return (
    <ChatView
      t={t}
      status={status}
      lines={lines}
      stopping={stopping}
      question={question}
      promptCard={promptCard}
      opensAt={opensAt}
      onSend={(text, image) => void store.getState().send(text, sendPrompt, image)}
      onRefuseImage={() => store.getState().addError(t('chat.imageRefused'))}
      loadImage={loadImage}
      onStop={() => void store.getState().stop(stopRun)}
      onPick={(option) => store.getState().pick(option, sendAnswer)}
      onAnswerText={(text) => store.getState().answerText(text, sendAnswer)}
      onSubmitPicks={() => store.getState().submitPicks(sendAnswer)}
      onConfirmPrompt={(text) => void store.getState().confirmPrompt(text, confirmPrompt)}
    />
  )
}

/** `closedUntil` while it is ahead, else undefined: input opens by itself at the reset (5.7). */
function useOpensAt(closedUntil: number | null): number | undefined {
  const [tick, rerender] = useState(0)
  // One clock read per render: the timer and the closed state never disagree.
  const delay = recheckDelay(closedUntil, Date.now())
  // biome-ignore lint/correctness/useExhaustiveDependencies: `tick` re-arms the timer after each check; `delay` is this render's
  useEffect(() => {
    if (delay === null) return
    const timer = setTimeout(() => rerender((n) => n + 1), delay)
    return () => clearTimeout(timer)
  }, [closedUntil, tick])
  return delay === null ? undefined : (closedUntil as number)
}

/** Reads a stored reference image of the open chat (8.1). */
export type LoadImage = (file: string) => Promise<Uint8Array>

/** The chat column for a given state; `onSend` gets the trimmed text of a prompt. */
export function ChatView({
  t,
  status,
  lines,
  stopping,
  question = null,
  promptCard = null,
  opensAt,
  onSend,
  onStop,
  onPick = () => {},
  onAnswerText = () => {},
  onSubmitPicks = () => {},
  onConfirmPrompt = () => {},
  onRefuseImage = () => {},
  loadImage
}: {
  t: TFunction
  status: AgentStatus
  lines: readonly FeedLine[]
  stopping: boolean
  /** The agent's question (5.4); answered while the status is `waiting`. */
  question?: QuestionState | null
  /** The formatted prompt of the last request (6.2); confirmed while the status is `confirm`. */
  promptCard?: PromptCardState | null
  /** The limit refused the last run: input is closed until this time, in unix seconds (5.7). */
  opensAt?: number
  /** The request's text, with the attached reference image if any (8.1). */
  onSend: (text: string, image?: PromptImage) => void
  onStop: () => void
  onPick?: (option: number) => void
  onAnswerText?: (text: string) => void
  onSubmitPicks?: () => void
  onConfirmPrompt?: (text: string) => void
  /** A dropped or pasted file is not an image the agent can take (8.1). */
  onRefuseImage?: () => void
  loadImage?: LoadImage
}) {
  const [draft, setDraft] = useState('')
  // The reference image to send with the next request (8.1) and its preview URL; one at a time.
  const [attached, setAttached] = useState<{ image: PromptImage; url: string } | null>(null)
  const [dragging, setDragging] = useState(false)
  const attachTurn = useRef(0)
  const logRef = useRef<HTMLDivElement>(null)

  // A request being formatted or confirmed counts as a run: Stop cancels it (6.2).
  const running = busy(status)
  const formatting = status === 'formatting'
  // While the agent waits for an answer or a confirm it is not working: no typing indicator.
  const blocks = chatBlocks(
    lines,
    status === 'running' || formatting,
    question?.afterLine,
    promptCard?.afterLine,
    question?.beforePrompt
  )
  const asking = status === 'waiting' && question !== null && !question.answered
  const asked = asking ? question.questions[question.index] : undefined

  // Keys 1-4 pick an option while the card waits, except when typed in a field.
  useEffect(() => {
    if (!asking) return
    const onKey = (event: globalThis.KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const option = optionOfKey({
        key: event.key,
        inField: target?.closest('input, textarea, [contenteditable="true"]') != null,
        modified: event.altKey || event.ctrlKey || event.metaKey
      })
      if (option === null) return
      event.preventDefault()
      onPick(option)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [asking, onPick])

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll on every new line and run change
  useEffect(() => {
    const log = logRef.current
    if (log) log.scrollTop = log.scrollHeight
  }, [lines, running, question, promptCard])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const text = draft.trim()
    if (asking) {
      // Typed text answers the question; Enter on an empty composer sends a multi-choice pick.
      if (text) {
        setDraft('')
        onAnswerText(text)
      } else if (asked?.multiSelect) onSubmitPicks()
      return
    }
    if (!text || running || closed) return
    setDraft('')
    detach()
    onSend(text, attached?.image)
  }
  const detach = () => {
    // A read still in progress must not attach after Send or remove.
    attachTurn.current++
    if (attached) URL.revokeObjectURL(attached.url)
    setAttached(null)
  }
  const attach = async (file: File | undefined) => {
    if (!file || closed) return
    // Only the latest drop or paste counts: an earlier, slower read must not win.
    const turn = ++attachTurn.current
    const image = await readAttachment(file)
    if (turn !== attachTurn.current) return
    if (!image) return onRefuseImage()
    // A second image replaces the first.
    const url = URL.createObjectURL(file)
    setAttached((previous) => {
      if (previous) URL.revokeObjectURL(previous.url)
      return { image, url }
    })
  }
  const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes('Files')
  const onDragOver = (event: DragEvent) => {
    if (!hasFiles(event)) return
    // Without this the drop would open the file in the window.
    event.preventDefault()
    setDragging(true)
  }
  const onDrop = (event: DragEvent) => {
    if (!hasFiles(event)) return
    event.preventDefault()
    setDragging(false)
    void attach(firstFile(event.dataTransfer))
  }
  const onPaste = (event: ClipboardEvent) => {
    const file = firstFile(event.clipboardData)
    if (!file) return
    event.preventDefault()
    void attach(file)
  }
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const { key, shiftKey } = event
    if (!submitsOnEnter({ key, shiftKey, isComposing: event.nativeEvent.isComposing })) return
    event.preventDefault()
    event.currentTarget.form?.requestSubmit()
  }

  const closed = opensAt !== undefined && !running
  const placeholder = t(
    closed ? 'chat.closedPlaceholder' : running ? 'chat.replyPlaceholder' : 'chat.placeholder'
  )
  const hint = closed
    ? t('chat.opensAt', { time: resetClockOf(opensAt, Date.now()) })
    : t(
        asking
          ? 'chat.waitingHint'
          : formatting
            ? 'chat.preparingHint'
            : status === 'confirm'
              ? 'chat.confirmHint'
              : running
                ? 'chat.runningHint'
                : 'chat.enterHint'
      )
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
          blocks.map((block) =>
            block.kind === 'question' && question ? (
              <QuestionCard
                key={block.key}
                question={question}
                waiting={status === 'waiting'}
                onPick={onPick}
              />
            ) : block.kind === 'prompt' && promptCard ? (
              <AgentRow key={block.key}>
                <PromptCard
                  t={t}
                  prompt={promptCard.prompt}
                  assumptions={promptCard.assumptions}
                  confirmed={promptCard.confirmed}
                  onConfirm={onConfirmPrompt}
                />
              </AgentRow>
            ) : (
              <Block
                key={block.key}
                block={block}
                t={t}
                working={t(formatting ? 'chat.preparing' : 'chat.working')}
                loadImage={loadImage}
              />
            )
          )
        )}
      </div>
      <form
        onSubmit={submit}
        onDragOver={onDragOver}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        data-dragging={dragging || undefined}
        // Closed (mockup B `.compose.closed`): no fill, a dashed hairline border. An image dragged
        // over it is a live target: indigo border (8.1).
        className={`mx-chat mb-xl rounded-composer border pt-3.5 pr-3.5 pb-2.5 pl-4 transition-colors duration-150 ease-[ease-out] motion-reduce:transition-none ${
          dragging && !closed ? 'border-indigo' : 'border-hairline'
        } ${closed ? 'border-dashed bg-transparent' : 'bg-surface'}`}
      >
        {attached && !closed && (
          <div className="relative mb-2.5 w-fit">
            <img
              src={attached.url}
              alt={t('chat.imageAlt')}
              className="block size-14 rounded-row border border-hairline object-cover"
            />
            <button
              type="button"
              onClick={detach}
              aria-label={t('chat.removeImage')}
              title={t('chat.removeImage')}
              className="absolute -top-1.5 -right-1.5 grid size-5 cursor-pointer place-items-center rounded-tag border border-hairline bg-surface-raised text-text-muted transition-colors duration-150 ease-[ease-out] hover:text-text motion-reduce:transition-none"
            >
              <CloseIcon />
            </button>
          </div>
        )}
        <textarea
          onPaste={onPaste}
          readOnly={closed}
          value={closed ? '' : draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          aria-label={placeholder}
          className="block h-11 w-full resize-none bg-transparent text-text outline-none placeholder:text-text-muted"
        />
        <div className="flex items-center justify-between gap-3">
          <span className="text-label font-normal text-text-muted tabular-nums">{hint}</span>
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
              disabled={closed || !draft.trim()}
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

/**
 * A request's reference image (8.1), at most 240 px wide: from its blob URL, or loaded from main by
 * file name; `chat.imageMissing` when that fails.
 */
function ReferenceImage({ image, t, load }: { image: LineImage; t: TFunction; load?: LoadImage }) {
  const [loaded, setLoaded] = useState<string | null | undefined>(undefined)
  const file = 'file' in image ? image.file : null
  const mediaType = 'file' in image ? image.mediaType : undefined
  useEffect(() => {
    if (file === null) return
    if (!load) return setLoaded(null)
    let url: string | undefined
    let live = true
    load(file).then(
      (bytes) => {
        if (!live) return
        url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mediaType }))
        setLoaded(url)
      },
      () => live && setLoaded(null)
    )
    return () => {
      live = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [file, mediaType, load])
  const src = 'url' in image ? image.url : loaded
  if (src === null)
    return (
      <span data-image-missing className="text-body-small text-text-muted">
        {t('chat.imageMissing')}
      </span>
    )
  if (src === undefined) return null
  return (
    <img
      src={src}
      alt={t('chat.imageAlt')}
      className="block max-h-60 max-w-60 rounded-bubble border border-hairline object-contain"
    />
  )
}

/** The agent's avatar beside its turn (mockup B `.bot`). */
function AgentRow({ children }: { children: ReactNode }) {
  return (
    <div className="flex gap-3">
      {/* Muted, not indigo: the avatar is not live (DESIGN.md Live Indigo Rule; owner, 3.6). */}
      <div className="grid size-7 flex-none place-items-center rounded-row border border-hairline bg-surface-raised text-text-muted">
        <Icon>
          <path d="M8 2v3M8 11v3M2 8h3M11 8h3M4 4l2 2M10 10l2 2M12 4l-2 2M6 10l-2 2" />
        </Icon>
      </div>
      {children}
    </div>
  )
}

/** One chat block as mockup B draws it; `working` is the typing line's text. */
export function Block({
  block,
  t,
  working = t('chat.working'),
  loadImage
}: {
  block: ChatBlock
  t: TFunction
  working?: string
  loadImage?: LoadImage
}) {
  switch (block.kind) {
    case 'question':
    case 'prompt':
      // ChatView draws the cards itself: they need the store's state and actions.
      return null
    case 'ranPrompt':
      // A past request's prompt (6.4): the confirmed card, without its assumptions.
      return (
        <AgentRow>
          <PromptCardView
            t={t}
            prompt={block.prompt}
            assumptions=""
            confirmed
            draft={null}
            onDraft={() => {}}
            onConfirm={() => {}}
          />
        </AgentRow>
      )
    case 'user': {
      // The owner's message: plain text, right-aligned bubble at most 75% wide.
      const bubble = (
        <p
          data-kind="user"
          className="max-w-3/4 self-end whitespace-pre-wrap break-words rounded-bubble bg-surface px-3.5 py-2.5"
        >
          {block.text}
        </p>
      )
      if (!block.image) return bubble
      // Its reference image (8.1) sits above the bubble.
      return (
        <div className="flex flex-col items-end gap-sm">
          <ReferenceImage image={block.image} t={t} load={loadImage} />
          {bubble}
        </div>
      )
    }
    case 'agent':
      return (
        <AgentRow>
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
                {working}
              </div>
            )}
          </div>
        </AgentRow>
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
    case 'limit':
      return (
        <p data-kind="limit" className={`${systemClasses} text-red-text`}>
          <ClockIcon />
          <span>{t('chat.limitReached', { time: resetClockOf(block.resetsAt, Date.now()) })}</span>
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
