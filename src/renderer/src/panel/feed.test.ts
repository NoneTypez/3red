import { describe, expect, it } from 'vitest'
import type { SceneDocument, SceneObject } from '../../../shared/scene'
import type { FeedLine } from '../agent/store'
import { feedRows, objectOfRow } from './feed'

const line = (id: number, kind: FeedLine['kind'], text = '', extra: Partial<FeedLine> = {}) => ({
  id,
  kind,
  text,
  ...extra
})

describe('feed rows', () => {
  it('shows a saved export, which is no step of the running run (7.2)', () => {
    const rows = feedRows(
      [
        line(0, 'tool', 'mcp__scene__add_primitive', { runMs: 5_000, shape: 'box' }),
        line(1, 'export', 'crate.glb', { errors: 0, warnings: 2 })
      ],
      0
    )
    expect(rows[1]).toEqual({ id: 1, kind: 'export', name: 'crate.glb', errors: 0, warnings: 2 })
    // An OBJ or STL carries no counts (9.1): none is made up.
    const [plain] = feedRows([line(0, 'export', 'crate.obj')], null)
    expect(plain).toEqual({
      id: 0,
      kind: 'export',
      name: 'crate.obj',
      errors: undefined,
      warnings: undefined
    })
    expect(rows[0]).toMatchObject({ kind: 'tool', current: true })
  })

  it('keeps tool calls and run ends, and leaves chat lines out', () => {
    const rows = feedRows(
      [
        line(0, 'user', 'add a chest'),
        line(1, 'tool', 'mcp__scene__add_primitive', {
          runMs: 5_000,
          target: 'Chest base',
          shape: 'box'
        }),
        line(2, 'text', 'Adding.'),
        line(3, 'error', 'Boom'),
        line(4, 'stopped', '', { runMs: 41_000 }),
        line(5, 'failed', 'Boom', { runMs: 2_000 }),
        line(6, 'limit', '', { runMs: 43_000, resetsAt: 1797801000 })
      ],
      null
    )
    expect(rows.map((row) => [row.id, row.kind])).toEqual([
      [1, 'tool'],
      [4, 'stopped'],
      [5, 'failed'],
      [6, 'limit']
    ])
    expect(rows[0]).toMatchObject({
      action: 'add.box',
      icon: 'box',
      target: 'Chest base',
      runMs: 5_000,
      current: false
    })
    expect(rows[1]).toMatchObject({ runMs: 41_000 })
  })

  it('names the scene tools from the dictionary and other tools by their SDK name', () => {
    const rows = feedRows(
      [
        line(0, 'tool', 'mcp__scene__set_material'),
        line(1, 'tool', 'mcp__scene__transform_object'),
        line(2, 'tool', 'mcp__scene__remove_object'),
        line(3, 'tool', 'mcp__scene__list_objects'),
        line(8, 'tool', 'mcp__scene__rename_object'),
        line(9, 'tool', 'mcp__scene__duplicate'),
        line(4, 'tool', 'Skill'),
        line(6, 'tool', 'Agent'),
        line(7, 'tool', 'AskUserQuestion'),
        line(5, 'tool', 'toString')
      ],
      null
    )
    expect(
      rows.map((row) => (row.kind === 'tool' ? [row.action, row.icon, row.name] : []))
    ).toEqual([
      ['setMaterial', 'paint', 'mcp__scene__set_material'],
      ['transform', 'move', 'mcp__scene__transform_object'],
      ['remove', undefined, 'mcp__scene__remove_object'],
      ['list', undefined, 'mcp__scene__list_objects'],
      ['rename', undefined, 'mcp__scene__rename_object'],
      ['duplicate', undefined, 'mcp__scene__duplicate'],
      [null, undefined, 'Skill'],
      ['agent', undefined, 'Agent'],
      ['ask', 'ask', 'AskUserQuestion'],
      [null, undefined, 'toString']
    ])
  })

  it.each(['box', 'sphere', 'cylinder', 'cone', 'torus', 'plane'] as const)(
    'names add_primitive by its shape: %s',
    (shape) => {
      const [row] = feedRows([line(0, 'tool', 'mcp__scene__add_primitive', { shape })], null)
      expect(row).toMatchObject({ action: `add.${shape}`, icon: 'box' })
    }
  )

  it('shows add_primitive without a known shape by its SDK name', () => {
    const [row] = feedRows([line(0, 'tool', 'mcp__scene__add_primitive')], null)
    expect(row).toMatchObject({ action: null, icon: undefined, name: 'mcp__scene__add_primitive' })
  })

  it('marks the last tool of a run that ended done', () => {
    const lines = [
      line(0, 'tool', 'mcp__scene__add_primitive'),
      line(1, 'tool', 'mcp__scene__add_primitive')
    ]
    const last = (doneFirstLineId: number | null, all = lines) =>
      feedRows(all, null, doneFirstLineId).map((row) => row.kind === 'tool' && row.last)
    expect(last(0)).toEqual([false, true])
    expect(last(1)).toEqual([false, true])
    // Not done, or the done run had no tool: its last row is an earlier run's step.
    expect(last(null)).toEqual([false, false])
    expect(last(2)).toEqual([false, false])
    expect(feedRows(lines, 0, null).map((row) => row.kind === 'tool' && row.last)).toEqual([
      false,
      false
    ])
  })

  it('marks the last tool of the running run as the current step', () => {
    const lines = [
      line(0, 'tool', 'mcp__scene__add_primitive'),
      line(1, 'tool', 'mcp__scene__add_primitive')
    ]
    const current = (runFirstLineId: number | null, all = lines) =>
      feedRows(all, runFirstLineId).map((row) => row.kind === 'tool' && row.current)
    expect(current(0)).toEqual([false, true])
    // No run, or a run with no tool yet: the last tool belongs to an earlier run.
    expect(current(null)).toEqual([false, false])
    expect(current(2)).toEqual([false, false])
    // A run end after the tool: no current step.
    expect(current(0, [...lines, line(2, 'stopped')])).toEqual([false, false, false])
  })

  it('names the boolean operation from the dictionary, without an icon (4.5)', () => {
    const rows = feedRows(
      [
        line(0, 'tool', 'mcp__scene__boolean', { target: 'Crate', operation: 'subtract' }),
        line(1, 'tool', 'mcp__scene__boolean', { target: 'Crate' })
      ],
      null
    )
    expect(rows[0]).toMatchObject({ action: 'boolean.subtract', target: 'Crate' })
    expect(rows[0]).not.toHaveProperty('icon', expect.anything())
    expect(rows[1]).toMatchObject({ action: null })
  })

  it('names render_view rows by their angle and carries the snapshot (4.6)', () => {
    const [row] = feedRows(
      [
        line(0, 'tool', 'mcp__scene__render_view', {
          angle: 'front',
          toolUseId: 'a',
          snapshot: 'data:image/png;base64,AAA'
        })
      ],
      null
    )
    expect(row).toMatchObject({
      kind: 'tool',
      action: 'view',
      angle: 'front',
      snapshot: 'data:image/png;base64,AAA'
    })
  })
})

