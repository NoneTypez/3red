// Task 6.1: formats the owner's raw request with the byte-prompt skill (ADR-007) in a separate SDK run
// whose only tool is Skill. The skill reaches the run as a local plugin, never through the owner's
// user settings, which would also load their hooks (spike 1.2).

import { existsSync } from 'node:fs'
import { access, mkdir, readFile, symlink } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { type Options, query, type SDKMessage } from '@anthropic-ai/claude-agent-sdk'
import { agentEnv } from '../agent/options'
import { type AskOwner, toolPolicy } from '../agent/permissions'
import { extractPrompt, type Formatted } from './extract'
import { promptSystemPrompt } from './system-prompt'

const PLUGIN = 'prompt-plugin'
/** A plugin's skill is named `<plugin folder>:<skill>`. */
export const PROMPT_SKILL = `${PLUGIN}:byte-prompt`
/** Where the owner keeps the byte-prompt skill; it is not bundled with the app. */
export const PROMPT_SKILL_DIR = join(homedir(), '.claude', 'skills', 'byte-prompt')

/** Both files the formatting reads; without them a request skips the prompt card (ADR-013). */
export function hasPromptSkill(skillDir = PROMPT_SKILL_DIR): boolean {
  return (
    existsSync(join(skillDir, 'SKILL.md')) &&
    existsSync(join(skillDir, 'references', 'prompt-template.md'))
  )
}

export type FormatResult = Formatted | { kind: 'error'; message: string }
export type PromptQuery = (args: { prompt: string; options: Options }) => AsyncIterable<SDKMessage>

export function promptOptions({
  pluginDir,
  template,
  env,
  ask
}: {
  pluginDir: string
  template: string
  env: Record<string, string>
  /** byte-prompt's questions to the owner (6.3); without it every tool call is denied. */
  ask?: AskOwner
}): Options {
  const policy = ask && toolPolicy({ ask })
  return {
    env,
    systemPrompt: promptSystemPrompt(template),
    tools: ['Skill', 'AskUserQuestion'],
    // The SDK allows Skill without asking canUseTool, so this list is what limits the skills.
    skills: [PROMPT_SKILL],
    plugins: [{ type: 'local', path: pluginDir, skipMcpDiscovery: true }],
    strictMcpConfig: true,
    mcpServers: {},
    settingSources: [],
    settings: { autoMemoryEnabled: false },
    permissionMode: 'default',
    canUseTool: async (toolName, input, options) =>
      policy && toolName === 'AskUserQuestion'
        ? policy(toolName, input, options)
        : { behavior: 'deny', message: `Tool ${toolName} is not allowed here.` },
    persistSession: false
  }
}

/** `<root>/prompt-plugin` with `skills/byte-prompt` linked to the owner's skill. */
export async function ensurePlugin(root: string, skillDir: string): Promise<string> {
  try {
    await access(join(skillDir, 'SKILL.md'))
  } catch {
    throw new Error(`byte-prompt skill not found at ${skillDir}`)
  }
  const plugin = join(root, PLUGIN)
  await mkdir(join(plugin, 'skills'), { recursive: true })
  try {
    await symlink(skillDir, join(plugin, 'skills', 'byte-prompt'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
  }
  return plugin
}

const CANCELLED: FormatResult = { kind: 'error', message: 'The formatting was cancelled.' }

/** Never rejects: every failure comes back as `{ kind: 'error' }`; an abort of `signal` too (6.2). */
export async function formatPrompt(
  raw: string,
  deps: {
    root: string
    skillDir?: string
    query?: PromptQuery
    env?: Record<string, string>
    signal?: AbortSignal
    ask?: AskOwner
    /** The `claude` binary; undefined lets the SDK find it (7.3). */
    executable?: string
  }
): Promise<FormatResult> {
  const {
    root,
    skillDir = PROMPT_SKILL_DIR,
    query: run = query,
    env = agentEnv(process.env),
    signal,
    ask,
    executable
  } = deps
  // The SDK ends the run when its own controller aborts; the caller's signal drives it.
  const abortController = new AbortController()
  const onAbort = () => abortController.abort()
  signal?.addEventListener('abort', onAbort, { once: true })
  try {
    const pluginDir = await ensurePlugin(root, skillDir)
    const template = await readFile(join(skillDir, 'references', 'prompt-template.md'), 'utf8')
    if (signal?.aborted) return CANCELLED
    for await (const message of run({
      prompt: raw,
      options: {
        ...promptOptions({ pluginDir, template, env, ask }),
        pathToClaudeCodeExecutable: executable,
        abortController
      }
    })) {
      if (signal?.aborted) return CANCELLED
      if (message.type !== 'result') continue
      // A success result can still be an error, e.g. "Not logged in" (as in agent/events.ts).
      if (message.subtype === 'success' && !message.is_error) return extractPrompt(message.result)
      const text = message.subtype === 'success' ? message.result : message.errors.join('\n')
      return { kind: 'error', message: text || `The formatting run failed: ${message.subtype}` }
    }
    if (signal?.aborted) return CANCELLED
    return { kind: 'error', message: 'The formatting run ended without a result.' }
  } catch (error) {
    if (signal?.aborted) return CANCELLED
    return { kind: 'error', message: error instanceof Error ? error.message : String(error) }
  } finally {
    signal?.removeEventListener('abort', onAbort)
  }
}
