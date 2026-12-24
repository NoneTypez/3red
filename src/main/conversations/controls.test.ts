import { describe, expect, it, vi } from 'vitest'
import type { LogEntry } from '../../shared/conversation'
import type { AgentEvent } from '../../shared/ipc'
import { emptyScene, type SceneDocument } from '../../shared/scene'
import { createConversationControls, recordAgentEvent } from './controls'
import type { ConversationSession } from './session'

const ID = '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f'

function fakeSession() {
  return {
    start: vi.fn(async () => {}),
    current: vi.fn(
      () => ({ id: ID, messages: [] }) as unknown as ReturnType<ConversationSession['current']>
    ),
    list: vi.fn(() => []),
    newChat: vi.fn(async () => {}),
    open: vi.fn(async () => {}),
    remove: vi.fn(async () => {}),
    addMessage: vi.fn(),
    setScene: vi.fn(),
    setPrompt: vi.fn(),
    log: vi.fn((): readonly LogEntry[] => []),
    addLog: vi.fn(),
    idle: vi.fn(async () => {})
  } satisfies ConversationSession
}

function setup(running = false) {
  const session = fakeSession()
  const run = vi.fn()
  const state = { running, clock: 0 }
  const controls = createConversationControls({
    session,
    isRunning: () => state.running,
    run,
    now: () => state.clock
  })
  return { session, run, state, controls }
}

