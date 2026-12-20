import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { cameraGlide, createFraming, fogRange, frameDistance, sceneLights } from './view'

describe('scene view framing', () => {
  it('fits the bounding sphere with a margin, the narrower field of view deciding', () => {
    // Wide view (aspect 2): the vertical 50 degree field decides.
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

  it('frames each change until the owner moves the view', () => {
    const framing = createFraming()
    expect(framing.next(true, false)).toBe('default')
    expect(framing.next(false, true)).toBe('fit')
    framing.userMoved()
    expect(framing.next(false, true)).toBe('keep')
    // A resize keeps the owner's view too.
    expect(framing.next(false, false)).toBe('keep')
  })

  it('hands the view back when the scene becomes empty, not on a resize', () => {
    const framing = createFraming()
    framing.userMoved()
    expect(framing.next(true, false)).toBe('keep')
    expect(framing.next(true, true)).toBe('default')
    expect(framing.next(false, true)).toBe('fit')
  })

  it('frames the model again after a reset (a new conversation)', () => {
    const framing = createFraming()
    framing.userMoved()
    framing.reset()
    expect(framing.next(false, false)).toBe('fit')
  })
})

describe('scene lights', () => {
  it('lights the scene with an environment, so metals reflect something (4.3)', () => {
    // Tuned by eye on design/compare/material-*.png: gold reads as gold, olive stays olive.
    expect(sceneLights).toEqual({ environment: 0.4, sky: 0.8, sun: 2 })
  })
})

describe('camera glide (4.7)', () => {
  const at = (x: number) => ({ position: new Vector3(x, 0, 0), target: new Vector3(x, 0, 0) })

  it('is idle until started and after it ends', () => {
    const glide = cameraGlide()
    expect(glide.at(0)).toBeNull()
    glide.start(at(0), at(10), 0)
    expect(glide.at(125)?.position.x).toBeCloseTo(8.75)
    expect(glide.at(125)?.target.x).toBeCloseTo(8.75)
    expect(glide.at(250)?.position.x).toBe(10)
    expect(glide.at(251)).toBeNull()
  })

  it('stops at once when cancelled (the owner grabbed the camera)', () => {
    const glide = cameraGlide()
    glide.start(at(0), at(10), 0)
    glide.cancel()
    expect(glide.at(125)).toBeNull()
  })

  it('a new start begins from the given place', () => {
    const glide = cameraGlide()
    glide.start(at(0), at(10), 0)
    glide.start(at(5), at(-5), 100)
    expect(glide.at(100)?.position.x).toBe(5)
    expect(glide.at(350)?.position.x).toBe(-5)
  })
})
