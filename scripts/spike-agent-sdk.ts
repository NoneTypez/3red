// Spike for task 1.1: run the Claude Agent SDK the way the Electron main process will,
// with the local Claude Code login and no API key. Logs every SDK message as a JSON line.
//
// Run: node scripts/spike-agent-sdk.ts > spike.jsonl
// Part 1 sends one prompt. Part 2 uses streaming input mode and calls interrupt().
// The agent gets no tools and every permission request is denied (ADR-005).

import {
  type CanUseTool,
  type Options,
  query,
  type SDKMessage,
  type SDKUserMessage
} from '@anthropic-ai/claude-agent-sdk'

export const denyAllTools: CanUseTool = async (toolName) => ({
  behavior: 'deny',
  message: `Tool ${toolName} is not allowed in 3red.`
})

export const spikeOptions: Options = {
  tools: [],
  canUseTool: denyAllTools,
  settingSources: [],
  persistSession: false,
  maxTurns: 1
}

function log(part: string, message: SDKMessage | { type: 'spike'; note: string }): void {
  process.stdout.write(`${JSON.stringify({ part, at: new Date().toISOString(), message })}\n`)
}

async function singlePrompt(): Promise<void> {
  const run = query({ prompt: 'Reply with exactly: spike ok', options: spikeOptions })
  for await (const message of run) log('single', message)
}

async function* oneUserMessage(text: string): AsyncGenerator<SDKUserMessage> {
  yield { type: 'user', message: { role: 'user', content: text }, parent_tool_use_id: null }
}

async function interruptedRun(): Promise<void> {
  const run = query({
    prompt: oneUserMessage('Write the numbers from 1 to 300, one per line, with no other text.'),
    options: { ...spikeOptions, includePartialMessages: true }
  })
  let interrupted = false
  try {
    for await (const message of run) {
      log('interrupt', message)
      if (!interrupted && message.type === 'stream_event') {
        interrupted = true
        log('interrupt', { type: 'spike', note: 'calling interrupt()' })
        log('interrupt', {
          type: 'spike',
          note: `interrupt() returned ${JSON.stringify(await run.interrupt())}`
        })
      }
    }
  } catch (error) {
    // After interrupt() the SDK yields an error result and then throws; that is the expected end.
    if (!interrupted) throw error
    log('interrupt', { type: 'spike', note: `query threw after interrupt: ${String(error)}` })
  }
}

if (import.meta.main) {
  await singlePrompt()
  await interruptedRun()
}
