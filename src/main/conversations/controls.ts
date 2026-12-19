// Ties the open conversation to the agent (task 3.5): prompts and agent text become messages,
// scene changes become the conversation's scene, and switching waits for the run to end.

import type { AgentEvent } from '../../shared/ipc'
import type { ConversationSession } from './session'

/** Stores what a conversation keeps of an agent event: text replies and the scene. */
export function recordAgentEvent(session: ConversationSession, event: AgentEvent): void {
  if (event.type === 'text') session.addMessage('assistant', event.text)
  else if (event.type === 'scene') session.setScene(event.scene)
}

export function createConversationControls(deps: {
  session: ConversationSession
  isRunning: () => boolean
  /** Starts an agent run; it refuses (with an error event) while another run is going. */
  run: (prompt: string) => void
}) {
  const { session } = deps
  const refuseDuringRun = () => {
    if (deps.isRunning()) throw new Error('Wait for the agent run to end before switching chats.')
  }
  return {
    sendPrompt(text: string): void {
      if (!deps.isRunning()) session.addMessage('user', text)
      deps.run(text)
    },
    async newConversation(): Promise<void> {
      refuseDuringRun()
      await session.newChat()
    },
    async openConversation(id: string): Promise<void> {
      refuseDuringRun()
      await session.open(id)
    }
  }
}
