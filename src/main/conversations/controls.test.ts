import { describe, expect, it, vi } from 'vitest'
import type { AgentEvent } from '../../shared/ipc'
import { emptyScene } from '../../shared/scene'
import { createConversationControls, recordAgentEvent } from './controls'
import type { ConversationSession } from './session'

const ID = '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f'

function fakeSession() {
  return {
    start: vi.fn(async () => {}),
    current: vi.fn(() => ({ id: ID }) as ReturnType<ConversationSession['current']>),
    list: vi.fn(() => []),
    newChat: vi.fn(async () => {}),
    open: vi.fn(async () => {}),
    addMessage: vi.fn(),
    setScene: vi.fn(),
    log: vi.fn(() => []),
    addLog: vi.fn(),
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

describe('conversation controls while a chat is opening', () => {
  function pendingSwitch() {
    const { session, run, controls } = setup()
    let finish = () => {}
    session.open.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        })
    )
    const opening = controls.openConversation(ID)
    return { session, run, controls, opening, finish: () => finish() }
  }

  it('refuses a prompt until the chat has opened', async () => {
    const { session, run, controls, opening, finish } = pendingSwitch()
    expect(() => controls.sendPrompt('add a cube')).toThrow(/chat to open/)
    expect(session.addMessage).not.toHaveBeenCalled()
    expect(run).not.toHaveBeenCalled()
    finish()
    await opening
    controls.sendPrompt('add a cube')
    expect(run).toHaveBeenCalledWith('add a cube')
  })

  it('refuses a second switch until the first one ends, even when it fails', async () => {
    const { session, controls, opening, finish } = pendingSwitch()
    await expect(controls.newConversation()).rejects.toThrow(/still opening/)
    await expect(controls.openConversation(ID)).rejects.toThrow(/still opening/)
    expect(session.newChat).not.toHaveBeenCalled()
    finish()
    await opening
    session.open.mockRejectedValueOnce(new Error('damaged'))
    await expect(controls.openConversation(ID)).rejects.toThrow('damaged')
    await controls.newConversation()
    expect(session.newChat).toHaveBeenCalledOnce()
  })
})

describe('conversation controls recording run events', () => {
  const OTHER = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'

  it('stores run events in the conversation the run started in', () => {
    const { session, controls } = setup()
    controls.sendPrompt('add a cube')
    controls.record({ type: 'text', text: 'Added a cube.' })
    controls.record({ type: 'scene', scene: emptyScene })
    expect(session.addMessage).toHaveBeenLastCalledWith('assistant', 'Added a cube.')
    expect(session.setScene).toHaveBeenCalledWith(emptyScene)
  })

  it('drops run events once another conversation is open', () => {
    const { session, controls } = setup()
    controls.sendPrompt('add a cube')
    session.current.mockReturnValue({ id: OTHER } as ReturnType<ConversationSession['current']>)
    controls.record({ type: 'text', text: 'Added a cube.' })
    controls.record({ type: 'scene', scene: emptyScene })
    expect(session.addMessage).toHaveBeenCalledTimes(1)
    expect(session.setScene).not.toHaveBeenCalled()
  })

  it('stores nothing before any run started', () => {
    const { session, controls } = setup()
    controls.record({ type: 'scene', scene: emptyScene })
    expect(session.setScene).not.toHaveBeenCalled()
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
    { type: 'tool', name: 'mcp__scene__add_primitive' },
    { type: 'error', message: 'Login expired' }
  ])('does not store a $type event', (event) => {
    const session = fakeSession()
    recordAgentEvent(session, event)
    expect(session.addMessage).not.toHaveBeenCalled()
    expect(session.setScene).not.toHaveBeenCalled()
  })
})
