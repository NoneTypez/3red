import { describe, expect, it } from 'vitest'
import { createSceneTools } from './add-box'
import { agentOptions } from './options'
import { SCENE_SERVER, sceneToolsOnly } from './permissions'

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
})
