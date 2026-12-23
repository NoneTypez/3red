import type { SDKMessage, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk'
import { describe, expect, it, vi } from 'vitest'
import { streamingRun } from './stream'

/** A fake query that reads the whole input, then yields the given messages. */
function fakeQuery(messages: SDKMessage[]) {
  const seen: SDKUserMessage[] = []
  let inputEnded = false
  const query = {
    interrupt: vi.fn().mockResolvedValue(undefined),
    close: vi.fn(),
    inputEnded: () => inputEnded,
    seen,
    async *drive(input: AsyncIterable<SDKUserMessage>) {
      const iterator = input[Symbol.asyncIterator]()
      const first = await iterator.next()
      if (!first.done) seen.push(first.value)
      for (const m of messages) yield m
      // The real CLI waits for more input; here the input must end after the result.
      const rest = await iterator.next()
      inputEnded = rest.done === true
    }
  }
  return query
}

const result = { type: 'result', subtype: 'success', is_error: false, result: 'ok' } as SDKMessage

describe('streamingRun', () => {
  it('sends the prompt as one user message and ends the input after the result', async () => {
    const fake = fakeQuery([{ type: 'system' } as SDKMessage, result])
    const run = streamingRun('add a cube', (input) =>
      Object.assign(fake.drive(input), { interrupt: fake.interrupt, close: fake.close })
    )
    const messages: SDKMessage[] = []
    for await (const m of run) messages.push(m)

    expect(fake.seen).toEqual([
      {
        type: 'user',
        message: { role: 'user', content: 'add a cube' },
        parent_tool_use_id: null
      }
    ])
    expect(messages.map((m) => m.type)).toEqual(['system', 'result'])
    expect(fake.inputEnded()).toBe(true)
  })

  it('sends an attached image as a base64 block before the prompt (8.1)', async () => {
    const fake = fakeQuery([result])
    const bytes = Uint8Array.from([0x89, 0x50, 0x4e, 0x47])
    const run = streamingRun(
      'like this',
      (input) => Object.assign(fake.drive(input), { interrupt: fake.interrupt, close: fake.close }),
      { mediaType: 'image/png', bytes }
    )
    for await (const _ of run) {
      // drain
    }
    expect(fake.seen[0]?.message.content).toEqual([
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'iVBORw==' } },
      { type: 'text', text: 'like this' }
    ])
  })

  it('passes interrupt and close through to the query', async () => {
    const fake = fakeQuery([result])
    const run = streamingRun('x', (input) =>
      Object.assign(fake.drive(input), { interrupt: fake.interrupt, close: fake.close })
    )
    await run.interrupt()
    run.close()
    expect(fake.interrupt).toHaveBeenCalledOnce()
    expect(fake.close).toHaveBeenCalledOnce()
  })
})
