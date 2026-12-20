import { describe, expect, it } from 'vitest'
import { easeOut, tweenProgress } from './motion'

describe('easing (4.7)', () => {
  it('eases out and clamps', () => {
    expect(easeOut(0)).toBe(0)
    expect(easeOut(1)).toBe(1)
    expect(easeOut(0.5)).toBe(0.875)
    expect(easeOut(-1)).toBe(0)
    expect(easeOut(2)).toBe(1)
  })

  it('gives the eased progress of a tween, done at once when it has no duration', () => {
    expect(tweenProgress(100, 0, 0)).toBe(1)
    expect(tweenProgress(125, 0, 250)).toBe(0.875)
    expect(tweenProgress(-5, 0, 250)).toBe(0)
  })
})
