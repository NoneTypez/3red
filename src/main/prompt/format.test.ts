import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { texturePatterns } from '../../shared/scene'
import { SCENE_TOOL_NAMES } from '../agent/permissions'
import {
  ensurePlugin,
  formatPrompt,
  hasPromptSkill,
  PROMPT_SKILL,
  type PromptQuery,
  promptOptions
} from './format'
import { promptSystemPrompt } from './system-prompt'

const context = {
  signal: new AbortController().signal,
  toolUseID: 'toolu_test',
  requestId: 'req_test'
}

const questions = [
  {
    question: 'What should the asset be?',
    header: 'Asset',
    options: [
      { label: 'Chest', description: 'A wooden chest' },
      { label: 'Barrel', description: 'A wooden barrel' }
    ],
    multiSelect: false
  }
]

let root: string
let skillDir: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), '3red-prompt-'))
  skillDir = join(root, 'skill')
  await mkdir(join(skillDir, 'references'), { recursive: true })
  await writeFile(join(skillDir, 'SKILL.md'), '# byte-prompt')
  await writeFile(join(skillDir, 'references', 'prompt-template.md'), 'TEMPLATE TEXT')
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

/** A query that yields the given messages and records the prompt it was called with. */
function fakeQuery(
  messages: unknown[],
  seen: { prompt?: string; executable?: string } = {}
): PromptQuery {
  return ({ prompt, options }) => {
    seen.prompt = prompt
    seen.executable = options?.pathToClaudeCodeExecutable
    return (async function* () {
      for (const message of messages) yield message as SDKMessage
    })()
  }
}

describe('promptOptions', () => {
  const options = promptOptions({ pluginDir: '/p', template: 'TEMPLATE TEXT', env: { A: '1' } })

  it('allows only the byte-prompt skill and questions to the owner', () => {
    expect(options).toMatchObject({
      env: { A: '1' },
      tools: ['Skill', 'AskUserQuestion'],
      skills: [PROMPT_SKILL],
      plugins: [{ type: 'local', path: '/p', skipMcpDiscovery: true }],
      settingSources: [],
      strictMcpConfig: true,
      mcpServers: {},
      permissionMode: 'default',
      persistSession: false
    })
    expect(options.systemPrompt).toContain('TEMPLATE TEXT')
  })

  it('denies every tool call that reaches canUseTool', async () => {
    expect(await options.canUseTool?.('Read', {}, context)).toMatchObject({ behavior: 'deny' })
    expect(await options.canUseTool?.('AskUserQuestion', { questions }, context)).toMatchObject({
      behavior: 'deny'
    })
  })

  it("passes byte-prompt's questions to the owner and returns the answers (6.3)", async () => {
    const asked: unknown[] = []
    const withAsk = promptOptions({
      pluginDir: '/p',
      template: 'T',
      env: {},
      ask: async (q) => {
        asked.push(q)
        return ['Chest']
      }
    })
    expect(await withAsk.canUseTool?.('AskUserQuestion', { questions }, context)).toEqual({
      behavior: 'allow',
      updatedInput: { questions, answers: { [questions[0].question]: 'Chest' } }
    })
    expect(asked).toEqual([questions])
    // The agent's other tools stay out of the formatting run.
    for (const tool of [SCENE_TOOL_NAMES[0], 'Agent', 'Read'])
      expect(await withAsk.canUseTool?.(tool, { subagent_type: 'builder' }, context)).toMatchObject(
        {
          behavior: 'deny'
        }
      )
  })
})

describe('promptSystemPrompt', () => {
  it('names the skill and every scene tool', () => {
    const text = promptSystemPrompt('T')
    expect(text).toContain('byte-prompt')
    for (const name of SCENE_TOOL_NAMES) expect(text).toContain(name)
  })

  it('names every texture pattern and leaves textures to the agent (11.4)', () => {
    const text = promptSystemPrompt('T')
    for (const pattern of texturePatterns) expect(text).toContain(pattern)
    expect(text).toContain('do not rule them out')
  })

  it('says add_primitive extrudes and lathes and leaves shapes to the agent (13.5)', () => {
    const text = promptSystemPrompt('T')
    expect(text).toContain('extrude a 2D outline and turn a profile (lathe)')
    expect(text).toContain('leave the choice of shapes to the agent')
  })
})

