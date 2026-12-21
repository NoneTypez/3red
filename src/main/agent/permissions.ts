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

/** The one subagent the agent may start (5.3): it builds with the scene tools only. */
export const BUILDER_AGENT = 'builder'

/**
 * Not enough on its own: the SDK skips canUseTool for tools already allowed by settings, allowedTools
 * or a permissive permissionMode. The run must also pass `tools: ['Agent']` (no other built-in tool),
 * `settingSources: []` and the default permissionMode (wired and tested with the agent run, #24 / 1.7).
 * An Agent call runs only the builder, with an input rebuilt from its task: the model's other fields
 * (isolation: a worktree or a remote run, mode: e.g. bypassPermissions, model, effort, team) are dropped.
 */
export const sceneToolsOnly: CanUseTool = async (toolName, input) => {
  if (SCENE_TOOL_NAMES.includes(toolName)) return { behavior: 'allow' }
  if (toolName === 'Agent') {
    // Built-in agent types (general-purpose and others) are refused: only the builder runs.
    if (input.subagent_type !== BUILDER_AGENT)
      return { behavior: 'deny', message: `Only subagent_type "${BUILDER_AGENT}" is allowed.` }
    const { description, prompt } = input
    return {
      behavior: 'allow',
      // In the foreground: the subagent ends within the run it belongs to.
      updatedInput: { description, prompt, subagent_type: BUILDER_AGENT, run_in_background: false }
    }
  }
  return { behavior: 'deny', message: `Tool ${toolName} is not allowed in 3red.` }
}
