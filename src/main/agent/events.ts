// Turns Agent SDK messages into app events (task 5.1): one SDK message in, the events it means out.

import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk'
import { DUPLICATE_MAX } from '../../shared/duplicate'
import { type AgentEvent, type LimitWindow, SDK_TEXT_LENGTH, TARGET_LENGTH } from '../../shared/ipc'
import {
  type BooleanOperation,
  booleanOperations,
  type PrimitiveKind,
  primitiveKinds
} from '../../shared/scene'
import {
  type CompareVerdict,
  compareVerdicts,
  NOTES_LENGTH,
  type ViewAngle,
  viewAngles
} from '../../shared/view'
import { COMPARE_TOOL } from './permissions'

/** The object a tool call works on: its input's `name`, trimmed and cut to TARGET_LENGTH. */
export function targetOf(input: unknown): string | undefined {
  if (typeof input !== 'object' || input === null || !('name' in input)) return undefined
  const { name } = input
  if (typeof name !== 'string') return undefined
  const trimmed = name.replace(/\s+/g, ' ').trim()
  return trimmed ? trimmed.slice(0, TARGET_LENGTH) : undefined
}

/** The primitive a tool input adds (`geometry.kind`), when it is one of the known shapes. */
export function shapeOf(input: unknown): PrimitiveKind | undefined {
  if (typeof input !== 'object' || input === null || !('geometry' in input)) return undefined
  const { geometry } = input
  if (typeof geometry !== 'object' || geometry === null || !('kind' in geometry)) return undefined
  const { kind } = geometry
  return primitiveKinds.find((known) => known === kind)
}

/** The boolean operation a tool input runs (`operation`), when it is one of the known ones. */
export function operationOf(input: unknown): BooleanOperation | undefined {
  if (typeof input !== 'object' || input === null || !('operation' in input)) return undefined
  const { operation } = input
  return booleanOperations.find((known) => known === operation)
}

/**
 * The snapshot angle of a render_view input: three-quarter when it names none, undefined when it
 * names one the tool does not know (the tool's schema refuses that call, so it took no snapshot) (4.6).
 */
export function angleOf(input: unknown): ViewAngle | undefined {
  if (typeof input !== 'object' || input === null || !('angle' in input)) return 'three-quarter'
  const { angle } = input
  if (angle === undefined) return 'three-quarter'
  return viewAngles.find((known) => known === angle)
}

const RENDER_VIEW = 'mcp__scene__render_view'
const RENAME_OBJECT = 'mcp__scene__rename_object'
const DUPLICATE = 'mcp__scene__duplicate'

/** How many copies a duplicate call makes (13.2): its `count`, 1 when left out. */
function countOf(input: unknown): number | undefined {
  const count = (input as { count?: unknown } | null)?.count ?? 1
  return Number.isInteger(count) && (count as number) >= 1 && (count as number) <= DUPLICATE_MAX
    ? (count as number)
    : undefined
}

/** The verdict and notes of a compare_reference input (8.2); each left out when it is not valid. */
export function comparisonOf(input: unknown): { verdict?: CompareVerdict; notes?: string } {
  if (typeof input !== 'object' || input === null) return {}
  const { verdict, notes } = input as { verdict?: unknown; notes?: unknown }
  const known = compareVerdicts.find((v) => v === verdict)
  const text = typeof notes === 'string' ? notes.replace(/\s+/g, ' ').trim() : ''
  return {
    ...(known ? { verdict: known } : {}),
    ...(text ? { notes: text.slice(0, NOTES_LENGTH) } : {})
  }
}

type TaskEvent = Extract<AgentEvent, { type: 'task' }>
type TaskStatus = TaskEvent['status']

/** SDK text cut to what an event may carry. */
const cap = (text: string) => text.slice(0, SDK_TEXT_LENGTH)

/** The task event's optional text fields, left out when empty. */
function texts(fields: Partial<Record<'description' | 'summary' | 'error' | 'toolUseId', string>>) {
  return Object.fromEntries(
    Object.entries(fields)
      .filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1] !== '')
      .map(([key, value]) => [key, key === 'toolUseId' ? value : cap(value)])
  )
}

// task_updated statuses; paused and unknown ones give no event.
const UPDATED_STATUS: Record<string, TaskStatus> = {
  pending: 'running',
  running: 'running',
  completed: 'completed',
  failed: 'failed',
  killed: 'stopped'
}

