// Snapshot requests from main to the window (render_view, task 4.6): main asks, the window renders
// with its own WebGL renderer and answers on IPC.viewRendered.

import { randomUUID } from 'node:crypto'
import { type ViewRenderRequest, viewRenderReplySchema } from '../shared/ipc'
import type { SceneDocument } from '../shared/scene'
import { isSnapshotPng, type ViewAngle } from '../shared/view'

/** How long main waits for the window's snapshot (builder's call, 2026-12-20). */
export const VIEW_TIMEOUT_MS = 10_000

export interface ViewRequestsDeps {
  /** Sends the request to the app window; false when there is none to ask. */
  send(request: ViewRenderRequest): boolean
  timeoutMs?: number
  newId?: () => string
}

interface Pending {
  resolve(png: string): void
  reject(error: Error): void
  timer: ReturnType<typeof setTimeout>
}

export function createViewRequests({
  send,
  timeoutMs = VIEW_TIMEOUT_MS,
  newId = randomUUID
}: ViewRequestsDeps) {
  const pending = new Map<string, Pending>()

  return {
    /** A base64 PNG of `document` seen from `angle`; rejects when the window cannot make one. */
    render(angle: ViewAngle, document: SceneDocument): Promise<string> {
      const requestId = newId()
      return new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(requestId)
          reject(new Error(`The window did not answer the snapshot request in ${timeoutMs} ms`))
        }, timeoutMs)
        pending.set(requestId, { resolve, reject, timer })
        if (!send({ requestId, angle, document })) {
          clearTimeout(timer)
          pending.delete(requestId)
          reject(new Error('No app window to take the snapshot'))
        }
      })
    },
    /** The window's answer; malformed, unknown and late answers are ignored. */
    reply(payload: unknown): void {
      const parsed = viewRenderReplySchema.safeParse(payload)
      if (!parsed.success) return
      const reply = parsed.data
      const waiting = pending.get(reply.requestId)
      if (!waiting) return
      pending.delete(reply.requestId)
      clearTimeout(waiting.timer)
      if ('error' in reply) waiting.reject(new Error(reply.error))
      else if (!isSnapshotPng(reply.png))
        waiting.reject(new Error('The window answered with an invalid snapshot PNG'))
      else waiting.resolve(reply.png)
    }
  }
}

export type ViewRequests = ReturnType<typeof createViewRequests>
