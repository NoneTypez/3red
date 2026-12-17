// Shared Agent SDK options (#24): the agent sees only 3red's scene tools, never the owner's Claude Code
// setup (MCP connectors, plugins, skills, settings, memory). ADR-005.

import type { McpSdkServerConfigWithInstance, Options } from '@anthropic-ai/claude-agent-sdk'
import { SCENE_SERVER, sceneToolsOnly } from './permissions'

export interface AgentOptionsDeps {
  sceneServer: McpSdkServerConfigWithInstance
}

export function agentOptions({ sceneServer }: AgentOptionsDeps): Options {
  return {
    // No built-in tools (Bash, Read, Write, Agent, Skill...); scene tools come from the MCP server.
    tools: [],
    mcpServers: { [SCENE_SERVER]: sceneServer },
    // Ignore .mcp.json, user settings, plugins and claude.ai connectors.
    strictMcpConfig: true,
    settingSources: [],
    plugins: [],
    skills: [],
    settings: { autoMemoryEnabled: false },
    // canUseTool is skipped for tools another source already allows, so nothing else may allow them.
    permissionMode: 'default',
    canUseTool: sceneToolsOnly,
    persistSession: false
  }
}
