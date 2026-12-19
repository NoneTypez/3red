import { describe, expect, it } from 'vitest'
import { fogRange, frameDistance } from './view'

describe('scene view framing', () => {
  it('fits the bounding sphere with a margin, the narrower field of view deciding', () => {
    // Tall view: the vertical 50 degree field decides.
    const tall = frameDistance(1, 50, 2)
    expect(tall).toBeCloseTo(1.6 / Math.sin((25 * Math.PI) / 180))
    // Narrow view (aspect 0.5): the horizontal field is narrower, so the camera backs off.
    expect(frameDistance(1, 50, 0.5)).toBeGreaterThan(tall)
    // Twice the radius, twice the distance.
    expect(frameDistance(2, 50, 2)).toBeCloseTo(tall * 2)
  })

  it('never frames tighter than a 0.5 radius', () => {
    expect(frameDistance(0.01, 50, 2)).toBeCloseTo(frameDistance(0.5, 50, 2))
  })

  it('fades the floor from just before the target out to twice its distance', () => {
    expect(fogRange(10)).toEqual({ near: 8, far: 20 })
  })
})
