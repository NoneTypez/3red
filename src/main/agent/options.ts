// Shared Agent SDK options (#24): the agent sees only 3red's scene tools, never the owner's Claude Code
// setup (MCP connectors, plugins, skills, settings, memory). ADR-005.

import type { McpSdkServerConfigWithInstance, Options } from '@anthropic-ai/claude-agent-sdk'
import {
  type AskOwner,
  BUILDER_AGENT,
  SCENE_SERVER,
  SCENE_TOOL_NAMES,
  toolPolicy
} from './permissions'
import { BUILDER_SYSTEM_PROMPT, SCENE_SYSTEM_PROMPT } from './system-prompt'

export interface AgentOptionsDeps {
  sceneServer: McpSdkServerConfigWithInstance
  /** Shows the agent's question to the owner and waits for the answers (5.4). */
  ask: AskOwner
  /** Environment of the SDK subprocess; default: this process's env without owner overrides. */
  env?: Record<string, string>
  /** The `claude` binary; undefined lets the SDK find it (7.3, `claudeExecutable`). */
  executable?: string
}

/**
 * The subprocess environment without CLAUDE* / ANTHROPIC* variables, so the owner's config dir,
 * endpoint or API key cannot change the agent (it uses the subscription login, ADR-004).
 */
export function agentEnv(source: Record<string, string | undefined>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(source).filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined && !/^(CLAUDE|ANTHROPIC)/.test(entry[0])
    )
  )
}

export function agentOptions({
  sceneServer,
  ask,
  env = agentEnv(process.env),
  executable
}: AgentOptionsDeps): Options {
  return {
    env,
    pathToClaudeCodeExecutable: executable,
    // A string is a custom prompt: Claude Code's own prompt (files, shell, git) is not sent.
    systemPrompt: SCENE_SYSTEM_PROMPT,
    // No built-in tools (Bash, Read, Write, Skill...) but Agent, which canUseTool lets start only the
    // builder, and AskUserQuestion (5.4); scene tools come from the MCP server.
    tools: ['Agent', 'AskUserQuestion'],
    // No Agent in its tools: a subagent cannot start subagents of its own.
    agents: {
      [BUILDER_AGENT]: {
        description: 'Builds one part of an asset with the scene tools.',
        prompt: BUILDER_SYSTEM_PROMPT,
        tools: [...SCENE_TOOL_NAMES]
      }
    },
    mcpServers: { [SCENE_SERVER]: sceneServer },
    // Ignore .mcp.json, user settings, plugins and claude.ai connectors.
    strictMcpConfig: true,
    settingSources: [],
    plugins: [],
    skills: [],
    settings: { autoMemoryEnabled: false },
    // canUseTool is skipped for tools another source already allows, so nothing else may allow them.
    permissionMode: 'default',
    canUseTool: toolPolicy({ ask }),
    persistSession: false
  }
}
