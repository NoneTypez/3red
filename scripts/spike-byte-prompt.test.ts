import { describe, expect, it } from 'vitest'
import { answerWithFirstOption, bytePromptOnly, spikeOptions } from './spike-byte-prompt'

const context = {
  signal: new AbortController().signal,
  toolUseID: 'toolu_test',
  requestId: 'req_test'
}

describe('byte-prompt spike', () => {
  it('allows only the byte-prompt skill', async () => {
    expect((await bytePromptOnly('Skill', { skill: 'byte-prompt' }, context))?.behavior).toBe(
      'allow'
    )
    expect((await bytePromptOnly('Skill', { skill: 'byte-new-project' }, context))?.behavior).toBe(
      'deny'
    )
  })

  it('denies file, shell and network tools', async () => {
    for (const tool of ['Bash', 'Write', 'Read', 'WebFetch']) {
      expect((await bytePromptOnly(tool, {}, context))?.behavior).toBe('deny')
    }
  })

  it('answers the skill questions with their first option', async () => {
    const input = {
      questions: [
        {
          question: 'Which style?',
          header: 'Style',
          options: [{ label: 'Low-poly' }, { label: 'Realistic' }]
        }
      ]
    }
    const decision = await bytePromptOnly('AskUserQuestion', input, context)
    expect(decision).toEqual({
      behavior: 'allow',
      updatedInput: { ...input, answers: { 'Which style?': 'Low-poly' } }
    })
    expect(answerWithFirstOption({})).toEqual({ answers: {} })
  })

  it('loads only the given plugin and no local settings', () => {
    const options = spikeOptions('/tmp/plugin')
    expect(options.settingSources).toEqual([])
    expect(options.tools).toEqual(['Skill', 'AskUserQuestion'])
    expect(options.plugins).toEqual([
      { type: 'local', path: '/tmp/plugin', skipMcpDiscovery: true }
    ])
  })
})
