import { describe, expect, it } from 'vitest'
import type { AgentQuestion } from '../../shared/ipc'
import {
  BUILDER_AGENT,
  COMPARE_TOOL,
  SCENE_EDIT_TOOL_NAMES,
  SCENE_TOOL_NAMES,
  toolPolicy
} from './permissions'

const context = {
  signal: new AbortController().signal,
  toolUseID: 'toolu_test',
  requestId: 'req_test'
}

const noAsk = async (): Promise<string[]> => {
  throw new Error('no question expected')
}
const sceneToolsOnly = toolPolicy({ ask: noAsk })

describe('toolPolicy', () => {
  it('allows the scene tools', async () => {
    expect(SCENE_TOOL_NAMES).toEqual([
      'mcp__scene__add_primitive',
      'mcp__scene__transform_object',
      'mcp__scene__remove_object',
      'mcp__scene__rename_object',
      'mcp__scene__duplicate',
      'mcp__scene__list_objects',
      'mcp__scene__set_material',
      'mcp__scene__group',
      'mcp__scene__ungroup',
      'mcp__scene__set_parent',
      'mcp__scene__boolean',
      'mcp__scene__render_view'
    ])
    for (const name of SCENE_TOOL_NAMES) {
      expect((await sceneToolsOnly(name, {}, context))?.behavior).toBe('allow')
    }
  })

  it('allows compare_reference, which is not a builder tool (8.2)', async () => {
    expect(SCENE_TOOL_NAMES).not.toContain(COMPARE_TOOL)
    expect((await sceneToolsOnly(COMPARE_TOOL, {}, context))?.behavior).toBe('allow')
  })

  it('allows the Agent tool only for the builder subagent', async () => {
    const decide = async (input: Record<string, unknown>) =>
      (await sceneToolsOnly('Agent', input, context))?.behavior
    expect(await decide({ subagent_type: BUILDER_AGENT, prompt: 'x' })).toBe('allow')
    expect(await decide({ subagent_type: 'general-purpose', prompt: 'x' })).toBe('deny')
    expect(await decide({ prompt: 'x' })).toBe('deny')
  })

  it('tells the agent which subagent type is allowed when it asks for another', async () => {
    expect(await sceneToolsOnly('Agent', { prompt: 'x' }, context)).toEqual({
      behavior: 'deny',
      message: 'Only subagent_type "builder" is allowed.'
    })
  })

  it("runs the builder in the foreground and drops the model's other Agent fields", async () => {
    const decision = await sceneToolsOnly(
      'Agent',
      {
        description: 'Build the lid',
        prompt: 'Add a box named Lid.',
        subagent_type: BUILDER_AGENT,
        isolation: 'worktree',
        mode: 'bypassPermissions',
        model: 'opus',
        effort: 'max',
        team_name: 'crew',
        run_in_background: true
      },
      context
    )
    expect(decision).toEqual({
      behavior: 'allow',
      updatedInput: {
        description: 'Build the lid',
        prompt: 'Add a box named Lid.',
        subagent_type: BUILDER_AGENT,
        run_in_background: false
      }
    })
  })

  it('denies Bash, Write and every other tool', async () => {
    for (const name of [
      'Bash',
      'Write',
      'Edit',
      'Read',
      'WebFetch',
      'mcp__other__add_primitive',
      'mcp__other__remove_object'
    ]) {
      const decision = await sceneToolsOnly(name, {}, context)
      expect(decision).toEqual({
        behavior: 'deny',
        message: `Tool ${name} is not allowed in 3red.`
      })
    }
  })
})

const lock: AgentQuestion = {
  question: 'What kind of lock should the chest have?',
  header: 'Lock',
  options: [
    { label: 'Simple hasp', description: 'A metal strap' },
    { label: 'Padlock', description: 'A hanging lock' }
  ]
}
const size: AgentQuestion = {
  question: 'How big?',
  header: 'Size',
  options: [
    { label: 'Small', description: '' },
    { label: 'Large', description: '' }
  ]
}

describe('toolPolicy AskUserQuestion (5.4)', () => {
  it('asks the owner and returns the answers keyed by question text', async () => {
    const asked: AgentQuestion[][] = []
    const policy = toolPolicy({
      ask: async (questions) => {
        asked.push(questions)
        return ['Padlock', 'Large']
      }
    })
    const decision = await policy('AskUserQuestion', { questions: [lock, size] }, context)
    expect(asked).toEqual([[lock, size]])
    expect(decision).toEqual({
      behavior: 'allow',
      updatedInput: {
        questions: [lock, size],
        answers: { [lock.question]: 'Padlock', [size.question]: 'Large' }
      }
    })
  })

  it('passes the SDK abort signal to ask', async () => {
    let signal: AbortSignal | undefined
    const policy = toolPolicy({
      ask: async (_, s) => {
        signal = s
        return ['Padlock']
      }
    })
    await policy('AskUserQuestion', { questions: [lock] }, context)
    expect(signal).toBe(context.signal)
  })

  it('denies a malformed question without asking', async () => {
    const policy = toolPolicy({ ask: noAsk })
    for (const input of [
      {},
      { questions: [] },
      { questions: [{ ...lock, options: [lock.options[0]] }] }
    ]) {
      expect(await policy('AskUserQuestion', input, context)).toEqual({
        behavior: 'deny',
        message: 'AskUserQuestion needs 1-4 questions with 2-4 options each.'
      })
    }
  })

  it('stops the run when the question is cancelled', async () => {
    const decision = await toolPolicy({ ask: noAsk })(
      'AskUserQuestion',
      { questions: [lock] },
      context
    )
    expect(decision).toEqual({
      behavior: 'deny',
      message: 'The owner stopped the run.',
      interrupt: true
    })
  })

  it('lists every scene tool that changes the scene, and no other (10.1)', () => {
    expect(SCENE_EDIT_TOOL_NAMES.map((n) => n.replace('mcp__scene__', '')).sort()).toEqual([
      'add_primitive',
      'boolean',
      'duplicate',
      'group',
      'remove_object',
      'rename_object',
      'set_material',
      'set_parent',
      'transform_object',
      'ungroup'
    ])
  })
})
