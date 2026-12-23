import { BoxGeometry, Matrix4, SphereGeometry, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { texturePatterns } from './scene'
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

  /** Mix level of every pixel, row by row from the bottom: 0 = colour, 3 = color2 (black on white). */
  function levels(pattern: (typeof texturePatterns)[number]): number[][] {
    const pixels = texturePixels({ pattern, color2: '#000000', scale: 1 }, '#ffffff')
    return Array.from({ length: TEXTURE_SIZE }, (_, y) =>
      Array.from({ length: TEXTURE_SIZE }, (_, x) => {
        const level = 3 - (pixels[(y * TEXTURE_SIZE + x) * 4] as number) / 85
        expect(Number.isInteger(level) && level >= 0 && level <= 3).toBe(true)
        return level
      })
    )
  }
  const share = (rows: number[][], level: number) =>
    rows.flat().filter((l) => l === level).length / rows.flat().length

  it.each(texturePatterns)(
    'draws %s in both colours, four steps, the same on every call',
    (pattern) => {
      const rows = levels(pattern)
      expect(levels(pattern)).toEqual(rows)
      expect(share(rows, 0)).toBeGreaterThan(0.1)
      expect(share(rows, 3)).toBeGreaterThan(0.05)
    }
  )

  it('gives each pattern its own picture', () => {
    const pictures = new Set(texturePatterns.map((p) => JSON.stringify(levels(p))))
    expect(pictures.size).toBe(texturePatterns.length)
  })

  it('lays bricks 16 x 8 in running bond with mortar between', () => {
    const rows = levels('brick')
    for (let y = 0; y < TEXTURE_SIZE; y += 8) expect(rows[y]?.every((l) => l === 3)).toBe(true)
    // Head joints: x = 0, 16, ... in even rows, shifted by 8 in odd rows.
    expect(rows[4]?.filter((l) => l === 3).length).toBe(4)
    expect([rows[4]?.[0], rows[4]?.[16], rows[12]?.[8]]).toEqual([3, 3, 3])
    expect(rows[12]?.[0]).not.toBe(3)
  })

  it('draws four planks a tile with a seam above each and one joint per plank', () => {
    const rows = levels('planks')
    for (let y = 0; y < TEXTURE_SIZE; y += 16) expect(rows[y]?.every((l) => l === 3)).toBe(true)
    for (let board = 0; board < 4; board++) {
      // Every row of a plank crosses its one joint.
      expect(rows[board * 16 + 1]?.filter((l) => l === 3).length).toBe(1)
    }
  })

  it('crosses eight wood rings in every column', () => {
    const rows = levels('wood')
    for (let x = 0; x < TEXTURE_SIZE; x++) {
      expect(rows.filter((row) => row[x] === 3).length).toBe(8)
    }
  })

  it('keeps stone joints thin: most of the tile is stone', () => {
    expect(share(levels('stone'), 3)).toBeLessThan(0.4)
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
