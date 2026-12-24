// The IPC contract between the main process and the renderer (task 1.3).
// Every payload crossing the boundary is checked with these zod schemas on the receiving side.

import { z } from 'zod'
import {
  conversationIdSchema,
  conversationMessageSchema,
  conversationSummarySchema,
  exportResultSchema,
  logEntrySchema,
  TARGET_LENGTH,
  toolUseIdSchema
} from './conversation'
import { DUPLICATE_MAX } from './duplicate'
import { imageFileSchema, type PromptImage, promptImageSchema } from './image'
import { booleanOperations, primitiveKinds, sceneDocumentSchema } from './scene'
import { compareVerdicts, NOTES_LENGTH, viewAngles } from './view'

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
  openConversation: '3red:conversations:open',
  /** renderer → main (invoke): delete a stored conversation and its files (12.1) */
  deleteConversation: '3red:conversations:delete',
  /** main → renderer (send): take a snapshot of the scene (render_view, 4.6) */
  viewRender: '3red:view:render',
  /** renderer → main (invoke): the snapshot, or why there is none */
  viewRendered: '3red:view:rendered',
  /** renderer → main (invoke): the owner's answer to the agent's question (5.4) */
  answer: '3red:agent:answer',
  /** renderer → main (invoke): run the agent with the prompt card's text, as shown or edited (6.2) */
  confirmPrompt: '3red:prompt:confirm',
  /** renderer → main (invoke): save the scene's GLB, OBJ or STL bytes where the owner picks (7.1, 9.1) */
  exportScene: '3red:scene:export',
  /** renderer → main (invoke): the bytes of a stored reference image of the open chat (8.1) */
  loadImage: '3red:conversations:image',
  /** renderer → main (invoke): set the scene back to the one after a logged step (10.2) */
  rollback: '3red:scene:rollback',
  /** renderer → main (invoke): a system notification that the agent waits (12.2) */
  notify: '3red:window:notify'
} as const

// Assumption: 20 000 characters is a generous cap for one prompt; revisit with the chat UI.
/** The longest prompt, and the longest typed answer to the agent's question (5.4). */
export const PROMPT_LENGTH = 20_000

export const promptSchema = z.strictObject({
  text: z.string().trim().min(1).max(PROMPT_LENGTH),
  /** A reference image sent with the request (8.1). */
  image: promptImageSchema.optional()
})

/** A stored image of the open chat to load (8.1). */
export const loadImageSchema = z.strictObject({ file: imageFileSchema })

/** Main's answer to loadImage: the file's bytes. */
export const loadImageResultSchema = z.instanceof(Uint8Array)

export const openConversationSchema = z.strictObject({ id: conversationIdSchema })

/** The file formats the scene exports to (9.1): GLB keeps colours, OBJ and STL only the shape. */
export const EXPORT_FORMATS = ['glb', 'obj', 'stl'] as const
export type ExportFormat = (typeof EXPORT_FORMATS)[number]

/** Whether the bytes look like a file of the format, so main never saves something else under its name. */
export function isExportFile(format: ExportFormat, bytes: Uint8Array): boolean {
  if (format === 'glb') return new TextDecoder().decode(bytes.subarray(0, 4)) === 'glTF'
  // three's OBJExporter starts every mesh with an `o <name>` line.
  if (format === 'obj') return new TextDecoder().decode(bytes.subarray(0, 2)) === 'o '
  // Binary STL: an 80-byte header, the triangle count, then 50 bytes per triangle.
  if (bytes.length < 84) return false
  const triangles = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(
    80,
    true
  )
  return triangles > 0 && bytes.length === 84 + 50 * triangles
}

/** A file to save (7.1, 9.1): its format and bytes. */
export const exportSceneSchema = z
  .strictObject({ format: z.enum(EXPORT_FORMATS), bytes: z.instanceof(Uint8Array) })
  .refine(({ format, bytes }) => isExportFile(format, bytes), 'Not a file of that format')

/** Main's answer to an export: the saved file's name, or null when the owner cancelled. */
export const exportSceneResultSchema = z.string().min(1).nullable()

/** A step to roll the scene back to (10.2): the tool call that made that scene. */
export const rollbackSchema = z.strictObject({ toolUseId: toolUseIdSchema })

/**
 * A snapshot request: the angle and main's current scene, which the window shows before it renders,
 * so the snapshot never lags behind the last change (4.6).
 */
export const viewRenderRequestSchema = z.strictObject({
  requestId: z.uuid(),
  angle: z.enum(viewAngles),
  document: sceneDocumentSchema
})

/** The window's answer: a base64 PNG, or a short reason why it has none. */
export const viewRenderReplySchema = z.union([
  z.strictObject({ requestId: z.uuid(), png: z.string().min(1) }),
  z.strictObject({ requestId: z.uuid(), error: z.string().min(1).max(500) })
])

export { TARGET_LENGTH }

/** Longest text from the SDK (refusal, task description or summary) an event carries. */
export const SDK_TEXT_LENGTH = 500

