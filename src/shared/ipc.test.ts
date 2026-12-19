import { describe, expect, it } from 'vitest'
import { agentEventSchema, IPC, openConversationSchema, promptSchema } from './ipc'

describe('IPC contract', () => {
  it('uses distinct, namespaced channel names', () => {
    const names = Object.values(IPC)
    expect(new Set(names).size).toBe(names.length)
    for (const name of names) expect(name.startsWith('3red:')).toBe(true)
  })

  it('accepts a prompt with text and rejects empty or extra fields', () => {
    expect(promptSchema.parse({ text: 'add a cube' })).toEqual({ text: 'add a cube' })
    expect(promptSchema.safeParse({ text: '   ' }).success).toBe(false)
    expect(promptSchema.safeParse({ text: 'x', admin: true }).success).toBe(false)
    expect(promptSchema.safeParse('add a cube').success).toBe(false)
  })

  it('accepts each known agent event', () => {
    for (const event of [
      { type: 'status', status: 'running' },
      { type: 'text', text: 'Added a cube.' },
      { type: 'error', message: 'Login expired' },
      { type: 'scene', scene: { objects: [] } },
      { type: 'tool', name: 'mcp__scene__add_primitive' },
      { type: 'tool', name: 'mcp__scene__add_primitive', target: 'Lid', shape: 'cone' },
      {
        type: 'conversation',
        id: '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f',
        messages: [{ role: 'user', text: 'add a cube', at: '2026-12-19T20:00:00.000Z' }]
      },
      {
        type: 'conversations',
        list: [
          {
            id: '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f',
            title: 'add a cube',
            updatedAt: '2026-12-19T20:00:00.000Z'
          }
        ]
      }
    ]) {
      expect(agentEventSchema.parse(event)).toEqual(event)
    }
  })

  it('rejects an invalid agent event', () => {
    for (const event of [
      { type: 'status', status: 'flying' },
      { type: 'shell', command: 'rm -rf /' },
      { type: 'text' },
      { type: 'text', text: 'hi', html: '<img onerror=alert(1)>' },
      { type: 'scene', scene: { objects: [{ id: 'a' }] } },
      { type: 'tool', name: '' },
      { type: 'tool', name: 'mcp__scene__add_primitive', shape: 'capsule' },
      { type: 'conversation', id: '../x', messages: [] },
      {
        type: 'conversation',
        id: '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f',
        messages: [{ role: 'system', text: 'x', at: 'now' }]
      },
      { type: 'conversations', list: [{ id: '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f', title: 't' }] },
      null
    ]) {
      expect(agentEventSchema.safeParse(event).success).toBe(false)
    }
  })

  it('accepts a stored conversation id to open and nothing else', () => {
    expect(openConversationSchema.parse({ id: '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f' })).toEqual({
      id: '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f'
    })
    for (const payload of [
      { id: '../x' },
      { id: '0B6F4C3E-8F1A-4D2B-9C5E-1A2B3C4D5E6F' },
      {},
      { id: '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f', x: 1 },
      null
    ]) {
      expect(openConversationSchema.safeParse(payload).success).toBe(false)
    }
  })
})
