import { describe, expect, it } from 'vitest'
import { BUILDER_AGENT, SCENE_TOOL_NAMES, sceneToolsOnly } from './permissions'

const context = {
  signal: new AbortController().signal,
  toolUseID: 'toolu_test',
  requestId: 'req_test'
}

describe('sceneToolsOnly', () => {
  it('allows the scene tools', async () => {
    expect(SCENE_TOOL_NAMES).toEqual([
      'mcp__scene__add_primitive',
      'mcp__scene__transform_object',
      'mcp__scene__remove_object',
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
