// Spike for task 1.2: run the byte-prompt skill through the Claude Agent SDK (ADR-007).
// Logs every SDK message and every permission request as a JSON line.
//
// Run: node scripts/spike-byte-prompt.ts <plugin-dir> [request] > spike.jsonl
// <plugin-dir> is a local plugin folder with skills/byte-prompt/SKILL.md inside.
// Only the byte-prompt skill may run; the skill's questions are answered with their first
// option, the way the app's card will answer them; every other tool is denied (ADR-005).

import { type CanUseTool, type Options, query } from '@anthropic-ai/claude-agent-sdk'

const SKILL = 'byte-prompt'

type Question = { question: string; options: Array<{ label: string }> }

function namesSkill(input: Record<string, unknown>): boolean {
  return Object.values(input).some(
    (value) => typeof value === 'string' && (value === SKILL || value.endsWith(`:${SKILL}`))
  )
}

export function answerWithFirstOption(input: Record<string, unknown>): Record<string, unknown> {
  const questions = Array.isArray(input.questions) ? (input.questions as Question[]) : []
  const answers = Object.fromEntries(
    questions.map((q) => [q.question, q.options[0]?.label ?? '[No preference]'])
  )
  return { ...input, answers }
}

export const bytePromptOnly: CanUseTool = async (toolName, input) => {
  if (toolName === 'Skill' && namesSkill(input)) return { behavior: 'allow' }
  if (toolName === 'AskUserQuestion') {
    return { behavior: 'allow', updatedInput: answerWithFirstOption(input) }
  }
  return { behavior: 'deny', message: `Tool ${toolName} is not allowed in 3red.` }
}

export function spikeOptions(pluginDir: string): Options {
  return {
    tools: ['Skill', 'AskUserQuestion'],
    canUseTool: bytePromptOnly,
    settingSources: [],
    plugins: [{ type: 'local', path: pluginDir, skipMcpDiscovery: true }],
    persistSession: false,
    maxTurns: 8
  }
}

function log(entry: Record<string, unknown>): void {
  process.stdout.write(`${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`)
}

const REQUEST =
  'Use the byte-prompt skill to turn this raw request into a prompt for the 3red scene agent: ' +
  'add a low-poly pine tree and a couple of rocks next to it'

if (import.meta.main) {
  const pluginDir = process.argv[2]
  if (!pluginDir) throw new Error('Usage: node scripts/spike-byte-prompt.ts <plugin-dir>')
  const options = spikeOptions(pluginDir)
  const run = query({
    prompt: process.argv[3] ?? REQUEST,
    options: {
      ...options,
      canUseTool: async (toolName, input, context) => {
        const decision = await bytePromptOnly(toolName, input, context)
        log({ permission: { toolName, input, decision } })
        return decision
      }
    }
  })
  for await (const message of run) log({ message })
}
