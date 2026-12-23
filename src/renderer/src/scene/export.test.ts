import { validateBytes } from 'gltf-validator'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { isExportFile } from '../../../shared/ipc'
import type { Geometry, SceneDocument } from '../../../shared/scene'
import { exportGlb, exportScene } from './export'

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
    // No warnings either (7.2): the feed row says "valid" for a plain export.
    expect(report.issues.numWarnings).toBe(0)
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
  it('gives a flat-shaded mesh one normal per face, a smooth one shared normals (7.1)', async () => {
    const sphere = (flatShading: boolean) => ({
      id: 's',
      name: 'Ball',
      geometry: { kind: 'sphere' as const, radius: 0.5, segments: 12 },
      position: [0, 0.5, 0] as [number, number, number],
      rotation: [0, 0, 0] as [number, number, number],
      scale: [1, 1, 1] as [number, number, number],
      color: '#8a9a5b',
      flatShading
    })
    const flat = await exportGlb({ objects: [sphere(true)] })
    expect((await validateBytes(flat)).issues.numErrors).toBe(0)
    const normals = firstNormals(flat)
    expect(normals.indexed).toBe(false)
    // The first triangle's three vertices share its face normal.
    expect(normals.values.slice(3, 6)).toEqual(normals.values.slice(0, 3))
    expect(normals.values.slice(6, 9)).toEqual(normals.values.slice(0, 3))

    expect(firstNormals(await exportGlb({ objects: [sphere(false)] })).indexed).toBe(true)
  })
})

/** Whether the first mesh is indexed, and the first nine numbers of its NORMAL accessor. */
function firstNormals(bytes: Uint8Array): { indexed: boolean; values: number[] } {
  const json = glbJson(bytes)
  const primitive = json.meshes[0].primitives[0]
  const accessor = json.accessors[primitive.attributes.NORMAL]
  const view = json.bufferViews[accessor.bufferView]
  // The BIN chunk follows the JSON chunk: its 8-byte header, then the data.
  const jsonLength = new DataView(bytes.buffer, bytes.byteOffset).getUint32(12, true)
  const start =
    bytes.byteOffset + 20 + jsonLength + 8 + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0)
  return {
    indexed: primitive.indices !== undefined,
    values: Array.from(new Float32Array(bytes.buffer.slice(start, start + 36)))
  }
}

describe('exportScene OBJ and STL (9.1)', () => {
  // A box inside a group moved 1 to the right: the files hold world coordinates, groups flattened.
  const grouped: SceneDocument = {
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
        name: 'Tower\nleft',
        parent: 'g',
        // Texture UV must stay out of the shape-only files (11.1).
        texture: { pattern: 'noise', color2: '#000000', scale: 1 }
      } as SceneDocument['objects'][number],
      doc.objects[1] as SceneDocument['objects'][number]
    ]
  }

  it('writes an OBJ with one object per mesh in world coordinates and no colours', async () => {
    const bytes = await exportScene(grouped, 'obj')
    expect(isExportFile('obj', bytes)).toBe(true)
    const text = new TextDecoder().decode(bytes)
    const lines = text.split('\n')
    // A line break in a name would split the `o` line.
    expect(lines.filter((line) => line.startsWith('o '))).toEqual(['o Tower left', 'o Wall'])
    expect(text).not.toContain('mtl')
    expect(lines.filter((line) => line.startsWith('vt '))).toEqual([])
    // Faceted (flat-shaded) box: 6 faces x 2 triangles x 3 unshared vertices.
    const vertices = lines
      .filter((line) => line.startsWith('v '))
      .map((line) => line.split(' ').slice(1).map(Number))
    expect(vertices).toHaveLength(72)
    const towerX = vertices.slice(0, 36).map(([x]) => x as number)
    expect(Math.max(...towerX)).toBeCloseTo(1.5)
    expect(Math.min(...towerX)).toBeCloseTo(0.5)
  })

  it('writes a binary STL with every triangle in world coordinates', async () => {
    const bytes = await exportScene(grouped, 'stl')
    expect(isExportFile('stl', bytes)).toBe(true)
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    expect(view.getUint32(80, true)).toBe(24)
    // Each triangle: normal (12 bytes), three vertices (36 bytes), attribute (2 bytes).
    const towerX: number[] = []
    for (let i = 0; i < 12; i++)
      for (let v = 0; v < 3; v++) towerX.push(view.getFloat32(84 + i * 50 + 12 + v * 12, true))
    expect(Math.max(...towerX)).toBeCloseTo(1.5)
    expect(Math.min(...towerX)).toBeCloseTo(0.5)
  })
})
