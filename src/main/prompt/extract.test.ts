import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { extractPrompt } from './extract'

const FENCE = '````'

describe('extractPrompt', () => {
  it('cuts the four-backtick block and keeps the text after it as assumptions', () => {
    expect(
      extractPrompt(`${FENCE}markdown\n## Goal\nAdd a tree\n${FENCE}\nAssumptions: low-poly.`)
    ).toEqual({
      kind: 'prompt',
      prompt: '## Goal\nAdd a tree',
      assumptions: 'Assumptions: low-poly.'
    })
  })

  it('accepts a fence without a language tag', () => {
    expect(extractPrompt(`${FENCE}\nX\n${FENCE}`)).toEqual({
      kind: 'prompt',
      prompt: 'X',
      assumptions: ''
    })
  })

  it('keeps inner three-backtick blocks', () => {
    const inner = '```ts\nconst a = 1\n```'
    expect(extractPrompt(`${FENCE}\nBefore\n${inner}\nAfter\n${FENCE}`)).toMatchObject({
      kind: 'prompt',
      prompt: `Before\n${inner}\nAfter`
    })
  })

  it('returns noPrompt when there is no four-backtick block', () => {
    expect(extractPrompt('Which style do you want?')).toEqual({
      kind: 'noPrompt',
      text: 'Which style do you want?'
    })
  })
})

describe('extractPrompt on a recorded answer', () => {
  it('parses the byte-prompt answer recorded live (format.live.test.ts)', () => {
    const answer = readFileSync(join(import.meta.dirname, 'fixtures', 'clear-request.txt'), 'utf8')
    const result = extractPrompt(answer)
    if (result.kind !== 'prompt') throw new Error(`expected a prompt, got ${result.kind}`)
    expect(result.prompt).toMatch(/^## Task\n/)
    expect(result.prompt).not.toContain('````')
    expect(result.assumptions).toMatch(/^Assumptions:/)
  })
})
