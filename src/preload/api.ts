import type { IpcRenderer, IpcRendererEvent } from 'electron'
import { agentEventSchema, IPC, promptSchema, type ThreeRedApi } from '../shared/ipc'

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
    async sendPrompt(text) {
      await ipc.invoke(IPC.sendPrompt, promptSchema.parse({ text }))
    },
    async stop() {
      await ipc.invoke(IPC.stop)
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
    }
  }
}
