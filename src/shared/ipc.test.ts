import { describe, expect, it } from 'vitest'
import { agentEventSchema, IPC, promptSchema } from './ipc'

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
      { type: 'tool', name: 'mcp__scene__add_box' }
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
      null
    ]) {
      expect(agentEventSchema.safeParse(event).success).toBe(false)
    }
  })
})
