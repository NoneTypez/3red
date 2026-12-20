import { describe, expect, it } from 'vitest'
import { pngHeader } from './test-png'
import { angleCamera, isSnapshotPng, SNAPSHOT_MAX_BASE64, SNAPSHOT_SIZE, viewAngles } from './view'

describe('angleCamera', () => {
  it('gives a unit direction for every angle', () => {
    for (const angle of viewAngles) {
      const [x, y, z] = angleCamera(angle).direction
      expect(Math.hypot(x, y, z)).toBeCloseTo(1, 10)
    }
  })

  it('looks at the named side, Y up for side views', () => {
    expect(angleCamera('front')).toEqual({ direction: [0, 0, 1], up: [0, 1, 0] })
    expect(angleCamera('back')).toEqual({ direction: [0, 0, -1], up: [0, 1, 0] })
    expect(angleCamera('right')).toEqual({ direction: [1, 0, 0], up: [0, 1, 0] })
    expect(angleCamera('left')).toEqual({ direction: [-1, 0, 0], up: [0, 1, 0] })
  })

  it('looks down from the top with -Z up and up from the bottom with +Z up', () => {
    expect(angleCamera('top')).toEqual({ direction: [0, 1, 0], up: [0, 0, -1] })
    expect(angleCamera('bottom')).toEqual({ direction: [0, -1, 0], up: [0, 0, 1] })
  })

  it('takes three-quarter from the default camera position (6, 5, 8)', () => {
    const length = Math.hypot(6, 5, 8)
    const { direction, up } = angleCamera('three-quarter')
    expect(direction[0]).toBeCloseTo(6 / length, 10)
    expect(direction[1]).toBeCloseTo(5 / length, 10)
    expect(direction[2]).toBeCloseTo(8 / length, 10)
    expect(up).toEqual([0, 1, 0])
  })
})

describe('isSnapshotPng', () => {
  it('accepts a PNG of the snapshot size', () => {
    expect(isSnapshotPng(pngHeader(SNAPSHOT_SIZE, SNAPSHOT_SIZE))).toBe(true)
  })

  it('rejects another size, other bytes, bad base64 and an oversized payload', () => {
    expect(isSnapshotPng(pngHeader(SNAPSHOT_SIZE - 1, SNAPSHOT_SIZE))).toBe(false)
    expect(isSnapshotPng(pngHeader(SNAPSHOT_SIZE, 512))).toBe(false)
    expect(isSnapshotPng(btoa('GIF89a this is not a png at all, honestly'))).toBe(false)
    expect(isSnapshotPng('***not base64***')).toBe(false)
    expect(isSnapshotPng('')).toBe(false)
    expect(
      isSnapshotPng(pngHeader(SNAPSHOT_SIZE, SNAPSHOT_SIZE).padEnd(SNAPSHOT_MAX_BASE64 + 4, 'A'))
    ).toBe(false)
  })
})
