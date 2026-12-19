import { validateBytes } from 'gltf-validator'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Geometry, SceneDocument } from '../../../shared/scene'
import { exportGlb } from './export'

// GLTFExporter reads blobs with FileReader, which the renderer (Chromium) has and Node does not.
class BlobReader {
  result: ArrayBuffer | null = null
  onloadend: (() => void) | null = null
  readAsArrayBuffer(blob: Blob): void {
    void blob.arrayBuffer().then((buffer) => {
      this.result = buffer
      this.onloadend?.()
    })
  }
}

const doc: SceneDocument = {
  objects: [
    {
      id: 'a',
      name: 'Tower',
      geometry: { kind: 'box', width: 1, height: 3, depth: 1 },
      position: [0, 1.5, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      color: '#ff0000'
    },
    {
      id: 'b',
      name: 'Wall',
      geometry: { kind: 'box', width: 4, height: 1, depth: 0.5 },
      position: [2, 0.5, -1],
      rotation: [0, Math.PI / 2, 0],
      scale: [1, 2, 1],
      color: '#00ff00'
    }
  ]
}

/** The JSON chunk of a GLB: 12-byte header, then chunk length, chunk type and the JSON text. */
function glbJson(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const length = view.getUint32(12, true)
  return JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + length)))
}

describe('exportGlb', () => {
  const original = globalThis.FileReader
  beforeAll(() => {
    globalThis.FileReader = BlobReader as unknown as typeof FileReader
  })
  afterAll(() => {
    globalThis.FileReader = original
  })

  it('produces a GLB that gltf-validator accepts with no errors', async () => {
    const bytes = await exportGlb(doc)
    const report = await validateBytes(bytes)

    expect(report.issues.messages.filter((m) => m.severity === 0)).toEqual([])
    expect(report.issues.numErrors).toBe(0)
    expect(report.info?.totalVertexCount).toBeGreaterThan(0)
  })

  it('exports every primitive kind as a valid GLB', async () => {
    const shapes: Geometry[] = [
      { kind: 'box', width: 1, height: 1, depth: 1 },
      { kind: 'sphere', radius: 0.5, segments: 12 },
      { kind: 'cylinder', radius: 0.5, height: 1, segments: 12 },
      { kind: 'cone', radius: 0.5, height: 1, segments: 12 },
      { kind: 'torus', radius: 0.5, tube: 0.2, segments: 12 },
      { kind: 'plane', width: 1, depth: 1 }
    ]
    const bytes = await exportGlb({
      objects: shapes.map((geometry, i) => ({
        id: `s${i}`,
        name: geometry.kind,
        geometry,
        position: [i * 2, 0.5, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        color: '#8a9a5b'
      }))
    })
    const report = await validateBytes(bytes)
    expect(report.issues.numErrors).toBe(0)
    expect(glbJson(bytes).nodes.map((node: { name: string }) => node.name)).toEqual(
      shapes.map((shape) => shape.kind)
    )
  })

  it('keeps node names, transforms and colours', async () => {
    const json = glbJson(await exportGlb(doc))

    expect(json.nodes.map((n: { name: string }) => n.name)).toEqual(['Tower', 'Wall'])
    expect(json.nodes[0].translation).toEqual([0, 1.5, 0])
    const [, y, , w] = json.nodes[1].rotation
    expect(y).toBeCloseTo(Math.SQRT1_2)
    expect(w).toBeCloseTo(Math.SQRT1_2)
    expect(json.nodes[1].scale).toEqual([1, 2, 1])
    const colours = json.materials.map(
      (m: { pbrMetallicRoughness: { baseColorFactor: number[] } }) =>
        m.pbrMetallicRoughness.baseColorFactor
    )
    expect(colours).toEqual([
      [1, 0, 0, 1],
      [0, 1, 0, 1]
    ])
  })

  it('exports an empty scene as a valid GLB', async () => {
    const report = await validateBytes(await exportGlb({ objects: [] }))
    expect(report.issues.numErrors).toBe(0)
  })

  it('exports a group as an empty node with its objects as children (4.4)', async () => {
    const bytes = await exportGlb({
      objects: [
        {
          id: 'g',
          name: 'Chest',
          kind: 'group',
          position: [1, 0, 0],
          rotation: [0, 0, 0],
          scale: [1, 1, 1]
        },
        {
          ...doc.objects[0],
          parent: 'g',
          position: [0, 1.5, 0]
        } as SceneDocument['objects'][number],
        doc.objects[1] as SceneDocument['objects'][number]
      ]
    })
    expect((await validateBytes(bytes)).issues.numErrors).toBe(0)
    const json = glbJson(bytes)
    const names = json.nodes.map((n: { name: string }) => n.name)
    const chest = json.nodes[names.indexOf('Chest')]
    expect(chest.mesh).toBeUndefined()
    expect(chest.translation).toEqual([1, 0, 0])
    expect(chest.children.map((i: number) => json.nodes[i].name)).toEqual(['Tower'])
    expect(json.scenes[0].nodes.map((i: number) => json.nodes[i].name)).toEqual(['Chest', 'Wall'])
  })

  it('exports a boolean recipe as one valid mesh (4.5)', async () => {
    const bytes = await exportGlb({
      objects: [
        {
          ...(doc.objects[0] as SceneDocument['objects'][number] & { color: string }),
          geometry: {
            kind: 'boolean',
            base: { kind: 'box', width: 1, height: 1, depth: 1 },
            steps: [
              {
                operation: 'subtract',
                geometry: { kind: 'cylinder', radius: 0.3, height: 2, segments: 12 },
                position: [0, 0, 0],
                rotation: [0, 0, 0],
                scale: [1, 1, 1]
              }
            ]
          }
        } as SceneDocument['objects'][number]
      ]
    })
    const report = await validateBytes(bytes)
    expect(report.issues.numErrors).toBe(0)
    expect(glbJson(bytes).nodes.map((n: { name: string }) => n.name)).toEqual(['Tower'])
  })
})
