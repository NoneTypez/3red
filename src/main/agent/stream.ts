// Streaming input for one agent run (task 1.8a): `interrupt()` works only when the prompt is an
// input stream, so the prompt goes in as one user message and the input stays open until the
// run's result arrives (the CLI would otherwise wait for more input).

import type { Query, SDKMessage, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk'
import type { PromptImage } from '../../shared/image'

/** One agent run: its messages, plus the controls the runner needs to stop it. */
export interface RunQuery extends AsyncIterable<SDKMessage> {
  interrupt(): Promise<unknown>
  close(): void
}

export type OpenQuery = (
  input: AsyncIterable<SDKUserMessage>
) => AsyncIterable<SDKMessage> & Pick<Query, 'interrupt' | 'close'>

/** The run's user message content: the prompt, after the reference image when there is one (8.1). */
export function userContent(
  prompt: string,
  image?: PromptImage
): SDKUserMessage['message']['content'] {
  if (!image) return prompt
  return [
    {
      type: 'image',
      source: {
        type: 'base64',
        media_type: image.mediaType,
        data: Buffer.from(image.bytes).toString('base64')
      }
    },
    { type: 'text', text: prompt }
  ]
}

export function streamingRun(prompt: string, open: OpenQuery, image?: PromptImage): RunQuery {
  let endInput = () => {}
  const inputEnded = new Promise<void>((resolve) => {
    endInput = resolve
  })

  async function* input(): AsyncGenerator<SDKUserMessage> {
    yield {
      type: 'user',
      message: { role: 'user', content: userContent(prompt, image) },
      parent_tool_use_id: null
    }
    await inputEnded
  }

  const query = open(input())
  return {
    async *[Symbol.asyncIterator]() {
      try {
        for await (const message of query) {
          if (message.type === 'result') endInput()
          yield message
        }
      } finally {
        endInput()
      }
    },
    interrupt: () => query.interrupt(),
    close() {
      endInput()
      query.close()
    }
  }
}
