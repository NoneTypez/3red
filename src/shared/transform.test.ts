import { describe, expect, it } from 'vitest'
import {
  decompose,
  type HierarchyNode,
  keepWorldUnder,
  localMatrix,
  matchesWorld,
  worldPosition
} from './transform'

const node = (id: string, fields: Partial<HierarchyNode> = {}): HierarchyNode => ({
  id,
  position: [0, 0, 0],
  rotation: [0, 0, 0],
  scale: [1, 1, 1],
  ...fields
})

describe('hierarchy math', () => {
  it('places a child by its parent: moved, turned and scaled', () => {
    const nodes = [
      node('g', { position: [1, 0, 0], rotation: [0, Math.PI / 2, 0], scale: [2, 2, 2] }),
      node('c', { parent: 'g', position: [1, 0, 0] })
    ]
    // Local +X turned 90 degrees about Y points to world -Z, twice as far.
    const [x, y, z] = worldPosition(nodes, 'c')
    expect(x).toBeCloseTo(1)
    expect(y).toBeCloseTo(0)
    expect(z).toBeCloseTo(-2)
  })

  it('keeps the world transform under a new parent, rounded to 6 places', () => {
    const nodes = [
      node('g', { position: [1, 0, 0], rotation: [0, Math.PI / 2, 0], scale: [2, 2, 2] }),
      node('c', { position: [1, 0, -2], rotation: [0, Math.PI / 2, 0], scale: [2, 4, 2] })
    ]
    expect(keepWorldUnder(nodes, 'c', 'g')).toEqual({
      position: [1, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 2, 1]
    })
  })

  it('gives the world transform when the parent becomes the scene root', () => {
    const nodes = [
      node('g', { position: [0, 3, 0], scale: [0.5, 0.5, 0.5] }),
      node('c', { parent: 'g', position: [2, 0, 0] })
    ]
    expect(keepWorldUnder(nodes, 'c', null)).toEqual({
      position: [1, 3, 0],
      rotation: [0, 0, 0],
      scale: [0.5, 0.5, 0.5]
    })
  })

  it('drops float noise and negative zero', () => {
    const t = decompose(
      localMatrix({ position: [0.1 + 0.2, -0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] })
    )
    expect(t.position).toEqual([0.3, 0, 0])
    expect(Object.is(t.position[1], -0)).toBe(false)
  })

  it('keeps the own rotation numbers when the rotation does not change relative to the parent', () => {
    const nodes = [
      node('g', { position: [1, 0, 0] }),
      node('c', { position: [0, 0, 2], rotation: [0, Math.PI, 0], scale: [1, 2, 1] }),
      node('d', { rotation: [0, 2, 0] })
    ]
    expect(keepWorldUnder(nodes, 'c', 'g')).toEqual({
      position: [-1, 0, 2],
      rotation: [0, Math.PI, 0],
      scale: [1, 2, 1]
    })
    expect(keepWorldUnder(nodes, 'd', 'g').rotation).toEqual([0, 2, 0])
  })

  it('picks the Euler triple closest to the old one when the rotation changes', () => {
    const nodes = [node('g', { rotation: [0, 1, 0] }), node('c', { rotation: [0, Math.PI, 0] })]
    const [x, y, z] = keepWorldUnder(nodes, 'c', 'g').rotation
    expect(x).toBe(0)
    expect(y).toBeCloseTo(Math.PI - 1, 6)
    expect(z).toBe(0)
  })

  it('takes a small real turn of the parent into account', () => {
    const nodes = [node('g', { rotation: [0, 1e-4, 0] }), node('c', { rotation: [0, 0.5, 0] })]
    expect(keepWorldUnder(nodes, 'c', 'g').rotation[1]).toBeCloseTo(0.5 - 1e-4, 6)
  })
})

describe('matchesWorld (4.5)', () => {
  it('is true when the kept transform places the node exactly', () => {
    const nodes = [
      node('p', { position: [1, 2, 3], rotation: [0, 0.5, 0], scale: [2, 2, 2] }),
      node('a', { position: [0, 1, 0], rotation: [0.3, 0, 0] })
    ]
    expect(matchesWorld(nodes, 'a', 'p', keepWorldUnder(nodes, 'a', 'p'))).toBe(true)
  })

  it('is false for a turned node under an unequal scale (a shear)', () => {
    const nodes = [node('p', { scale: [2, 1, 1] }), node('a', { rotation: [0, 0, Math.PI / 4] })]
    expect(matchesWorld(nodes, 'a', 'p', keepWorldUnder(nodes, 'a', 'p'))).toBe(false)
  })
})
