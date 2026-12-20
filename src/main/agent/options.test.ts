import { describe, expect, it } from 'vitest'
import { agentEnv, agentOptions } from './options'
import { SCENE_SERVER, SCENE_TOOL_NAMES, sceneToolsOnly } from './permissions'
import { createSceneTools } from './scene-tools'
import { SCENE_SYSTEM_PROMPT } from './system-prompt'

const { server } = createSceneTools({ emit: () => {} })

describe('agentOptions', () => {
  const options = agentOptions({ sceneServer: server })

  it('gives the agent no built-in tools and only the scene MCP server', () => {
    expect(options.tools).toEqual([])
    expect(options.allowedTools).toBeUndefined()
    expect(options.mcpServers).toEqual({ [SCENE_SERVER]: server })
    expect(options.strictMcpConfig).toBe(true)
  })

  it("ignores the owner's settings, plugins, skills and memory", () => {
    expect(options.settingSources).toEqual([])
    expect(options.plugins).toEqual([])
    expect(options.skills).toEqual([])
    expect(options.settings).toEqual({ autoMemoryEnabled: false })
    expect(options.persistSession).toBe(false)
  })

  it('asks every tool call through the whitelist in the default permission mode', () => {
    expect(options.permissionMode).toBe('default')
    expect(options.canUseTool).toBe(sceneToolsOnly)
    expect(options.allowDangerouslySkipPermissions).toBeUndefined()
  })

  it("replaces Claude Code's system prompt with 3red's own", () => {
    expect(options.systemPrompt).toBe(SCENE_SYSTEM_PROMPT)
  })
})

describe('SCENE_SYSTEM_PROMPT', () => {
  const tools = SCENE_TOOL_NAMES.map((name) => name.replace(`mcp__${SCENE_SERVER}__`, ''))

  it('names every scene tool', () => {
    for (const tool of tools) expect(SCENE_SYSTEM_PROMPT).toMatch(new RegExp(`\\b${tool}\\b`))
  })

  it('names no tool the agent does not have', () => {
    const snakeCase = SCENE_SYSTEM_PROMPT.match(/\b[a-z]+(?:_[a-z]+)+\b/g) ?? []
    expect(snakeCase.filter((word) => !tools.includes(word))).toEqual([])
  })
})

describe('agentEnv', () => {
  it("drops the owner's Claude Code and Anthropic overrides and keeps the rest", () => {
    const env = agentEnv({
      PATH: '/usr/bin',
      HOME: '/Users/owner',
      CLAUDE_CONFIG_DIR: '/tmp/x',
      CLAUDECODE: '1',
      ANTHROPIC_BASE_URL: 'https://proxy.example',
      ANTHROPIC_API_KEY: 'sk-test',
      EMPTY: undefined
    })
    expect(env).toEqual({ PATH: '/usr/bin', HOME: '/Users/owner' })
  })

  it('is passed to the SDK subprocess', () => {
    expect(agentOptions({ sceneServer: server, env: { PATH: '/bin' } }).env).toEqual({
      PATH: '/bin'
    })
  })
})
