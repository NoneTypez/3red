import { describe, expect, it } from 'vitest'
import type { FeedLine } from '../agent/store'
import { chatBlocks, formatRunTime, optionOfKey, submitsOnEnter } from './blocks'

let id = 0
const line = (kind: FeedLine['kind'], text = '', runMs?: number): FeedLine => ({
  id: id++,
  kind,
  text,
  ...(runMs === undefined ? {} : { runMs })
})

describe('chatBlocks', () => {
  it("places the agent's question after the line it came after, splitting the turn (5.4)", () => {
    const lines = [
      line('user', 'Chest'),
      line('text', 'Building.'),
      line('tool', 'AskUserQuestion')
    ]
    const after = [line('text', 'Padlock added.')]
    const all = [...lines, ...after]
    const kinds = (blocks: ReturnType<typeof chatBlocks>) =>
      blocks.map((block) => (block.kind === 'agent' ? `agent:${block.texts.length}` : block.kind))
    expect(kinds(chatBlocks(all, false, lines[2].id))).toEqual([
      'user',
      'agent:1',
      'question',
      'agent:1'
    ])
    // Still waiting: the card is last; once running again, the typing indicator follows it.
    expect(kinds(chatBlocks(lines, false, lines[2].id))).toEqual(['user', 'agent:1', 'question'])
    expect(kinds(chatBlocks(lines, true, lines[2].id))).toEqual([
      'user',
      'agent:1',
      'question',
      'agent:0'
    ])
    expect(kinds(chatBlocks(all, false))).toEqual(['user', 'agent:2'])
  })

  it("puts the prompt card before the agent's question, after byte-prompt's (6.3)", () => {
    const user = line('user', 'Chest')
    const kinds = (questionFirst: boolean) =>
      chatBlocks([user], false, user.id, user.id, questionFirst).map((block) => block.kind)
    expect(kinds(false)).toEqual(['user', 'prompt', 'question'])
    expect(kinds(true)).toEqual(['user', 'question', 'prompt'])
  })

  it("puts a request's stored prompt right after it, and the reply in its own turn (6.4)", () => {
    const blocks = chatBlocks(
      [{ ...line('user', 'Chest'), prompt: '## Goal\nA chest' }, line('text', 'Built.')],
      false
    )
    expect(blocks.map((block) => block.kind)).toEqual(['user', 'ranPrompt', 'agent'])
    expect(blocks[1]).toMatchObject({ kind: 'ranPrompt', prompt: '## Goal\nA chest' })
  })

  it('is empty for an empty chat that is not running', () => {
    expect(chatBlocks([], false)).toEqual([])
  })

  it('groups an agent turn into one block and leaves tool calls out', () => {
    const blocks = chatBlocks(
      [
        line('user', 'Make a chest'),
        line('text', 'Starting with the base.'),
        line('tool', 'mcp__scene__add_primitive'),
        line('text', 'The chest is ready.'),
        line('user', 'Thanks')
      ],
      false
    )
    expect(blocks.map((block) => block.kind)).toEqual(['user', 'agent', 'user'])
    const agent = blocks[1]
    expect(agent?.kind === 'agent' && agent.texts.map((item) => item.text)).toEqual([
      'Starting with the base.',
      'The chest is ready.'
    ])
    expect(agent?.kind === 'agent' && agent.working).toBe(false)
  })

  it('shows the typing indicator under the last agent turn while running', () => {
    const blocks = chatBlocks([line('user', 'Make a chest'), line('text', 'Starting.')], true)
    expect(blocks.at(-1)).toMatchObject({ kind: 'agent', working: true })
    expect(blocks).toHaveLength(2)
  })

  it('opens an agent turn with only the indicator when the agent has not replied yet', () => {
    const blocks = chatBlocks([line('user', 'Make a chest')], true)
    expect(blocks.at(-1)).toEqual({ kind: 'agent', key: 'working', texts: [], working: true })
  })

  it('keeps system lines with their run time and reason, and keys every block uniquely', () => {
    const blocks = chatBlocks(
      [line('stopped', '', 41_000), line('failed', 'Login expired', 3_000), line('error', 'Boom')],
      false
    )
    expect(blocks).toMatchObject([
      { kind: 'stopped', runMs: 41_000 },
      { kind: 'failed', reason: 'Login expired', runMs: 3_000 },
      { kind: 'error', text: 'Boom' }
    ])
    expect(new Set(blocks.map((block) => block.key)).size).toBe(3)
  })

  it('keeps the limit line with its reset time (5.7)', () => {
    const blocks = chatBlocks([{ ...line('limit', '', 43_000), resetsAt: 1797801000 }], false)
    expect(blocks).toMatchObject([{ kind: 'limit', resetsAt: 1797801000 }])
  })
})

describe('formatRunTime', () => {
  it.each([
    [0, '0:00'],
    [999, '0:00'],
    [41_000, '0:41'],
    [69_500, '1:09'],
    [3_600_000 + 65_000, '1:01:05'],
    [-5, '0:00']
  ])('%i ms reads %s', (ms, text) => {
    expect(formatRunTime(ms)).toBe(text)
  })
})

describe('submitsOnEnter', () => {
  it.each([
    [{ key: 'Enter', shiftKey: false, isComposing: false }, true],
    [{ key: 'Enter', shiftKey: true, isComposing: false }, false],
    [{ key: 'Enter', shiftKey: false, isComposing: true }, false],
    [{ key: 'a', shiftKey: false, isComposing: false }, false]
  ])('%o sends: %s', (press, sends) => {
    expect(submitsOnEnter(press)).toBe(sends)
  })
})

describe('optionOfKey (5.4)', () => {
  const press = (key: string, extra: Partial<Parameters<typeof optionOfKey>[0]> = {}) =>
    optionOfKey({ key, inField: false, modified: false, ...extra })

  it('picks options 1-4 by their number key', () => {
    expect(['1', '2', '3', '4'].map((key) => press(key))).toEqual([0, 1, 2, 3])
  })

  it('ignores other keys, keys typed in a field and keys with a modifier', () => {
    expect(press('5')).toBeNull()
    expect(press('0')).toBeNull()
    expect(press('a')).toBeNull()
    expect(press('2', { inField: true })).toBeNull()
    expect(press('2', { modified: true })).toBeNull()
  })
})