/** A notification's texts (12.2): the window picks them in its language. */
export const notifySchema = z.strictObject({
  title: z.string().min(1).max(200),
  body: z.string().max(SDK_TEXT_LENGTH)
})

/**
 * The SDK's AskUserQuestion questions (5.4): 1-4, each with 2-4 options. Not strict: an option's
 * `preview` is dropped, the card does not show it.
 */
export const questionsSchema = z
  .array(
    z.object({
      question: z.string().min(1).max(SDK_TEXT_LENGTH),
      header: z.string().max(SDK_TEXT_LENGTH),
      options: z
        .array(
          z.object({
            label: z.string().min(1).max(SDK_TEXT_LENGTH),
            description: z.string().max(SDK_TEXT_LENGTH)
          })
        )
        .min(2)
        .max(4),
      multiSelect: z.boolean().optional()
    })
  )
  .min(1)
  .max(4)
export type AgentQuestion = z.infer<typeof questionsSchema>[number]

/** The owner's answer: one per question, in order; several picks are already joined. */
export const answerSchema = z.strictObject({
  id: z.uuid(),
  answers: z.array(z.string().trim().min(1).max(PROMPT_LENGTH)).min(1).max(4)
})

/** The prompt card's text the owner confirmed, as shown or edited (6.2). */
export const confirmPromptSchema = z.strictObject({
  id: z.uuid(),
  text: z.string().trim().min(1).max(PROMPT_LENGTH)
})

const limitWindowSchema = z.strictObject({
  utilization: z.number().nonnegative(),
  resetsAt: z.number().optional()
})
export type LimitWindow = z.infer<typeof limitWindowSchema>

/**
 * `waiting`: the agent waits for the owner's answer (sent from 5.4); `limit`: the run ended after the
 * subscription limit refused it; `formatting`: byte-prompt formats the request and `confirm`: the
 * prompt card waits for the owner, both before the agent run (6.2).
 */
export const agentStatusSchema = z.enum([
  'idle',
  'running',
  'waiting',
  'done',
  'stopped',
  'error',
  'limit',
  'formatting',
  'confirm'
])

/** A run is in progress: the timer runs, Stop works, chats cannot switch. */
export function inRun(status: AgentStatus): boolean {
  return status === 'running' || status === 'waiting'
}

/** A run or its prompt card is in progress: Stop works, chats cannot switch, Send waits (6.2). */
export function busy(status: AgentStatus): boolean {
  return inRun(status) || status === 'formatting' || status === 'confirm'
}

