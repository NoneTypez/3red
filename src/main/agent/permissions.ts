// The agent's tool whitelist (ADR-005): only the in-process scene tools; everything else is denied.

import type { CanUseTool } from '@anthropic-ai/claude-agent-sdk'

/** Name of the in-process MCP server that holds the scene tools. */
export const SCENE_SERVER = 'scene'

/** Full tool names as the SDK reports them: mcp__<server>__<tool>. */
export const SCENE_TOOL_NAMES: readonly string[] = [
  'add_primitive',
  'transform_object',
  'remove_object',
  'list_objects',
  'set_material',
  'group',
  'ungroup',
  'set_parent',
  'boolean',
  'render_view'
].map((tool) => `mcp__${SCENE_SERVER}__${tool}`)

/**
 * Not enough on its own: the SDK skips canUseTool for tools already allowed by settings, allowedTools
 * or a permissive permissionMode. The run must also pass `tools: []`, `settingSources: []` and the
 * default permissionMode (wired and tested with the agent run, #24 / task 1.7).
 */
export const sceneToolsOnly: CanUseTool = async (toolName) => {
  if (SCENE_TOOL_NAMES.includes(toolName)) return { behavior: 'allow' }
  return { behavior: 'deny', message: `Tool ${toolName} is not allowed in 3red.` }
}