/** A subagent's task_* message as a task event; ambient (housekeeping) tasks give none. */
function taskEvent(message: SDKMessage): TaskEvent | undefined {
  if (message.type !== 'system') return undefined
  const task = (taskId: string, status: TaskStatus, rest: Parameters<typeof texts>[0]) =>
    ({ type: 'task', taskId, status, ...texts(rest) }) as TaskEvent
  switch (message.subtype) {
    case 'task_started':
      if (message.ambient || message.skip_transcript) return undefined
      return task(message.task_id, 'running', {
        description: message.description,
        toolUseId: message.tool_use_id
      })
    case 'task_progress':
      return task(message.task_id, 'running', {
        description: message.description,
        summary: message.summary,
        toolUseId: message.tool_use_id
      })
    case 'task_updated': {
      const status = message.patch.status && UPDATED_STATUS[message.patch.status]
      return status ? task(message.task_id, status, { error: message.patch.error }) : undefined
    }
    case 'task_notification':
      if (message.ambient || message.skip_transcript) return undefined
      return task(message.task_id, message.status, {
        summary: message.summary,
        toolUseId: message.tool_use_id
      })
    default:
      return undefined
  }
}

/** One window of `unifiedWindows`, which the SDK sends but does not type (spike 1.1). */
function windowOf(raw: unknown): LimitWindow | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined
  const { utilization, resetsAt } = raw as { utilization?: unknown; resetsAt?: unknown }
  if (typeof utilization !== 'number' || utilization < 0) return undefined
  return { utilization, ...(typeof resetsAt === 'number' ? { resetsAt } : {}) }
}

/** The text of a tool_result's content: a string or text blocks. */
function resultText(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .map((block) => (block?.type === 'text' && typeof block.text === 'string' ? block.text : ''))
    .join('')
}

/** Events for one SDK message; `failed` marks a result that ended the run with an error. */
export function toEvents(message: SDKMessage): { events: AgentEvent[]; failed: boolean } {
  if (message.type === 'assistant') {
    const events: AgentEvent[] = []
    // A subagent's message names the Agent call it runs under (5.3).
    const parent = message.parent_tool_use_id
    for (const block of message.message.content) {
      // A subagent's text is its report to the agent, not the agent's reply in the chat.
      if (block.type === 'text' && block.text.trim() && !parent)
        events.push({ type: 'text', text: block.text })
      if (block.type === 'tool_use') {
        // An Agent call is named by its task description in the feed (5.3); a rename by the new
        // name, so its row selects the object (13.1).
        const target = targetOf(
          block.name === 'Agent'
            ? { name: (block.input as { description?: unknown }).description }
            : block.name === RENAME_OBJECT
              ? { name: (block.input as { newName?: unknown }).newName }
              : block.input
        )
        const shape = shapeOf(block.input)
        const operation = operationOf(block.input)
        const angle = block.name === RENDER_VIEW ? angleOf(block.input) : undefined
        const count = block.name === DUPLICATE ? countOf(block.input) : undefined
        const comparison = block.name === COMPARE_TOOL ? comparisonOf(block.input) : {}
        events.push({
          type: 'tool',
          name: block.name,
          ...(target ? { target } : {}),
          ...(shape ? { shape } : {}),
          ...(operation ? { operation } : {}),
          ...(angle ? { angle } : {}),
          ...(count ? { count } : {}),
          ...comparison,
          ...(typeof block.id === 'string' && block.id ? { toolUseId: block.id } : {}),
          ...(parent ? { parentToolUseId: parent } : {})
        })
      }
    }
    return { events, failed: false }
  }
  if (message.type === 'user') {
    const { content } = message.message
    if (!Array.isArray(content)) return { events: [], failed: false }
    const events: AgentEvent[] = []
    for (const block of content) {
      if (block.type !== 'tool_result' || !block.tool_use_id) continue
      const isError = block.is_error === true
      events.push({
        type: 'toolResult',
        toolUseId: block.tool_use_id,
        isError,
        ...(isError ? { message: cap(resultText(block.content)) } : {})
      })
    }
    return { events, failed: false }
  }
  if (message.type === 'rate_limit_event') {
    const info = message.rate_limit_info
    const windows = (info as { unifiedWindows?: Record<string, unknown> }).unifiedWindows
    const fiveHour = windowOf(windows?.five_hour)
    const sevenDay = windowOf(windows?.seven_day)
    const event: AgentEvent = {
      type: 'limit',
      status: info.status,
      ...(info.resetsAt !== undefined ? { resetsAt: info.resetsAt } : {}),
      ...(fiveHour ? { fiveHour } : {}),
      ...(sevenDay ? { sevenDay } : {})
    }
    return { events: [event], failed: false }
  }
  if (message.type === 'result') {
    const usage: AgentEvent = {
      type: 'usage',
      costUsd: Math.max(0, message.total_cost_usd),
      durationMs: Math.max(0, Math.round(message.duration_ms))
    }
    const failed = message.is_error || message.subtype !== 'success'
    if (!failed) return { events: [usage], failed }
    const text = message.subtype === 'success' ? message.result : message.errors.join('\n')
    return {
      events: [usage, { type: 'error', message: text || `Agent run failed: ${message.subtype}` }],
      failed
    }
  }
  const task = taskEvent(message)
  return { events: task ? [task] : [], failed: false }
}
