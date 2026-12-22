import { describe, expect, it } from 'vitest'
import {
  agentEventSchema,
  answerSchema,
  busy,
  confirmPromptSchema,
  IPC,
  inRun,
  openConversationSchema,
  promptSchema,
  questionsSchema,
  viewRenderReplySchema,
  viewRenderRequestSchema
} from './ipc'

const REQUEST_ID = '9d0c2b1a-4e5f-4a6b-8c7d-0e1f2a3b4c5d'

describe('IPC contract', () => {
  it('counts running and waiting as a run in progress, and nothing else', () => {
    const statuses = [
      'idle',
      'running',
      'waiting',
      'done',
      'stopped',
      'error',
      'limit',
      'formatting',
      'confirm'
    ] as const
    expect(statuses.filter(inRun)).toEqual(['running', 'waiting'])
    expect(statuses.filter(busy)).toEqual(['running', 'waiting', 'formatting', 'confirm'])
  })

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
      { type: 'tool', name: 'mcp__scene__render_view', toolUseId: 'toolu_1', angle: 'top' },
      { type: 'snapshot', toolUseId: 'toolu_1', png: 'iVBORw0KGgo=' },
      {
        type: 'conversation',
        id: '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f',
        messages: [{ role: 'user', text: 'add a cube', at: '2026-12-19T20:00:00.000Z' }],
        log: [{ kind: 'stopped', after: 1, runMs: 900 }]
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
      { type: 'tool', name: 'mcp__scene__render_view', angle: 'isometric' },
      { type: 'tool', name: 'mcp__scene__render_view', toolUseId: '' },
      { type: 'snapshot', toolUseId: 'toolu_1' },
      { type: 'snapshot', toolUseId: '', png: 'iVBORw0KGgo=' },
      { type: 'snapshot', toolUseId: 'toolu_1', png: 'iVBORw0KGgo=', extra: 1 },
      { type: 'conversation', id: '../x', messages: [], log: [] },
      { type: 'conversation', id: '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f', messages: [] },
      {
        type: 'conversation',
        id: '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f',
        messages: [{ role: 'system', text: 'x', at: 'now' }],
        log: []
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

  it('accepts a render request with an angle and the scene, and nothing else', () => {
    const request = { requestId: REQUEST_ID, angle: 'front', document: { objects: [] } }
    expect(viewRenderRequestSchema.parse(request)).toEqual(request)
    for (const payload of [
      { ...request, angle: 'isometric' },
      { ...request, requestId: 'x' },
      { requestId: REQUEST_ID, angle: 'front' },
      { ...request, extra: true },
      null
    ]) {
      expect(viewRenderRequestSchema.safeParse(payload).success).toBe(false)
    }
  })

  it('accepts a render reply with a png or an error, and nothing else', () => {
    for (const reply of [
      { requestId: REQUEST_ID, png: 'iVBORw0KGgo=' },
      { requestId: REQUEST_ID, error: 'WebGL context lost' }
    ]) {
      expect(viewRenderReplySchema.parse(reply)).toEqual(reply)
    }
    for (const payload of [
      { requestId: REQUEST_ID },
      { requestId: REQUEST_ID, png: 'x', error: 'y' },
      { requestId: REQUEST_ID, error: '' },
      { requestId: REQUEST_ID, error: 'x'.repeat(501) },
      { requestId: 'x', png: 'iVBORw0KGgo=' }
    ]) {
      expect(viewRenderReplySchema.safeParse(payload).success).toBe(false)
    }
  })
})

const option = (label: string) => ({ label, description: `${label} option` })
const lockQuestion = {
  question: 'What kind of lock should the chest have?',
  header: 'Lock',
  options: [option('Simple hasp'), option('Padlock')]
}

describe('agent questions (5.4)', () => {
  it('accepts the SDK question shape and drops option previews', () => {
    const parsed = questionsSchema.parse([
      { ...lockQuestion, options: [{ ...option('Hasp'), preview: '<b>x</b>' }, option('None')] }
    ])
    expect(parsed[0].options[0]).toEqual(option('Hasp'))
  })

  it('takes 1-4 questions with 2-4 options each', () => {
    const many = (n: number) => Array.from({ length: n }, () => lockQuestion)
    expect(questionsSchema.safeParse(many(0)).success).toBe(false)
    expect(questionsSchema.safeParse(many(4)).success).toBe(true)
    expect(questionsSchema.safeParse(many(5)).success).toBe(false)
    const withOptions = (n: number) => [
      { ...lockQuestion, options: Array.from({ length: n }, (_, i) => option(`O${i}`)) }
    ]
    expect(questionsSchema.safeParse(withOptions(1)).success).toBe(false)
    expect(questionsSchema.safeParse(withOptions(5)).success).toBe(false)
  })

  it('carries a question event', () => {
    const event = { type: 'question', id: REQUEST_ID, questions: [lockQuestion] }
    expect(agentEventSchema.parse(event)).toEqual(event)
  })

  it('takes one non-empty answer per question for a uuid', () => {
    expect(answerSchema.parse({ id: REQUEST_ID, answers: [' Padlock '] })).toEqual({
      id: REQUEST_ID,
      answers: ['Padlock']
    })
    expect(answerSchema.safeParse({ id: REQUEST_ID, answers: ['  '] }).success).toBe(false)
    expect(answerSchema.safeParse({ id: 'x', answers: ['Padlock'] }).success).toBe(false)
    expect(answerSchema.safeParse({ id: REQUEST_ID, answers: [] }).success).toBe(false)
    // A typed answer may be as long as a prompt (review r1).
    expect(answerSchema.safeParse({ id: REQUEST_ID, answers: ['a'.repeat(20_000)] }).success).toBe(
      true
    )
    expect(answerSchema.safeParse({ id: REQUEST_ID, answers: ['a'.repeat(20_001)] }).success).toBe(
      false
    )
  })
})

describe('prompt card (6.2)', () => {
  it('carries the formatted prompt and its assumptions', () => {
    const event = {
      type: 'prompt',
      id: REQUEST_ID,
      prompt: '## Goal',
      assumptions: 'Assumptions: none'
    }
    expect(agentEventSchema.parse(event)).toEqual(event)
    expect(agentEventSchema.safeParse({ ...event, prompt: '' }).success).toBe(false)
  })

  it('confirms a prompt with 1 to 20 000 characters', () => {
    expect(confirmPromptSchema.parse({ id: REQUEST_ID, text: ' go ' })).toEqual({
      id: REQUEST_ID,
      text: 'go'
    })
    expect(confirmPromptSchema.safeParse({ id: REQUEST_ID, text: '  ' }).success).toBe(false)
    expect(
      confirmPromptSchema.safeParse({ id: REQUEST_ID, text: 'a'.repeat(20_001) }).success
    ).toBe(false)
    expect(confirmPromptSchema.safeParse({ id: 'x', text: 'go' }).success).toBe(false)
  })
})
