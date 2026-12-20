// Turns Agent SDK messages into app events (task 5.1): one SDK message in, the events it means out.

import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk'
import { type AgentEvent, TARGET_LENGTH } from '../../shared/ipc'
import {
  type BooleanOperation,
  booleanOperations,
  type PrimitiveKind,
  primitiveKinds
} from '../../shared/scene'
import { type ViewAngle, viewAngles } from '../../shared/view'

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

/** Events for one SDK message; `failed` marks a result that ended the run with an error. */
export function toEvents(message: SDKMessage): { events: AgentEvent[]; failed: boolean } {
  if (message.type === 'assistant') {
    const events: AgentEvent[] = []
    for (const block of message.message.content) {
      if (block.type === 'text' && block.text.trim())
        events.push({ type: 'text', text: block.text })
      if (block.type === 'tool_use') {
        const target = targetOf(block.input)
        const shape = shapeOf(block.input)
        const operation = operationOf(block.input)
        const angle = block.name === RENDER_VIEW ? angleOf(block.input) : undefined
        events.push({
          type: 'tool',
          name: block.name,
          ...(target ? { target } : {}),
          ...(shape ? { shape } : {}),
          ...(operation ? { operation } : {}),
          ...(angle ? { angle } : {}),
          ...(typeof block.id === 'string' && block.id ? { toolUseId: block.id } : {})
        })
      }
    }
    return { events, failed: false }
  }
  if (message.type === 'result') {
    const failed = message.is_error || message.subtype !== 'success'
    if (!failed) return { events: [], failed }
    const text = message.subtype === 'success' ? message.result : message.errors.join('\n')
    return {
      events: [{ type: 'error', message: text || `Agent run failed: ${message.subtype}` }],
      failed
    }
  }
  return { events: [], failed: false }
}
