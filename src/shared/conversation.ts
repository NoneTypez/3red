// Conversation model (task 3.4): what is stored on disk for one conversation in the sidebar.
// Plain data validated with zod, shared by the main process (storage) and the renderer.

import { z } from 'zod'
import { DUPLICATE_MAX } from './duplicate'
import { messageImageSchema } from './image'
import { booleanOperations, primitiveKinds, sceneDocumentSchema } from './scene'
import { compareVerdicts, NOTES_LENGTH, viewAngles } from './view'

/**
 * Conversation ids are lower-case UUIDs; they also name the files, so nothing else is accepted.
 * Lower case only: macOS file systems ignore case, so `0B6F…` and `0b6f…` would be one file.
 */
export const conversationIdSchema = z
  .uuid()
  .refine((id) => id === id.toLowerCase(), 'Conversation ids are lower case.')

const timestamp = z.iso.datetime()

export const conversationMessageSchema = z.strictObject({
  role: z.enum(['user', 'assistant']),
  text: z.string(),
  /** ISO 8601, UTC */
  at: timestamp,
  /** On the owner's request: the confirmed prompt the agent ran with, after any edits (6.4). */
  prompt: z.string().optional(),
  /** On the owner's request: the reference image sent with it (8.1). */
  image: messageImageSchema.optional()
})

export const conversationSchema = z.strictObject({
  /** Format version of the stored file. */
  version: z.literal(1),
  id: conversationIdSchema,
  title: z.string(),
  createdAt: timestamp,
  updatedAt: timestamp,
  messages: z.array(conversationMessageSchema).readonly(),
  /** The scene as it was when the conversation was last saved. */
  scene: sceneDocumentSchema
})

export type ConversationMessage = z.infer<typeof conversationMessageSchema>
export type Conversation = z.infer<typeof conversationSchema>

/** What the sidebar list needs about one conversation. */
export const conversationSummarySchema = z.strictObject({
  id: conversationIdSchema,
  title: z.string(),
  updatedAt: timestamp
})

export type ConversationSummary = z.infer<typeof conversationSummarySchema>

/** Longest object name a tool event or log entry carries; longer names are cut. */
export const TARGET_LENGTH = 80

const logPlace = {
  /** How many messages the conversation had when this happened: the entry follows that message. */
  after: z.int().min(0),
  /** Milliseconds since its run started. */
  runMs: z.int().min(0)
}

/**
 * A saved export (7.2): the file name and gltf-validator's error and warning counts; null counts
 * when the validator could not run, no counts for an OBJ or STL file, which nothing checks (9.1).
 */
export const exportResultSchema = {
  name: z.string().min(1).max(255),
  errors: z.int().min(0).nullable().optional(),
  warnings: z.int().min(0).nullable().optional()
}

/** Longest SDK tool_use id a tool or snapshot event carries. */
const TOOL_USE_ID_LENGTH = 200
export const toolUseIdSchema = z.string().min(1).max(TOOL_USE_ID_LENGTH)

/**
 * One line of the action log `<id>.jsonl` (4.9): a tool call of a run, or the end of a stopped or
 * failed run with its last error as the reason, or of a run the limit refused with its reset time
 * (unix seconds, 5.7), or a saved export with its check (7.2, outside any run), or a rollback
 * (10.2, outside any run). Snapshots are not stored.
 */
export const logEntrySchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('tool'),
    ...logPlace,
    name: z.string().min(1),
    target: z.string().min(1).max(TARGET_LENGTH).optional(),
    shape: z.enum(primitiveKinds).optional(),
    operation: z.enum(booleanOperations).optional(),
    angle: z.enum(viewAngles).optional(),
    /** How many copies a duplicate call made (13.2). */
    count: z.number().int().min(1).max(DUPLICATE_MAX).optional(),
    verdict: z.enum(compareVerdicts).optional(),
    notes: z.string().min(1).max(NOTES_LENGTH).optional(),
    /**
     * The scene right after a call that changed it (10.1), with the call's id, which a rollback
     * names (10.2); both left out for calls that did not.
     */
    scene: sceneDocumentSchema.optional(),
    toolUseId: toolUseIdSchema.optional()
  }),
  z.strictObject({ kind: z.literal('stopped'), ...logPlace }),
  z.strictObject({ kind: z.literal('failed'), ...logPlace, reason: z.string() }),
  z.strictObject({ kind: z.literal('limit'), ...logPlace, resetsAt: z.number().positive() }),
  z.strictObject({ kind: z.literal('export'), after: logPlace.after, ...exportResultSchema }),
  /** The owner rolled the scene back to the step of this call (10.2, outside any run). */
  z.strictObject({ kind: z.literal('rollback'), after: logPlace.after, toolUseId: toolUseIdSchema })
])

export type LogEntry = z.infer<typeof logEntrySchema>
