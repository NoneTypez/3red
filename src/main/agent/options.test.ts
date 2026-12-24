import { describe, expect, it } from 'vitest'
import { texturePatterns } from '../../shared/scene'
import { agentEnv, agentOptions } from './options'
import { BUILDER_AGENT, COMPARE_TOOL, SCENE_SERVER, SCENE_TOOL_NAMES } from './permissions'
import { createSceneTools } from './scene-tools'
import { BUILDER_SYSTEM_PROMPT, SCENE_SYSTEM_PROMPT } from './system-prompt'

const { server } = createSceneTools({ emit: () => {} })

describe('agentOptions', () => {
  const ask = async () => ['Padlock']
  const options = agentOptions({ sceneServer: server, ask })

  it('gives the agent only the Agent and AskUserQuestion built-in tools and only the scene MCP server', () => {
    expect(options.tools).toEqual(['Agent', 'AskUserQuestion'])
    expect(options.allowedTools).toBeUndefined()
    expect(options.mcpServers).toEqual({ [SCENE_SERVER]: server })
    expect(options.strictMcpConfig).toBe(true)
  })

  it('gives it one subagent, the builder, with the scene tools only (no Agent: no nesting)', () => {
    expect(Object.keys(options.agents ?? {})).toEqual([BUILDER_AGENT])
    expect(options.agents?.[BUILDER_AGENT]?.tools).toEqual([...SCENE_TOOL_NAMES])
  })

  it('tells only the agent, not the builder, when to hand work on', () => {
    expect(options.agents?.[BUILDER_AGENT]?.prompt).toBe(BUILDER_SYSTEM_PROMPT)
    expect(SCENE_SYSTEM_PROMPT).toContain('"builder" subagent')
    expect(BUILDER_SYSTEM_PROMPT).not.toContain('Agent tool')
    // Only the agent asks the owner; the builder has no AskUserQuestion (5.4).
    expect(SCENE_SYSTEM_PROMPT).toContain('AskUserQuestion')
    expect(BUILDER_SYSTEM_PROMPT).not.toContain('AskUserQuestion')
    expect(SCENE_SYSTEM_PROMPT.startsWith(BUILDER_SYSTEM_PROMPT.split('\n\nCheck')[0])).toBe(true)
  })

  it("ignores the owner's settings, plugins, skills and memory", () => {
    expect(options.settingSources).toEqual([])
    expect(options.plugins).toEqual([])
    expect(options.skills).toEqual([])
    expect(options.settings).toEqual({ autoMemoryEnabled: false })
    expect(options.persistSession).toBe(false)
  })

  it('asks every tool call through the whitelist in the default permission mode', async () => {
    expect(options.permissionMode).toBe('default')
    const decide = async (name: string, input: Record<string, unknown>) =>
      options.canUseTool?.(name, input, {
        signal: new AbortController().signal,
        toolUseID: 't',
        requestId: 'r'
      })
    expect((await decide('Bash', {}))?.behavior).toBe('deny')
    const question = {
      question: 'Which lock?',
      header: 'Lock',
      options: [
        { label: 'Padlock', description: '' },
        { label: 'None', description: '' }
      ]
    }
    expect(await decide('AskUserQuestion', { questions: [question] })).toMatchObject({
      behavior: 'allow',
      updatedInput: { answers: { 'Which lock?': 'Padlock' } }
    })
    expect(options.allowDangerouslySkipPermissions).toBeUndefined()
  })

  it('runs the given claude binary, or lets the SDK find it (7.3)', () => {
    expect(options.pathToClaudeCodeExecutable).toBeUndefined()
    const packaged = agentOptions({ sceneServer: server, ask, executable: '/x/claude' })
    expect(packaged.pathToClaudeCodeExecutable).toBe('/x/claude')
  })

  it("replaces Claude Code's system prompt with 3red's own", () => {
    expect(options.systemPrompt).toBe(SCENE_SYSTEM_PROMPT)
  })
})

describe('SCENE_SYSTEM_PROMPT', () => {
  const tools = [...SCENE_TOOL_NAMES, COMPARE_TOOL].map((name) =>
    name.replace(`mcp__${SCENE_SERVER}__`, '')
  )

  it('names every scene tool', () => {
    for (const tool of tools) expect(SCENE_SYSTEM_PROMPT).toMatch(new RegExp(`\\b${tool}\\b`))
  })

  it('names no tool the agent does not have', () => {
    const snakeCase = SCENE_SYSTEM_PROMPT.match(/\b[a-z]+(?:_[a-z]+)+\b/g) ?? []
    expect(snakeCase.filter((word) => !tools.includes(word))).toEqual([])
  })

  it('tells the agent and the builder how to texture, naming every pattern (11.4)', () => {
    for (const prompt of [SCENE_SYSTEM_PROMPT, BUILDER_SYSTEM_PROMPT]) {
      expect(prompt).toContain('\n\nTextures:\n')
      for (const pattern of texturePatterns) expect(prompt).toMatch(new RegExp(`\\b${pattern}\\b`))
    }
  })

  it('tells the agent and the builder when to extrude, lathe, duplicate and rename (13.5)', () => {
    for (const prompt of [SCENE_SYSTEM_PROMPT, BUILDER_SYSTEM_PROMPT]) {
      expect(prompt).toContain('\n\nShapes and copies:\n')
      for (const word of [
        'extrude',
        'lathe',
        'duplicate',
        'rename_object',
        'r = 0',
        'for a ring',
        'nth'
      ])
        expect(prompt).toContain(word)
    }
  })

  it('tells only the agent, not the builder, to report a reference comparison (8.2)', () => {
    expect(SCENE_SYSTEM_PROMPT).toMatch(/\bcompare_reference\b/)
    expect(BUILDER_SYSTEM_PROMPT).not.toMatch(/compare_reference|reference picture/)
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
    expect(
      agentOptions({ sceneServer: server, ask: async () => [], env: { PATH: '/bin' } }).env
    ).toEqual({
      PATH: '/bin'
    })
  })
})
