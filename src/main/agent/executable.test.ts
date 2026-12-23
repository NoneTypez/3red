import { describe, expect, it } from 'vitest'
import { claudeExecutable } from './executable'

describe('claudeExecutable (7.3)', () => {
  it('points the packaged app at the binary unpacked next to app.asar', () => {
    const inAsar =
      '/Applications/3red.app/Contents/Resources/app.asar/node_modules/@anthropic-ai/claude-agent-sdk-darwin-arm64/claude'
    expect(claudeExecutable(true, () => inAsar)).toBe(
      '/Applications/3red.app/Contents/Resources/app.asar.unpacked/node_modules/@anthropic-ai/claude-agent-sdk-darwin-arm64/claude'
    )
  })

  it('leaves the binary to the SDK when not packaged', () => {
    expect(claudeExecutable(false, () => 'unused')).toBeUndefined()
  })

  it('resolves the installed platform package', () => {
    expect(claudeExecutable(true)).toMatch(/claude-agent-sdk-darwin-arm64[/\\]claude$/)
  })
})
