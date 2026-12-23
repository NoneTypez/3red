import type { IpcRenderer, IpcRendererEvent } from 'electron'
import {
  agentEventSchema,
  answerSchema,
  confirmPromptSchema,
  exportSceneResultSchema,
  exportSceneSchema,
  IPC,
  loadImageResultSchema,
  loadImageSchema,
  notifySchema,
  openConversationSchema,
  promptSchema,
  rollbackSchema,
  type ThreeRedApi,
  type ViewRenderReply,
  viewRenderRequestSchema
} from '../shared/ipc'

type IpcRendererLike = Pick<IpcRenderer, 'invoke' | 'on' | 'removeListener'>

/**
 * Builds the API the renderer sees as `window.threeRed` (task 1.3b).
 * It never hands out `ipcRenderer` or IPC event objects; payloads are checked both ways.
 */
export function createThreeRedApi(
  ipc: IpcRendererLike,
  onInvalidEvent: (payload: unknown) => void = () => {}
): ThreeRedApi {
  return {
    async sendPrompt(text, image) {
      await ipc.invoke(
        IPC.sendPrompt,
        promptSchema.parse(image === undefined ? { text } : { text, image })
      )
    },
    async stop() {
      await ipc.invoke(IPC.stop)
    },
    async newConversation() {
      await ipc.invoke(IPC.newConversation)
    },
    async openConversation(id) {
      await ipc.invoke(IPC.openConversation, openConversationSchema.parse({ id }))
    },
    async deleteConversation(id) {
      await ipc.invoke(IPC.deleteConversation, openConversationSchema.parse({ id }))
    },
    async answer(id, answers) {
      await ipc.invoke(IPC.answer, answerSchema.parse({ id, answers }))
    },
    async confirmPrompt(id, text) {
      await ipc.invoke(IPC.confirmPrompt, confirmPromptSchema.parse({ id, text }))
    },
    async exportScene(format, bytes) {
      return exportSceneResultSchema.parse(
        await ipc.invoke(IPC.exportScene, exportSceneSchema.parse({ format, bytes }))
      )
    },
    async loadImage(file) {
      return loadImageResultSchema.parse(
        await ipc.invoke(IPC.loadImage, loadImageSchema.parse({ file }))
      )
    },
    async rollback(toolUseId) {
      await ipc.invoke(IPC.rollback, rollbackSchema.parse({ toolUseId }))
    },
    async notify(title, body) {
      await ipc.invoke(IPC.notify, notifySchema.parse({ title, body }))
    },
    onAgentEvent(listener) {
      const handler = (_event: IpcRendererEvent, payload: unknown) => {
        const parsed = agentEventSchema.safeParse(payload)
        if (parsed.success) listener(parsed.data)
        else onInvalidEvent(payload)
      }
      ipc.on(IPC.agentEvent, handler)
      return () => {
        ipc.removeListener(IPC.agentEvent, handler)
      }
    },
    onRenderRequest(render) {
      const handler = async (_event: IpcRendererEvent, payload: unknown) => {
        const parsed = viewRenderRequestSchema.safeParse(payload)
        if (!parsed.success) return
        const { requestId } = parsed.data
        let reply: ViewRenderReply
        try {
          reply = { requestId, png: await render(parsed.data) }
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          reply = { requestId, error: (message || 'Snapshot failed').slice(0, 500) }
        }
        // Main times the request out if this reply cannot reach it.
        await ipc.invoke(IPC.viewRendered, reply).catch(() => {})
      }
      ipc.on(IPC.viewRender, handler)
      return () => {
        ipc.removeListener(IPC.viewRender, handler)
      }
    }
  }
}
