import { describe, expect, it } from 'vitest'
import { conversationSchema } from './conversation'
import { emptyScene } from './scene'

const valid = {
  version: 1,
  id: '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f',
  title: '',
  createdAt: '2026-12-19T20:00:00.000Z',
  updatedAt: '2026-12-19T20:00:00.000Z',
  messages: [],
  scene: emptyScene
}

describe('conversationSchema', () => {
  it('accepts a new, empty conversation', () => {
    expect(conversationSchema.safeParse(valid).success).toBe(true)
  })

  it.each([
    ['an unknown format version', { version: 2 }],
    ['an id that is not a UUID', { id: '../x' }],
    ['an upper-case id', { id: '0B6F4C3E-8F1A-4D2B-9C5E-1A2B3C4D5E6F' }],
    ['a time that is not ISO 8601', { updatedAt: 'yesterday' }],
    ['an unknown message role', { messages: [{ role: 'system', text: 'x', at: valid.createdAt }] }],
    ['an invalid scene', { scene: { objects: [{ id: '' }] } }],
    ['an unknown field', { extra: true }]
  ])('rejects %s', (_, patch) => {
    expect(conversationSchema.safeParse({ ...valid, ...patch }).success).toBe(false)
  })
})
