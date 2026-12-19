import { describe, expect, it, vi } from 'vitest'
import type { AgentEvent } from '../../shared/ipc'
import { emptyScene } from '../../shared/scene'
import { createConversationControls, recordAgentEvent } from './controls'
import type { ConversationSession } from './session'

const ID = '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f'

function fakeSession() {
  return {
    start: vi.fn(async () => {}),
    current: vi.fn(),
    list: vi.fn(() => []),
    newChat: vi.fn(async () => {}),
    open: vi.fn(async () => {}),
    addMessage: vi.fn(),
    setScene: vi.fn(),
    idle: vi.fn(async () => {})
  } satisfies ConversationSession
}

function setup(running = false) {
  const session = fakeSession()
  const run = vi.fn()
  const state = { running }
  const controls = createConversationControls({
    session,
    isRunning: () => state.running,
    run
  })
  return { session, run, state, controls }
}

describe('conversation controls', () => {
  it('records the prompt as a user message, then starts the run', () => {
    const { session, run, controls } = setup()
    controls.sendPrompt('add a cube')
    expect(session.addMessage).toHaveBeenCalledWith('user', 'add a cube')
    expect(run).toHaveBeenCalledWith('add a cube')
    expect(session.addMessage.mock.invocationCallOrder[0]).toBeLessThan(
      run.mock.invocationCallOrder[0]
    )
  })

  it('does not record a prompt sent during a run (the runner refuses it)', () => {
    const { session, run, controls } = setup(true)
    controls.sendPrompt('second')
    expect(session.addMessage).not.toHaveBeenCalled()
    expect(run).toHaveBeenCalledWith('second')
  })

  it('switches to a new chat or a stored conversation when no run is going', async () => {
    const { session, controls } = setup()
    await controls.newConversation()
    await controls.openConversation(ID)
    expect(session.newChat).toHaveBeenCalledOnce()
    expect(session.open).toHaveBeenCalledWith(ID)
  })

  it('refuses to switch during a run', async () => {
    const { session, controls } = setup(true)
    await expect(controls.newConversation()).rejects.toThrow(/run/)
    await expect(controls.openConversation(ID)).rejects.toThrow(/run/)
    expect(session.newChat).not.toHaveBeenCalled()
    expect(session.open).not.toHaveBeenCalled()
  })
})

describe('recordAgentEvent', () => {
  it('keeps agent text as assistant messages and the scene as the conversation scene', () => {
    const session = fakeSession()
    recordAgentEvent(session, { type: 'text', text: 'Added a cube.' })
    recordAgentEvent(session, { type: 'scene', scene: emptyScene })
    expect(session.addMessage).toHaveBeenCalledWith('assistant', 'Added a cube.')
    expect(session.setScene).toHaveBeenCalledWith(emptyScene)
  })

  it.each<AgentEvent>([
    { type: 'status', status: 'done' },
    { type: 'tool', name: 'mcp__scene__add_box' },
    { type: 'error', message: 'Login expired' }
  ])('does not store a $type event', (event) => {
    const session = fakeSession()
    recordAgentEvent(session, event)
    expect(session.addMessage).not.toHaveBeenCalled()
    expect(session.setScene).not.toHaveBeenCalled()
  })
})
