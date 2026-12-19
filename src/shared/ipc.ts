// The IPC contract between the main process and the renderer (task 1.3).
// Every payload crossing the boundary is checked with these zod schemas on the receiving side.

import { z } from 'zod'
import {
  conversationIdSchema,
  conversationMessageSchema,
  conversationSummarySchema
} from './conversation'
import { booleanOperations, primitiveKinds, sceneDocumentSchema } from './scene'

export const IPC = {
  /** renderer → main (invoke): start an agent run with the owner's prompt */
  sendPrompt: '3red:agent:send-prompt',
  /** renderer → main (invoke): stop the current run */
  stop: '3red:agent:stop',
  /** main → renderer (send): one agent event */
  agentEvent: '3red:agent:event',
  /** renderer → main (invoke): switch to a new, empty chat */
  newConversation: '3red:conversations:new',
  /** renderer → main (invoke): switch to a stored conversation */
  openConversation: '3red:conversations:open'
} as const

// Assumption: 20 000 characters is a generous cap for one prompt; revisit with the chat UI.
export const promptSchema = z.strictObject({ text: z.string().trim().min(1).max(20_000) })

export const openConversationSchema = z.strictObject({ id: conversationIdSchema })

/** Longest object name a tool event carries; longer names are cut. */
export const TARGET_LENGTH = 80

export const agentStatusSchema = z.enum(['idle', 'running', 'done', 'stopped', 'error'])

export const agentEventSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('status'), status: agentStatusSchema }),
  z.strictObject({ type: z.literal('text'), text: z.string() }),
  z.strictObject({ type: z.literal('error'), message: z.string().min(1) }),
  /**
   * The agent called a tool (full SDK name, e.g. mcp__scene__add_primitive); `target` is the name
   * of the object it works on, when its input names one; `shape` the primitive it adds, if any;
   * `operation` the boolean operation it runs, if any (4.5).
   */
  z.strictObject({
    type: z.literal('tool'),
    name: z.string().min(1),
    target: z.string().min(1).max(TARGET_LENGTH).optional(),
    shape: z.enum(primitiveKinds).optional(),
    operation: z.enum(booleanOperations).optional()
  }),
  /** The whole scene after an agent tool changed it. */
  z.strictObject({ type: z.literal('scene'), scene: sceneDocumentSchema }),
  /** The window shows another conversation: its id and messages (its scene comes as `scene`). */
  z.strictObject({
    type: z.literal('conversation'),
    id: conversationIdSchema,
    messages: z.array(conversationMessageSchema).readonly()
  }),
  /** The sidebar list, most recently updated first. */
  z.strictObject({
    type: z.literal('conversations'),
    list: z.array(conversationSummarySchema).readonly()
  })
])

export type PromptRequest = z.infer<typeof promptSchema>
export type AgentStatus = z.infer<typeof agentStatusSchema>
export type AgentEvent = z.infer<typeof agentEventSchema>

/** What the preload script exposes to the renderer as `window.threeRed`. */
export interface ThreeRedApi {
  sendPrompt(text: string): Promise<void>
  stop(): Promise<void>
  newConversation(): Promise<void>
  openConversation(id: string): Promise<void>
  /** Subscribes to agent events; returns a function that unsubscribes. */
  onAgentEvent(listener: (event: AgentEvent) => void): () => void
}

declare global {
  interface Window {
    threeRed: ThreeRedApi
  }
}
