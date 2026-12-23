// What the chat column shows (task 3.6, mockup B): the owner's bubbles, the agent's replies next to
// its avatar, and system lines. Tool calls are not in the chat; they go to the feed of the right
// panel (3.7).

import type { FeedLine, LineImage } from '../agent/store'

export type ChatBlock =
  | { kind: 'user'; key: string; text: string; image?: LineImage }
  /** One agent turn: its replies in order; `working` adds the typing indicator under them. */
  | { kind: 'agent'; key: string; texts: { key: string; text: string }[]; working: boolean }
  | { kind: 'stopped'; key: string; runMs: number }
  | { kind: 'failed'; key: string; reason: string; runMs: number }
  | { kind: 'error'; key: string; text: string }
  /** The subscription limit refused the run; `resetsAt` in unix seconds (5.7). */
  | { kind: 'limit'; key: string; resetsAt: number }
  /** Where the agent's question card (5.4) or the prompt card (6.2) goes. */
  | { kind: 'question' | 'prompt'; key: string }
  /** A request's confirmed prompt, restored from the conversation (6.4). */
  | { kind: 'ranPrompt'; key: string; prompt: string }

/**
 * Groups feed lines into chat blocks; while `running`, the last agent turn shows it is working.
 * `questionAfter` places the agent's question after that line (null: before every line, undefined:
 * no question), `promptAfter` the prompt card the same way; text after a card starts a new agent turn.
 * `questionFirst`: the question came before the prompt card.
 */
export function chatBlocks(
  lines: readonly FeedLine[],
  running: boolean,
  questionAfter?: number | null,
  promptAfter?: number | null,
  questionFirst = false
): ChatBlock[] {
  const blocks: ChatBlock[] = []
  // The cards still to place, in the order they came: the prompt card is before the agent's
  // question, after byte-prompt's (`questionFirst`, 6.3).
  const order = [
    ['prompt', promptAfter],
    ['question', questionAfter]
  ] as const
  const cards = (questionFirst ? [order[1], order[0]] : [...order]).filter(
    ([, after]) => after !== undefined
  )
  const place = (before: number) => {
    while (cards.length > 0 && (cards[0][1] ?? -Infinity) < before) {
      const [kind] = cards.shift() as (typeof cards)[number]
      blocks.push({ kind, key: kind })
    }
  }
  for (const line of lines) {
    place(line.id)
    const key = `line-${line.id}`
    const last = blocks.at(-1)
    switch (line.kind) {
      case 'user':
        blocks.push({
          kind: 'user',
          key,
          text: line.text,
          ...(line.image ? { image: line.image } : {})
        })
        if (line.prompt !== undefined)
          blocks.push({ kind: 'ranPrompt', key: `${key}-prompt`, prompt: line.prompt })
        break
      case 'text':
        if (last?.kind === 'agent') last.texts.push({ key, text: line.text })
        else blocks.push({ kind: 'agent', key, texts: [{ key, text: line.text }], working: false })
        break
      case 'tool':
      case 'export':
        // Feed-only lines.
        break
      case 'stopped':
        blocks.push({ kind: 'stopped', key, runMs: line.runMs ?? 0 })
        break
      case 'failed':
        blocks.push({ kind: 'failed', key, reason: line.text, runMs: line.runMs ?? 0 })
        break
      case 'error':
        blocks.push({ kind: 'error', key, text: line.text })
        break
      case 'limit':
        blocks.push({ kind: 'limit', key, resetsAt: line.resetsAt ?? 0 })
        break
    }
  }
  place(Infinity)
  if (running) {
    const last = blocks.at(-1)
    if (last?.kind === 'agent') last.working = true
    else blocks.push({ kind: 'agent', key: 'working', texts: [], working: true })
  }
  return blocks
}

/** A run time as the mockup shows it: m:ss, or h:mm:ss from an hour on. */
export function formatRunTime(ms: number): string {
  const total = Math.floor(Math.max(0, ms) / 1000)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = String(total % 60).padStart(2, '0')
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}`
    : `${minutes}:${seconds}`
}

/**
 * Whether a key press in the composer sends the draft: Enter does; Shift+Enter breaks the line, and
 * Enter that confirms an IME composition only ends the composition.
 */
export function submitsOnEnter(key: {
  key: string
  shiftKey: boolean
  isComposing: boolean
}): boolean {
  return key.key === 'Enter' && !key.shiftKey && !key.isComposing
}

/**
 * The option a key press picks on the agent's question card (5.4): keys 1-4, unless typed in a field
 * or with a modifier held; null otherwise.
 */
export function optionOfKey(key: {
  key: string
  inField: boolean
  modified: boolean
}): number | null {
  if (key.inField || key.modified || !/^[1-4]$/.test(key.key)) return null
  return Number(key.key) - 1
}
