// The agent's tool whitelist (ADR-005): the in-process scene tools, the builder subagent and questions
// to the owner; everything else is denied.

import type { CanUseTool } from '@anthropic-ai/claude-agent-sdk'
import { type AgentQuestion, questionsSchema } from '../../shared/ipc'

/** Name of the in-process MCP server that holds the scene tools. */
export const SCENE_SERVER = 'scene'

/** Full tool names as the SDK reports them: mcp__<server>__<tool>. */
export const SCENE_TOOL_NAMES: readonly string[] = [
  'add_primitive',
  'transform_object',
  'remove_object',
  'rename_object',
  'duplicate',
  'list_objects',
  'set_material',
  'group',
  'ungroup',
  'set_parent',
  'boolean',
  'render_view'
].map((tool) => `mcp__${SCENE_SERVER}__${tool}`)

/** The scene tools that change the scene: their log entries keep the scene after them (10.1). */
export const SCENE_EDIT_TOOL_NAMES: readonly string[] = SCENE_TOOL_NAMES.filter(
  (name) => !/__(list_objects|render_view)$/.test(name)
)

/**
 * The agent's report on how its snapshot compares with the request's reference picture (8.2). Not a
 * builder tool: the builder never sees the reference.
 */
export const COMPARE_TOOL = `mcp__${SCENE_SERVER}__compare_reference`

/** The one subagent the agent may start (5.3): it builds with the scene tools only. */
export const BUILDER_AGENT = 'builder'

/** Asks the owner; resolves one answer per question, rejects when the run is stopped. */
export type AskOwner = (questions: AgentQuestion[], signal: AbortSignal) => Promise<string[]>

/**
 * Not enough on its own: the SDK skips canUseTool for tools already allowed by settings, allowedTools
 * or a permissive permissionMode. The run must also pass `tools: ['Agent']` (no other built-in tool),
 * `settingSources: []` and the default permissionMode (wired and tested with the agent run, #24 / 1.7).
 * An Agent call runs only the builder, with an input rebuilt from its task: the model's other fields
 * (isolation: a worktree or a remote run, mode: e.g. bypassPermissions, model, effort, team) are dropped.
 * An AskUserQuestion call (5.4) waits for the owner's answers and returns them as the SDK reads them.
 */
export const toolPolicy =
  ({ ask }: { ask: AskOwner }): CanUseTool =>
  async (toolName, input, { signal }) => {
    if (SCENE_TOOL_NAMES.includes(toolName) || toolName === COMPARE_TOOL)
      return { behavior: 'allow' }
    if (toolName === 'AskUserQuestion') {
      const parsed = questionsSchema.safeParse(input.questions)
      if (!parsed.success)
        return {
          behavior: 'deny',
          message: 'AskUserQuestion needs 1-4 questions with 2-4 options each.'
        }
      const questions = parsed.data
      let answers: string[]
      try {
        answers = await ask(questions, signal)
      } catch {
        return { behavior: 'deny', message: 'The owner stopped the run.', interrupt: true }
      }
      return {
        behavior: 'allow',
        updatedInput: {
          questions,
          answers: Object.fromEntries(questions.map((q, i) => [q.question, answers[i]]))
        }
      }
    }
    if (toolName === 'Agent') {
      // Built-in agent types (general-purpose and others) are refused: only the builder runs.
      if (input.subagent_type !== BUILDER_AGENT)
        return { behavior: 'deny', message: `Only subagent_type "${BUILDER_AGENT}" is allowed.` }
      const { description, prompt } = input
      return {
        behavior: 'allow',
        // In the foreground: the subagent ends within the run it belongs to.
        updatedInput: {
          description,
          prompt,
          subagent_type: BUILDER_AGENT,
          run_in_background: false
        }
      }
    }
    return { behavior: 'deny', message: `Tool ${toolName} is not allowed in 3red.` }
  }
