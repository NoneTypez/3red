// Procedural textures (task 11.1, ADR-012): pixels drawn by pure functions and box-projection UV in
// world units. Shared and free of the DOM, so both are tested in Node.

import { BufferAttribute, type BufferGeometry, type Matrix4, Vector3 } from 'three'
import type { Texture } from './scene'

/** Width and height of every pattern, in pixels (owner, ADR-012). */
export const TEXTURE_SIZE = 64

/**
 * Every pattern mixes the two colours in four steps only, for a pixel-art look: 0 = the object's
 * colour, 1 = color2 (lines, seams, mortar), the two between for shading.
 */
const SHADE = 1 / 3
const DARK = 2 / 3

/** A fixed integer hash of a pixel: the same pattern on every run and every machine. */
function hash(x: number, y: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return (h ^ (h >>> 16)) >>> 0
}

function rgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

const S = TEXTURE_SIZE

/** Wraps a pixel coordinate into the tile, so every pattern repeats without a seam. */
function wrap(n: number): number {
  return ((n % S) + S) % S
}

/** A sparse speckle of the shading step: keeps the flat parts of a pattern from looking plastic. */
function speck(x: number, y: number): number {
  return hash(x, y) % 6 === 0 ? SHADE : 0
}

/** Rings every 8 rows, bent by a wave that repeats twice per tile. */
function wood(x: number, y: number): number {
  const ring = wrap(y + Math.round(2 * Math.sin((4 * Math.PI * x) / S))) % 8
  if (ring === 0) return 1
  if (ring === 4 && hash(x, y) % 3 === 0) return DARK
  return speck(x, y)
}

/** Four boards a tile, 16 rows each, a seam above every board and one staggered butt joint per board. */
function planks(x: number, y: number): number {
  const board = Math.floor(y / 16)
  if (y % 16 === 0 || x === (board * 23 + 7) % S) return 1
  if (y % 4 === 2 && hash(x, y) % 3 === 0) return SHADE
  return speck(x, y)
}

/** Bricks 16 x 8 pixels in running bond: every other row shifted half a brick; mortar between. */
function brick(x: number, y: number): number {
  const row = Math.floor(y / 8)
  const shifted = x + (row % 2) * 8
  if (y % 8 === 0 || shifted % 16 === 0) return 1
  return hash(Math.floor(wrap(shifted) / 16), row) % 3 === 0 ? SHADE : speck(x, y)
}

/** Cobbles: one jittered point per 16-pixel cell (4 x 4 cells, wrapping); joints where two are near equal. */
function stone(x: number, y: number): number {
  const cells = S / 16
  let [d1, d2, nearest] = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, 0]
  const [cx, cy] = [Math.floor(x / 16), Math.floor(y / 16)]
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const [gx, gy] = [cx + dx, cy + dy]
      const id = (((gy % cells) + cells) % cells) * cells + (((gx % cells) + cells) % cells)
      const px = gx * 16 + 3 + (hash(id, 1) % 10)
      const py = gy * 16 + 3 + (hash(id, 2) % 10)
      const d = Math.hypot(x - px, y - py)
      if (d < d1) [d2, d1, nearest] = [d1, d, id]
      else if (d < d2) d2 = d
    }
  }
  if (d2 - d1 < 2) return 1
  return hash(nearest, 3) % 3 === 0 ? SHADE : speck(x, y)
}

function noise(x: number, y: number): number {
  return (hash(x, y) % 4) / 3
}

const patterns: Readonly<Record<Texture['pattern'], (x: number, y: number) => number>> = {
  noise,
  wood,
  planks,
  stone,
  brick
}

/** RGBA bytes (sRGB) of the pattern, TEXTURE_SIZE square, rows from the bottom: `color` mixed into `color2`. */
export function texturePixels(texture: Texture, color: string): Uint8Array {
  const [a, b] = [rgb(color), rgb(texture.color2)]
  const level = patterns[texture.pattern]
  const pixels = new Uint8Array(TEXTURE_SIZE * TEXTURE_SIZE * 4)
  for (let y = 0; y < TEXTURE_SIZE; y++) {
    for (let x = 0; x < TEXTURE_SIZE; x++) {
      const t = level(x, y)
      const i = (y * TEXTURE_SIZE + x) * 4
      for (let c = 0; c < 3; c++) pixels[i + c] = Math.round(a[c] + (b[c] - a[c]) * t)
      pixels[i + 3] = 255
    }
  }
  return pixels
}

/** How much the object's world matrix stretches each of its local axes. */
export function axisScale(world: Matrix4): [number, number, number] {
  const s = new Vector3().setFromMatrixScale(world)
  return [s.x, s.y, s.z]
}

/**
 * A copy of `geometry` with box-projection UV in world units: every triangle, its own vertices
 * (shared ones would mix faces of different sides), takes the two coordinates across its main
 * axis, scaled by `scale` so one UV unit is one world unit whatever the object's size.
 */
export function boxUv(
  geometry: BufferGeometry,
  scale: readonly [number, number, number]
): BufferGeometry {
  const result = geometry.index ? geometry.toNonIndexed() : geometry.clone()
  const position = result.getAttribute('position')
  const uv = new Float32Array(position.count * 2)
  const p = [new Vector3(), new Vector3(), new Vector3()]
  const normal = new Vector3()
  const [stretch, edge] = [new Vector3(...scale), new Vector3()]
  for (let v = 0; v + 2 < position.count; v += 3) {
    for (let k = 0; k < 3; k++) p[k].fromBufferAttribute(position, v + k).multiply(stretch)
    normal.subVectors(p[1], p[0]).cross(edge.subVectors(p[2], p[0]))
    const [nx, ny, nz] = [Math.abs(normal.x), Math.abs(normal.y), Math.abs(normal.z)]
    for (let k = 0; k < 3; k++) {
      const [u, w] =
        nx >= ny && nx >= nz ? [p[k].z, p[k].y] : ny >= nz ? [p[k].x, p[k].z] : [p[k].x, p[k].y]
      uv[(v + k) * 2] = u
      uv[(v + k) * 2 + 1] = w
    }
  }
  result.setAttribute('uv', new BufferAttribute(uv, 2))
  return result
}
