import { describe, expect, it } from 'vitest'
import { conversationSchema, logEntrySchema } from './conversation'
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

describe('logEntrySchema', () => {
  it.each([
    [
      'a tool call',
      {
        kind: 'tool',
        after: 1,
        runMs: 120,
        name: 'mcp__scene__add_primitive',
        target: 'Crate',
        shape: 'box'
      }
    ],
    [
      'a boolean call',
      { kind: 'tool', after: 1, runMs: 5, name: 'mcp__scene__boolean', operation: 'subtract' }
    ],
    ['a render_view call', { kind: 'tool', after: 1, runMs: 5, name: 'x', angle: 'top' }],
    ['a stopped run', { kind: 'stopped', after: 1, runMs: 900 }],
    ['a failed run', { kind: 'failed', after: 1, runMs: 900, reason: '' }],
    ['a run refused by the limit', { kind: 'limit', after: 1, runMs: 900, resetsAt: 1797801000 }],
    ['a checked export', { kind: 'export', after: 2, name: 'Chest.glb', errors: 0, warnings: 3 }],
    ['an unchecked OBJ export (9.1)', { kind: 'export', after: 2, name: 'Chest.obj' }],
    [
      'an unchecked export',
      { kind: 'export', after: 0, name: 'a.glb', errors: null, warnings: null }
    ]
  ])('accepts %s', (_, entry) => {
    expect(logEntrySchema.safeParse(entry).success).toBe(true)
  })

  it.each([
    ['a snapshot', { kind: 'tool', after: 1, runMs: 5, name: 'x', png: 'iVBOR' }],
    ['a negative run time', { kind: 'stopped', after: 1, runMs: -1 }],
    ['a fractional message count', { kind: 'stopped', after: 0.5, runMs: 1 }],
    ['an unknown kind', { kind: 'error', after: 1, runMs: 1 }],
    ['a failed run without a reason', { kind: 'failed', after: 1, runMs: 1 }],
    ['a limit entry without its reset time', { kind: 'limit', after: 1, runMs: 1 }],
    ['an export without a name', { kind: 'export', after: 1, name: '', errors: 0, warnings: 0 }],
    [
      'an export with a run time',
      { kind: 'export', after: 1, runMs: 1, name: 'a', errors: 0, warnings: 0 }
    ]
  ])('rejects %s', (_, entry) => {
    expect(logEntrySchema.safeParse(entry).success).toBe(false)
  })
})