export const agentEventSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('status'), status: agentStatusSchema }),
  z.strictObject({ type: z.literal('text'), text: z.string() }),
  z.strictObject({ type: z.literal('error'), message: z.string().min(1) }),
  /**
   * The agent called a tool (full SDK name, e.g. mcp__scene__add_primitive); `target` is the name
   * of the object it works on, when its input names one; `shape` the primitive it adds, if any;
   * `operation` the boolean operation it runs, if any (4.5); `angle` the snapshot angle of
   * render_view and `toolUseId` the SDK's tool_use id, which a later `snapshot` event names (4.6);
   * `parentToolUseId` the Agent call whose subagent made this call (5.3); `verdict` and `notes`
   * the agent's comparison with the reference picture (compare_reference, 8.2).
   */
  z.strictObject({
    type: z.literal('tool'),
    name: z.string().min(1),
    target: z.string().min(1).max(TARGET_LENGTH).optional(),
    shape: z.enum(primitiveKinds).optional(),
    operation: z.enum(booleanOperations).optional(),
    angle: z.enum(viewAngles).optional(),
    /** How many copies a duplicate call makes (13.2). */
    count: z.number().int().min(1).max(DUPLICATE_MAX).optional(),
    verdict: z.enum(compareVerdicts).optional(),
    notes: z.string().min(1).max(NOTES_LENGTH).optional(),
    toolUseId: toolUseIdSchema.optional(),
    parentToolUseId: toolUseIdSchema.optional()
  }),
  /** A render_view snapshot (base64 PNG) for the tool line with the same `toolUseId` (4.6). */
  z.strictObject({
    type: z.literal('snapshot'),
    toolUseId: toolUseIdSchema,
    png: z.string().min(1)
  }),
  /** What a tool call returned (5.1): `message` is the refusal text, only when it was refused. */
  z.strictObject({
    type: z.literal('toolResult'),
    toolUseId: toolUseIdSchema,
    isError: z.boolean(),
    message: z.string().max(SDK_TEXT_LENGTH).optional()
  }),
  /**
   * A subagent task (5.1) from the SDK's task_* messages; the same `taskId` across its life, and
   * `toolUseId` of the Agent call that started it. Ambient (housekeeping) tasks are dropped only on
   * task_started / task_notification: progress and updates carry no such flag, so consumers ignore a
   * `taskId` they have not seen start.
   */
  z.strictObject({
    type: z.literal('task'),
    taskId: toolUseIdSchema,
    status: z.enum(['running', 'completed', 'failed', 'stopped']),
    description: z.string().max(SDK_TEXT_LENGTH).optional(),
    summary: z.string().max(SDK_TEXT_LENGTH).optional(),
    error: z.string().max(SDK_TEXT_LENGTH).optional(),
    toolUseId: toolUseIdSchema.optional()
  }),
  /** Subscription limits (5.1): `utilization` is a share (1 = the whole window), `resetsAt` unix seconds. */
  z.strictObject({
    type: z.literal('limit'),
    status: z.enum(['allowed', 'allowed_warning', 'rejected']),
    resetsAt: z.number().optional(),
    fiveHour: limitWindowSchema.optional(),
    sevenDay: limitWindowSchema.optional()
  }),
  /** What a finished run cost (an SDK estimate, not a bill) and how long it took (5.1). */
  z.strictObject({
    type: z.literal('usage'),
    costUsd: z.number().nonnegative(),
    durationMs: z.number().int().nonnegative()
  }),
  /** The agent asks the owner (5.4); the run waits until `IPC.answer` names this `id`. */
  z.strictObject({ type: z.literal('question'), id: z.uuid(), questions: questionsSchema }),
  /** byte-prompt's prompt for the agent (6.2); the run starts when `IPC.confirmPrompt` names `id`. */
  z.strictObject({
    type: z.literal('prompt'),
    id: z.uuid(),
    prompt: z.string().min(1).max(PROMPT_LENGTH),
    assumptions: z.string().max(PROMPT_LENGTH)
  }),
  /** The whole scene after an agent tool changed it; `toolUseId` names the call, when known (10.1). */
  z.strictObject({
    type: z.literal('scene'),
    scene: sceneDocumentSchema,
    toolUseId: toolUseIdSchema.optional()
  }),
  /**
   * The window shows another conversation: its id, messages and action log (4.9); its scene comes
   * as `scene`.
   */
  z.strictObject({
    type: z.literal('conversation'),
    id: conversationIdSchema,
    messages: z.array(conversationMessageSchema).readonly(),
    log: z.array(logEntrySchema).readonly()
  }),
  /** The sidebar list, most recently updated first. */
  z.strictObject({
    type: z.literal('conversations'),
    list: z.array(conversationSummarySchema).readonly()
  }),
  /** The owner saved an export (7.2): the file name and gltf-validator's counts. */
  z.strictObject({ type: z.literal('export'), ...exportResultSchema }),
  /** The owner rolled the scene back to the step of this call (10.2); the scene follows as `scene`. */
  z.strictObject({ type: z.literal('rollback'), toolUseId: toolUseIdSchema })
])

export type PromptRequest = z.infer<typeof promptSchema>
export type ViewRenderRequest = z.infer<typeof viewRenderRequestSchema>
export type ViewRenderReply = z.infer<typeof viewRenderReplySchema>
export type AgentStatus = z.infer<typeof agentStatusSchema>
export type AgentEvent = z.infer<typeof agentEventSchema>
/** The last limit event is the limit meter's source (5.5). */
export type LimitEvent = Extract<AgentEvent, { type: 'limit' }>

/** What the preload script exposes to the renderer as `window.threeRed`. */
export interface ThreeRedApi {
  /** Sends a request, with a reference image when one is attached (8.1). */
  sendPrompt(text: string, image?: PromptImage): Promise<void>
  stop(): Promise<void>
  newConversation(): Promise<void>
  openConversation(id: string): Promise<void>
  /** Deletes a stored conversation; deleting the open one opens the next (12.1). */
  deleteConversation(id: string): Promise<void>
  /** Answers the agent's question `id` (5.4). */
  answer(id: string, answers: string[]): Promise<void>
  /** Runs the agent with the prompt card `id`'s text, as shown or edited (6.2). */
  confirmPrompt(id: string, text: string): Promise<void>
  /**
   * Saves the scene's file where the owner picks (7.1, 9.1); the saved file's name, or null when
   * cancelled.
   */
  exportScene(format: ExportFormat, bytes: Uint8Array): Promise<string | null>
  /** The bytes of a reference image stored in the open chat (8.1). */
  loadImage(file: string): Promise<Uint8Array>
  /** Sets the scene back to the one after the step of this call (10.2). */
  rollback(toolUseId: string): Promise<void>
  /** A system notification unless the window has focus (12.2). */
  notify(title: string, body: string): Promise<void>
  /** Subscribes to agent events; returns a function that unsubscribes. */
  onAgentEvent(listener: (event: AgentEvent) => void): () => void
  /**
   * Answers main's snapshot requests with `render` (base64 PNG); a throw is sent back as the error.
   * Returns a function that unsubscribes.
   */
  onRenderRequest(render: (request: ViewRenderRequest) => Promise<string>): () => void
}

declare global {
  interface Window {
    threeRed: ThreeRedApi
  }
}