describe('hasPromptSkill', () => {
  it('needs both SKILL.md and the prompt template', async () => {
    expect(hasPromptSkill(skillDir)).toBe(true)
    await rm(join(skillDir, 'references', 'prompt-template.md'))
    expect(hasPromptSkill(skillDir)).toBe(false)
    expect(hasPromptSkill(join(root, 'missing'))).toBe(false)
  })
})

describe('ensurePlugin', () => {
  it('links the skill into the plugin folder and can run twice', async () => {
    const plugin = await ensurePlugin(root, skillDir)
    expect(await ensurePlugin(root, skillDir)).toBe(plugin)
    expect(await realpath(join(plugin, 'skills', 'byte-prompt'))).toBe(await realpath(skillDir))
  })

  it('rejects a missing skill', async () => {
    await expect(ensurePlugin(root, join(root, 'nowhere'))).rejects.toThrow(
      'byte-prompt skill not found'
    )
  })
})

describe('formatPrompt', () => {
  it('returns the prompt from a success result', async () => {
    const seen: { prompt?: string; executable?: string } = {}
    const query = fakeQuery([{ type: 'result', subtype: 'success', result: '````\nX\n````' }], seen)
    expect(
      await formatPrompt('add a tree', { root, skillDir, query, executable: '/x/claude' })
    ).toEqual({
      kind: 'prompt',
      prompt: 'X',
      assumptions: ''
    })
    expect(seen.prompt).toBe('add a tree')
    // The packaged app's unpacked binary (7.3).
    expect(seen.executable).toBe('/x/claude')
  })

  it('reports an error result', async () => {
    const query = fakeQuery([
      { type: 'result', subtype: 'error_during_execution', errors: ['boom'] }
    ])
    expect(await formatPrompt('x', { root, skillDir, query })).toEqual({
      kind: 'error',
      message: 'boom'
    })
  })

  it('reports a success result marked as an error', async () => {
    const query = fakeQuery([
      { type: 'result', subtype: 'success', is_error: true, result: 'Not logged in' }
    ])
    expect(await formatPrompt('x', { root, skillDir, query })).toEqual({
      kind: 'error',
      message: 'Not logged in'
    })
  })

  it('names the subtype when an error result has no text', async () => {
    const query = fakeQuery([{ type: 'result', subtype: 'error_max_turns', errors: [] }])
    expect(await formatPrompt('x', { root, skillDir, query })).toEqual({
      kind: 'error',
      message: 'The formatting run failed: error_max_turns'
    })
  })

  it('reports a run without a result', async () => {
    const query = fakeQuery([{ type: 'assistant' }])
    expect(await formatPrompt('x', { root, skillDir, query })).toMatchObject({ kind: 'error' })
  })

  it('reports a query that throws', async () => {
    const query: PromptQuery = () => {
      throw new Error('no login')
    }
    expect(await formatPrompt('x', { root, skillDir, query })).toEqual({
      kind: 'error',
      message: 'no login'
    })
  })

  it('does not start a run when already cancelled (6.2)', async () => {
    const controller = new AbortController()
    controller.abort()
    const seen: { prompt?: string } = {}
    const query = fakeQuery([{ type: 'result', subtype: 'success', result: '````\nX\n````' }], seen)
    expect(await formatPrompt('x', { root, skillDir, query, signal: controller.signal })).toEqual({
      kind: 'error',
      message: 'The formatting was cancelled.'
    })
    expect(seen.prompt).toBeUndefined()
  })

  it('ends the run and reports a cancel during the run (6.2)', async () => {
    const controller = new AbortController()
    let abortSeen: AbortController | undefined
    const query: PromptQuery = ({ options }) => {
      abortSeen = options.abortController
      return (async function* () {
        controller.abort()
        yield { type: 'result', subtype: 'success', result: '````\nX\n````' } as SDKMessage
      })()
    }
    expect(await formatPrompt('x', { root, skillDir, query, signal: controller.signal })).toEqual({
      kind: 'error',
      message: 'The formatting was cancelled.'
    })
    expect(abortSeen?.signal.aborted).toBe(true)
  })

  it('reports a missing skill without running', async () => {
    const result = await formatPrompt('x', {
      root,
      skillDir: join(root, 'nowhere'),
      query: fakeQuery([])
    })
    expect(result).toMatchObject({ kind: 'error' })
    expect(result.kind === 'error' && result.message).toContain('byte-prompt skill not found')
  })
})