it('names compare_reference rows by their verdict and carries the notes (8.2)', () => {
  const [row] = feedRows(
    [
      line(0, 'tool', 'mcp__scene__compare_reference', {
        verdict: 'differs',
        notes: 'Lid too flat.'
      })
    ],
    null
  )
  expect(row).toMatchObject({
    kind: 'tool',
    action: 'compare',
    verdict: 'differs',
    notes: 'Lid too flat.'
  })
  expect(row).not.toHaveProperty('icon', expect.anything())
})

it('shows a rollback with the row of its step, as no step of a run (10.2)', () => {
  const rows = feedRows(
    [
      line(0, 'tool', 'mcp__scene__add_primitive', {
        shape: 'box',
        target: 'Crate',
        toolUseId: 'toolu_a',
        restorable: true
      }),
      line(1, 'tool', 'mcp__scene__list_objects'),
      line(2, 'rollback', '', { toolUseId: 'toolu_a' }),
      line(3, 'rollback', '', { toolUseId: 'toolu_gone' })
    ],
    null,
    0
  )
  expect(rows[0]).toMatchObject({ kind: 'tool', toolUseId: 'toolu_a', restorable: true })
  expect(rows[1]).toMatchObject({ kind: 'tool', restorable: false, last: true })
  expect(rows[2]).toEqual({ id: 2, kind: 'rollback', step: rows[0] })
  expect(rows[3]).toEqual({ id: 3, kind: 'rollback', step: null })
})

describe('objectOfRow', () => {
  const object = (id: string, name: string): SceneObject => ({
    id,
    name,
    kind: 'group',
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1]
  })
  const docOf = (...objects: SceneObject[]): SceneDocument => ({ objects })
  const rowOf = (extra: Partial<FeedLine>) =>
    feedRows([line(0, 'tool', 'mcp__scene__transform_object', extra)], null)[0]

  it('finds the object a tool row names, ignoring case and outer spaces', () => {
    expect(objectOfRow(docOf(object('a', 'Crate')), rowOf({ target: ' crate ' }))).toBe('a')
  })

  it('gives null when the object is gone, the row names none, or the row is render_view', () => {
    const doc = docOf(object('a', 'Crate'))
    expect(objectOfRow(doc, rowOf({ target: 'Barrel' }))).toBeNull()
    expect(objectOfRow(doc, rowOf({}))).toBeNull()
    expect(
      objectOfRow(
        doc,
        feedRows(
          [line(0, 'tool', 'mcp__scene__render_view', { target: 'Crate', angle: 'front' })],
          null
        )[0]
      )
    ).toBeNull()
    expect(objectOfRow(doc, feedRows([line(0, 'stopped')], null)[0])).toBeNull()
  })

  it('gives null when several objects share the name', () => {
    const doc = docOf(object('a', 'Crate'), object('b', 'Crate'))
    expect(objectOfRow(doc, rowOf({ target: 'Crate' }))).toBeNull()
  })
})
