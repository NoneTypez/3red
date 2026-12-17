import { describe, expect, it } from 'vitest'
import { denyAllTools, spikeOptions } from './spike-agent-sdk'

describe('agent SDK spike', () => {
  it('denies every tool call', async () => {
    for (const tool of ['Bash', 'Write', 'Read', 'WebFetch', 'mcp__scene__add_box']) {
      const result = await denyAllTools(
        tool,
        {},
        {
          signal: new AbortController().signal,
          toolUseID: 'toolu_test',
          requestId: 'req_test'
        }
      )

      expect(result?.behavior).toBe('deny')
    }
  })

  it('gives the agent no tools and loads no local settings', () => {
    expect(spikeOptions.tools).toEqual([])
    expect(spikeOptions.settingSources).toEqual([])
    expect(spikeOptions.canUseTool).toBe(denyAllTools)
  })
})
