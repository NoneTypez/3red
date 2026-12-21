// Task 5.1: record real Agent SDK messages as test fixtures for the event model.
// Writes src/main/agent/fixtures/<scenario>.jsonl, one SDK message per line, trimmed of private data.
//
// Run outside the sandbox (uses the local Claude Code login):
//   node scripts/record-agent-events.ts <scenario>...
// Only the named fixtures are rewritten; recorded ones are kept as they are.
// Only this script gives the agent the subagent tool, to record task_* messages; the app does not
// (ADR-005). Its scene tools are stand-ins with the app's names: one succeeds, one always refuses.

import { mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  type CanUseTool,
  createSdkMcpServer,
  type Options,
  query,
  type SDKMessage,
  type SDKUserMessage,
  tool
} from '@anthropic-ai/claude-agent-sdk'
import { z } from 'zod'

/** Messages the event model reads; everything else (init, stream events, hooks...) is dropped. */
const KEPT_SYSTEM = new Set(['task_started', 'task_progress', 'task_updated', 'task_notification'])
const KEPT_TYPES = new Set(['assistant', 'user', 'result', 'rate_limit_event'])

/** Account and plan details the tests never read: login expiry, overage settings, scope ids. */
const PRIVATE_KEYS = new Set([
  'credential_expires_at',
  'fast_mode_disabled_reason',
  'overageStatus',
  'overageDisabledReason',
  'isUsingOverage',
  'usageScopes'
])

/** The message as a fixture line, without account details and with the home directory (also dashed, as in temp paths) written as ~; `undefined` drops it. */
export function trimForFixture(message: SDKMessage, home: string): SDKMessage | undefined {
  const kept =
    KEPT_TYPES.has(message.type) ||
    (message.type === 'system' && KEPT_SYSTEM.has((message as { subtype: string }).subtype))
  if (!kept) return undefined
  const text = JSON.stringify(message)
    .replaceAll(home, '~')
    .replaceAll(home.replaceAll('/', '-'), '~')
  return JSON.parse(text, (key, value) => (PRIVATE_KEYS.has(key) ? undefined : value))
}

/** `delayMs`: how long add_primitive works, so a stop can land while a call runs. */
const sceneServer = (delayMs = 0) =>
  createSdkMcpServer({
    name: 'scene',
    version: '0.0.0',
    tools: [
      tool('add_primitive', 'Add a box to the scene', { name: z.string() }, async ({ name }) => {
        await new Promise((resolve) => setTimeout(resolve, delayMs))
        return { content: [{ type: 'text', text: `Added ${name}.` }] }
      }),
      tool('remove_object', 'Remove an object by name', { name: z.string() }, async ({ name }) => ({
        content: [{ type: 'text', text: `No object named ${name}. Nothing changed.` }],
        isError: true
      }))
    ]
  })

// Subagents run in the foreground, as the app's toolPolicy makes them.
const allowScene: CanUseTool = async (toolName, input) =>
  toolName === 'Agent'
    ? { behavior: 'allow', updatedInput: { ...input, run_in_background: false } }
    : toolName.startsWith('mcp__scene__')
      ? { behavior: 'allow', updatedInput: input }
      : { behavior: 'deny', message: `Tool ${toolName} is not allowed in 3red.` }

const env = Object.fromEntries(
  Object.entries(process.env).filter(
    (entry): entry is [string, string] =>
      entry[1] !== undefined && !/^(CLAUDE|ANTHROPIC)/.test(entry[0])
  )
)

const baseOptions = (): Options => ({
  env,
  tools: [],
  mcpServers: { scene: sceneServer() },
  strictMcpConfig: true,
  settingSources: [],
  plugins: [],
  skills: [],
  settings: { autoMemoryEnabled: false },
  canUseTool: allowScene,
  persistSession: false,
  maxTurns: 6
})

async function* oneUserMessage(text: string): AsyncGenerator<SDKUserMessage> {
  yield { type: 'user', message: { role: 'user', content: text }, parent_tool_use_id: null }
}

async function record(name: string, messages: AsyncIterable<SDKMessage>): Promise<void> {
  const lines: string[] = []
  try {
    for await (const message of messages) {
      const trimmed = trimForFixture(message, homedir())
      if (trimmed) lines.push(JSON.stringify(trimmed))
    }
  } catch (error) {
    // After interrupt() the SDK throws once the error result is out; that ends the stopped run.
    if (!name.startsWith('stopped-')) throw error
  }
  const dir = join(import.meta.dirname, '../src/main/agent/fixtures')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, `${name}.jsonl`), `${lines.join('\n')}\n`)
  console.error(`${name}: ${lines.length} messages`)
}

async function stoppedRun(): Promise<AsyncIterable<SDKMessage>> {
  const run = query({
    prompt: oneUserMessage('Write the numbers from 1 to 300, one per line, with no other text.'),
    options: { ...baseOptions(), includePartialMessages: true }
  })
  return (async function* () {
    let interrupted = false
    for await (const message of run) {
      yield message
      if (!interrupted && message.type === 'stream_event') {
        interrupted = true
        await run.interrupt()
      }
    }
  })()
}

/** The agent with the builder subagent; `delayMs` slows the builder's scene tool. */
const builderOptions = (delayMs = 0): Options => ({
  ...baseOptions(),
  mcpServers: { scene: sceneServer(delayMs) },
  tools: ['Agent'],
  agentProgressSummaries: true,
  agents: {
    builder: {
      description: 'Adds objects to the scene',
      prompt: 'Add the requested objects with the scene tools, then reply in one line.',
      tools: ['mcp__scene__add_primitive']
    }
  }
})

/** Task 5.6: the owner stops the run on the builder's second scene call, while the builder works. */
async function stoppedSubagentRun(): Promise<AsyncIterable<SDKMessage>> {
  const run = query({
    prompt: oneUserMessage(
      'Call the builder subagent once and ask it to add five cubes named Box1 to Box5, one call each. Do not call scene tools yourself.'
    ),
    options: builderOptions(1500)
  })
  return (async function* () {
    let builderCalls = 0
    for await (const message of run) {
      yield message
      if (
        message.type === 'assistant' &&
        message.parent_tool_use_id &&
        message.message.content.some((block) => block.type === 'tool_use') &&
        ++builderCalls === 2
      )
        await run.interrupt()
    }
  })()
}

const scenarios: Record<string, () => Promise<AsyncIterable<SDKMessage>>> = {
  'scene-run': async () =>
    query({
      prompt: 'Add a cube named Crate, then remove the object named Ghost. Use the scene tools.',
      options: baseOptions()
    }),
  'subagent-run': async () =>
    query({
      prompt:
        'Use the builder subagent to add a cube named Crate. Do not call scene tools yourself.',
      options: builderOptions()
    }),
  'stopped-run': stoppedRun,
  'stopped-subagent-run': stoppedSubagentRun
}

if (import.meta.main) {
  const names = process.argv.slice(2)
  if (names.length === 0)
    throw new Error(`Name the scenarios to record: ${Object.keys(scenarios).join(', ')}`)
  for (const name of names) {
    const scenario = scenarios[name]
    if (!scenario) throw new Error(`Unknown scenario ${name}`)
    await record(name, await scenario())
  }
}
