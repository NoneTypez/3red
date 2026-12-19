// Conversation model (task 3.4): what is stored on disk for one conversation in the sidebar.
// Plain data validated with zod, shared by the main process (storage) and the renderer.

import { z } from 'zod'
import { sceneDocumentSchema } from './scene'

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
  at: timestamp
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
