import { BoxGeometry, Matrix4, SphereGeometry, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { axisScale, boxUv, TEXTURE_SIZE, texturePixels } from './texture'

const noise = { pattern: 'noise', color2: '#204060', scale: 1 } as const

describe('texturePixels', () => {
  it('draws 64x64 opaque pixels between the two colours, the same on every call', () => {
    const pixels = texturePixels(noise, '#a08060')
    expect(pixels).toHaveLength(TEXTURE_SIZE * TEXTURE_SIZE * 4)
    expect(texturePixels(noise, '#a08060')).toEqual(pixels)
    const colours = new Set<string>()
    for (let i = 0; i < pixels.length; i += 4) {
      expect(pixels[i + 3]).toBe(255)
      // Red runs from 0xa0 down to 0x20, the other channels follow it.
      expect(pixels[i]).toBeGreaterThanOrEqual(0x20)
      expect(pixels[i]).toBeLessThanOrEqual(0xa0)
      colours.add(`${pixels[i]},${pixels[i + 1]},${pixels[i + 2]}`)
    }
    expect([...colours].sort()).toEqual(['160,128,96', '32,64,96', '75,85,96', '117,107,96'].sort())
  })
})

/** The UV of each vertex as [u, v] pairs. */
function uvs(geometry: ReturnType<typeof boxUv>): [number, number][] {
  const uv = geometry.getAttribute('uv')
  return Array.from({ length: uv.count }, (_, i) => [uv.getX(i), uv.getY(i)])
}

describe('boxUv', () => {
  it('lays one UV unit per world unit on every face of a scaled box', () => {
    const geometry = boxUv(new BoxGeometry(1, 1, 1), [2, 3, 4])
    expect(geometry.index).toBeNull()
    const position = geometry.getAttribute('position')
    const uv = uvs(geometry)
    for (let i = 0; i < position.count; i++) {
      const p = new Vector3().fromBufferAttribute(position, i).multiply(new Vector3(2, 3, 4))
      // Each corner's UV is two of its scaled coordinates: the box spans 2 x 3 x 4 units.
      const scaled = [p.x, p.y, p.z].map((c) => Number(c.toFixed(6)))
      for (const c of uv[i]) expect(scaled).toContain(Number(c.toFixed(6)))
    }
    const spans = [0, 1].map((axis) => {
      const values = uv.map((pair) => pair[axis])
      return Math.max(...values) - Math.min(...values)
    })
    expect(spans[0]).toBeCloseTo(4)
    expect(spans[1]).toBeCloseTo(4)
  })

  it('gives a sphere its own vertices per triangle, so faces of different sides share no UV', () => {
    const sphere = new SphereGeometry(1, 12, 8)
    const geometry = boxUv(sphere, [1, 1, 1])
    expect(geometry.index).toBeNull()
    expect(geometry.getAttribute('position').count).toBe(sphere.index?.count)
    for (const [u, v] of uvs(geometry)) {
      expect(Math.abs(u)).toBeLessThanOrEqual(1 + 1e-6)
      expect(Math.abs(v)).toBeLessThanOrEqual(1 + 1e-6)
    }
  })

  it('leaves the source geometry unchanged', () => {
    const source = new BoxGeometry(1, 1, 1)
    const before = Array.from(source.getAttribute('uv').array)
    boxUv(source, [5, 5, 5])
    expect(Array.from(source.getAttribute('uv').array)).toEqual(before)
  })
})

describe('axisScale', () => {
  it('reads the stretch of each local axis through a rotation', () => {
    const world = new Matrix4().makeRotationY(Math.PI / 3).scale(new Vector3(2, 3, 4))
    const [x, y, z] = axisScale(world)
    expect(x).toBeCloseTo(2)
    expect(y).toBeCloseTo(3)
    expect(z).toBeCloseTo(4)
  })
})
