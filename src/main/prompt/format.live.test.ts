// Task 6.1 live check: a real byte-prompt run through the local Claude Code login. Skipped unless
// THREERED_LIVE=1; run outside the sandbox. Rewrites fixtures/clear-request.txt with the raw answer.

import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { query } from '@anthropic-ai/claude-agent-sdk'
import { describe, expect, it } from 'vitest'
import { formatPrompt, PROMPT_SKILL, type PromptQuery } from './format'

describe.skipIf(!process.env.THREERED_LIVE)('formatPrompt live', () => {
  it('formats a clear request', { timeout: 180_000 }, async () => {
    const root = await mkdtemp(join(tmpdir(), '3red-prompt-live-'))
    let answer = ''
    const skillCalls: unknown[] = []
    const recording: PromptQuery = async function* (args) {
      for await (const message of query(args)) {
        if (message.type === 'result' && message.subtype === 'success') answer = message.result
        if (message.type === 'assistant')
          for (const block of message.message.content)
            if (block.type === 'tool_use' && block.name === 'Skill') skillCalls.push(block.input)
        yield message
      }
    }
    try {
      const result = await formatPrompt(
        'add a low-poly pine tree and a couple of rocks next to it',
        { root, query: recording }
      )
      await writeFile(
        join(import.meta.dirname, 'fixtures', 'clear-request.txt'),
        answer.replaceAll(homedir(), '~')
      )
      console.log(JSON.stringify(result, null, 2))
      expect(result.kind).toBe('prompt')
      expect(skillCalls).toEqual([expect.objectContaining({ skill: PROMPT_SKILL })])
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})
