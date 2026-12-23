// Procedural textures (task 11.1, ADR-012): pixels drawn by pure functions and box-projection UV in
// world units. Shared and free of the DOM, so both are tested in Node.

import { BufferAttribute, type BufferGeometry, type Matrix4, Vector3 } from 'three'
import type { Texture } from './scene'

/** Width and height of every pattern, in pixels (owner, ADR-012). */
export const TEXTURE_SIZE = 64

/** Grey levels of the noise between the two colours: few, for a pixel-art look. */
const NOISE_LEVELS = 4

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

/** RGBA bytes (sRGB) of the pattern, TEXTURE_SIZE square, rows from the bottom: `color` mixed into `color2`. */
export function texturePixels(texture: Texture, color: string): Uint8Array {
  const [a, b] = [rgb(color), rgb(texture.color2)]
  const pixels = new Uint8Array(TEXTURE_SIZE * TEXTURE_SIZE * 4)
  for (let y = 0; y < TEXTURE_SIZE; y++) {
    for (let x = 0; x < TEXTURE_SIZE; x++) {
      // noise is the only pattern until 11.2.
      const t = (hash(x, y) % NOISE_LEVELS) / (NOISE_LEVELS - 1)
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
