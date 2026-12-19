import { describe, expect, it } from 'vitest'
import { SCENE_TOOL_NAMES, sceneToolsOnly } from './permissions'

const context = {
  signal: new AbortController().signal,
  toolUseID: 'toolu_test',
  requestId: 'req_test'
}

describe('sceneToolsOnly', () => {
  it('allows the scene tools', async () => {
    expect(SCENE_TOOL_NAMES).toContain('mcp__scene__add_primitive')
    for (const name of SCENE_TOOL_NAMES) {
      expect((await sceneToolsOnly(name, {}, context))?.behavior).toBe('allow')
    }
  })

  it('denies Bash, Write and every other tool', async () => {
    for (const name of ['Bash', 'Write', 'Edit', 'Read', 'WebFetch', 'mcp__other__add_primitive']) {
      const decision = await sceneToolsOnly(name, {}, context)
      expect(decision).toEqual({
        behavior: 'deny',
        message: `Tool ${name} is not allowed in 3red.`
      })
    }
  })
})