describe('conversation controls', () => {
  it('records the prompt as a user message, then starts the run', () => {
    const { session, run, controls } = setup()
    controls.sendPrompt('add a cube')
    expect(session.addMessage).toHaveBeenCalledWith('user', 'add a cube', undefined)
    expect(run).toHaveBeenCalledWith('add a cube', undefined)
    expect(session.addMessage.mock.invocationCallOrder[0]).toBeLessThan(
      run.mock.invocationCallOrder[0]
    )
  })

  it('passes a reference image to the message and the run (8.1)', () => {
    const { session, run, controls } = setup()
    const image = { mediaType: 'image/png' as const, bytes: Uint8Array.from([0x89, 0x50]) }
    controls.sendPrompt('like this', image)
    expect(session.addMessage).toHaveBeenCalledWith('user', 'like this', image)
    expect(run).toHaveBeenCalledWith('like this', image)
  })

  it('refuses a request during a run or its prompt card (6.2)', () => {
    const { session, run, controls } = setup(true)
    expect(() => controls.sendPrompt('second')).toThrow(/run to end/)
    expect(session.addMessage).not.toHaveBeenCalled()
    expect(run).not.toHaveBeenCalled()
  })

  it('switches to a new chat or a stored conversation when no run is going', async () => {
    const { session, controls } = setup()
    await controls.newConversation()
    await controls.openConversation(ID)
    expect(session.newChat).toHaveBeenCalledOnce()
    expect(session.open).toHaveBeenCalledWith(ID)
  })

  it('deletes a conversation when no run is going, and not during one (12.1)', async () => {
    const { session, controls } = setup()
    await controls.deleteConversation(ID)
    expect(session.remove).toHaveBeenCalledWith(ID)
    const busy = setup(true)
    await expect(busy.controls.deleteConversation(ID)).rejects.toThrow(/run/)
    expect(busy.session.remove).not.toHaveBeenCalled()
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
    expect(() => controls.rollback('toolu_a')).toThrow(/chat to open/)
    expect(session.setScene).not.toHaveBeenCalled()
    expect(session.addLog).not.toHaveBeenCalled()
    expect(run).not.toHaveBeenCalled()
    finish()
    await opening
    controls.sendPrompt('add a cube')
    expect(run).toHaveBeenCalledWith('add a cube', undefined)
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

  it('stores the confirmed prompt with the request, only in the chat it was sent in (6.4)', () => {
    const { session, controls } = setup()
    controls.promptConfirmed('## Goal\nA cube')
    expect(session.setPrompt).not.toHaveBeenCalled()
    controls.sendPrompt('add a cube')
    controls.promptConfirmed('## Goal\nA cube')
    expect(session.setPrompt).toHaveBeenCalledWith('## Goal\nA cube')
    session.current.mockReturnValue({ id: OTHER } as ReturnType<ConversationSession['current']>)
    controls.promptConfirmed('## Goal\nA sphere')
    expect(session.setPrompt).toHaveBeenCalledOnce()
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

describe('conversation controls writing the action log', () => {
  const add: AgentEvent = {
    type: 'tool',
    name: 'mcp__scene__add_primitive',
    target: 'Crate',
    shape: 'box',
    toolUseId: 'toolu_1'
  }

  function started() {
    const ready = setup()
    ready.controls.sendPrompt('add a crate')
    ready.controls.record({ type: 'status', status: 'running' })
    return ready
  }

  it('logs each tool call with its time in the run, without its tool_use ids', () => {
    const { session, state, controls } = started()
    state.clock = 120
    controls.record(add)
    state.clock = 450
    controls.record({
      type: 'tool',
      name: 'mcp__scene__render_view',
      angle: 'top',
      parentToolUseId: 'toolu_agent'
    })
    controls.record({ type: 'status', status: 'done' })
    expect(session.addLog.mock.calls).toEqual([
      [
        {
          kind: 'tool',
          after: 0,
          runMs: 120,
          name: 'mcp__scene__add_primitive',
          target: 'Crate',
          shape: 'box'
        }
      ],
      [{ kind: 'tool', after: 0, runMs: 450, name: 'mcp__scene__render_view', angle: 'top' }]
    ])
  })

  it("logs compare_reference's verdict and notes (8.2)", () => {
    const { session, state, controls } = started()
    state.clock = 700
    controls.record({
      type: 'tool',
      name: 'mcp__scene__compare_reference',
      verdict: 'differs',
      notes: 'Lid too flat.',
      toolUseId: 'toolu_1'
    })
    expect(session.addLog.mock.calls).toEqual([
      [
        {
          kind: 'tool',
          after: 0,
          runMs: 700,
          name: 'mcp__scene__compare_reference',
          verdict: 'differs',
          notes: 'Lid too flat.'
        }
      ]
    ])
  })

  describe('the scene after each step (10.1)', () => {
    const scene = (name: string): SceneDocument =>
      ({
        ...emptyScene,
        objects: [
          {
            id: name,
            name,
            geometry: { kind: 'box', width: 1, height: 1, depth: 1 },
            position: [0, 0, 0],
            rotation: [0, 0, 0],
            scale: [1, 1, 1],
            color: '#cccccc'
          }
        ]
      }) as SceneDocument
    const tool = (toolUseId: string): AgentEvent => ({ ...add, toolUseId })

    it('keeps the scene a call made in its entry, in call order, whichever comes first', () => {
      const { session, controls } = started()
      controls.record(tool('toolu_a'))
      controls.record(tool('toolu_b'))
      controls.record({ type: 'scene', scene: scene('A'), toolUseId: 'toolu_a' })
      controls.record({ type: 'scene', scene: scene('B'), toolUseId: 'toolu_b' })
      // b's result first: a still waits, so nothing is written.
      controls.record({ type: 'toolResult', toolUseId: 'toolu_b', isError: false } as AgentEvent)
      expect(session.addLog).not.toHaveBeenCalled()
      controls.record({ type: 'toolResult', toolUseId: 'toolu_a', isError: false } as AgentEvent)
      expect(
        session.addLog.mock.calls.map(([e]) => (e as { scene?: SceneDocument }).scene)
      ).toEqual([scene('A'), scene('B')])
    })

    it('logs a refused call and a call cut off by the run end without a scene', () => {
      const { session, controls } = started()
      controls.record(tool('toolu_a'))
      controls.record({ type: 'toolResult', toolUseId: 'toolu_a', isError: true } as AgentEvent)
      controls.record(tool('toolu_b'))
      controls.record({ type: 'status', status: 'stopped' })
      expect(session.addLog.mock.calls.map(([e]) => e.kind)).toEqual(['tool', 'tool', 'stopped'])
      expect(session.addLog.mock.calls.some(([e]) => 'scene' in e)).toBe(false)
    })

    it('names the call in an entry with a scene, for a rollback (10.2)', () => {
      const { session, controls } = started()
      controls.record(tool('toolu_a'))
      controls.record({ type: 'scene', scene: scene('A'), toolUseId: 'toolu_a' })
      controls.record({ type: 'toolResult', toolUseId: 'toolu_a', isError: false })
      expect(session.addLog.mock.calls[0]?.[0]).toMatchObject({
        scene: scene('A'),
        toolUseId: 'toolu_a'
      })
    })

    describe('rollback (10.2)', () => {
      const logged = (session: ReturnType<typeof fakeSession>) =>
        session.log.mockReturnValue([
          { kind: 'tool', after: 1, runMs: 1, name: 'mcp__scene__list_objects' },
          { kind: 'tool', after: 1, runMs: 2, name: 'x', scene: scene('A'), toolUseId: 'toolu_a' },
          { kind: 'tool', after: 1, runMs: 3, name: 'x', scene: scene('B'), toolUseId: 'toolu_b' }
        ])

      it('sets the scene of the named step and logs the rollback', () => {
        const { session, controls } = setup()
        logged(session)
        expect(controls.rollback('toolu_a')).toEqual(scene('A'))
        expect(session.setScene).toHaveBeenCalledExactlyOnceWith(scene('A'))
        expect(session.addLog).toHaveBeenCalledExactlyOnceWith({
          kind: 'rollback',
          toolUseId: 'toolu_a'
        })
      })

      it('refuses a step without a scene, and during a run', () => {
        const { session, state, controls } = setup()
        logged(session)
        expect(() => controls.rollback('toolu_x')).toThrow(/no saved scene/)
        state.running = true
        expect(() => controls.rollback('toolu_a')).toThrow(/run to end/)
        expect(session.setScene).not.toHaveBeenCalled()
        expect(session.addLog).not.toHaveBeenCalled()
      })
    })

    it('keeps the scene of a call stopped after it changed the scene', () => {
      const { session, controls } = started()
      controls.record(tool('toolu_a'))
      controls.record({ type: 'scene', scene: scene('A'), toolUseId: 'toolu_a' })
      controls.record({ type: 'status', status: 'stopped' })
      expect(session.addLog.mock.calls[0]?.[0]).toMatchObject({ kind: 'tool', scene: scene('A') })
    })

    it('writes a call that changes nothing at once, behind a waiting edit', () => {
      const { session, controls } = started()
      controls.record({ type: 'tool', name: 'mcp__scene__list_objects', toolUseId: 'toolu_l' })
      expect(session.addLog).toHaveBeenCalledTimes(1)
      controls.record(tool('toolu_a'))
      controls.record({
        type: 'tool',
        name: 'mcp__scene__render_view',
        angle: 'top',
        toolUseId: 'toolu_r'
      })
      expect(session.addLog).toHaveBeenCalledTimes(1)
    })

    it('gives a window that loads mid-run the steps still waiting for their result', () => {
      const { session, controls } = started()
      const written = {
        kind: 'tool',
        after: 1,
        runMs: 0,
        name: 'mcp__scene__list_objects'
      } as const
      session.log.mockReturnValue([written])
      controls.record(tool('toolu_a'))
      controls.record({ type: 'scene', scene: scene('A'), toolUseId: 'toolu_a' })
      controls.record({ type: 'tool', name: 'mcp__scene__render_view', toolUseId: 'toolu_r' })
      // Call ids and the scene so far: the window's later events still find the rows (10.2).
      expect(controls.log()).toEqual([
        written,
        expect.objectContaining({
          name: 'mcp__scene__add_primitive',
          toolUseId: 'toolu_a',
          scene: scene('A')
        }),
        expect.objectContaining({ name: 'mcp__scene__render_view', toolUseId: 'toolu_r' })
      ])
      expect(controls.log()[2]).not.toHaveProperty('scene')
      // Once written, a step comes from the session's log only.
      controls.record({ type: 'toolResult', toolUseId: 'toolu_a', isError: false })
      expect(controls.log()).toEqual([written])
    })
  })

  it('logs a stopped run with its time', () => {
    const { session, state, controls } = started()
    state.clock = 900
    controls.record({ type: 'status', status: 'stopped' })
    expect(session.addLog).toHaveBeenCalledExactlyOnceWith({ kind: 'stopped', runMs: 900 })
  })

  it.each(['error', 'limit'] as const)(
    'logs a run that ended as %s as failed, with its last error as the reason',
    (status) => {
      const { session, state, controls } = started()
      controls.record({ type: 'error', message: 'Rate limited' })
      controls.record({ type: 'error', message: 'Login expired' })
      state.clock = 70
      controls.record({ type: 'status', status })
      expect(session.addLog).toHaveBeenCalledExactlyOnceWith({
        kind: 'failed',
        runMs: 70,
        reason: 'Login expired'
      })
    }
  )

  it('logs a run refused by the limit with the reset time of its last limit event (5.7)', () => {
    const { session, state, controls } = started()
    controls.record({ type: 'limit', status: 'allowed', resetsAt: 1797800000 })
    controls.record({ type: 'limit', status: 'rejected', resetsAt: 1797801000 })
    controls.record({ type: 'error', message: 'Rate limited' })
    state.clock = 70
    controls.record({ type: 'status', status: 'limit' })
    expect(session.addLog).toHaveBeenCalledExactlyOnceWith({
      kind: 'limit',
      runMs: 70,
      resetsAt: 1797801000
    })
  })

  it('does not carry a reset time over to the next run', () => {
    const { session, state, controls } = started()
    controls.record({ type: 'limit', status: 'rejected', resetsAt: 1797801000 })
    controls.record({ type: 'status', status: 'error' })
    controls.sendPrompt('again')
    controls.record({ type: 'status', status: 'running' })
    controls.record({ type: 'error', message: 'Rate limited' })
    state.clock = 70
    controls.record({ type: 'status', status: 'limit' })
    expect(session.addLog).toHaveBeenLastCalledWith({
      kind: 'failed',
      runMs: 70,
      reason: 'Rate limited'
    })
  })

  it('keeps logging a run that waits for an answer', () => {
    const { session, state, controls } = started()
    controls.record({ type: 'status', status: 'waiting' })
    controls.record({ type: 'status', status: 'running' })
    state.clock = 900
    controls.record({ type: 'status', status: 'stopped' })
    expect(session.addLog).toHaveBeenCalledExactlyOnceWith({ kind: 'stopped', runMs: 900 })
  })

  it('logs nothing before a run is running or for another conversation', () => {
    const { session, controls } = setup()
    controls.sendPrompt('add a crate')
    controls.record(add)
    controls.record({ type: 'status', status: 'running' })
    session.current.mockReturnValue({ id: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d' } as ReturnType<
      ConversationSession['current']
    >)
    controls.record(add)
    expect(session.addLog).not.toHaveBeenCalled()
  })
})
