import {
  type BoxGeometry,
  DataTexture,
  DoubleSide,
  FrontSide,
  Group,
  type Mesh,
  type MeshStandardMaterial,
  NearestFilter,
  RepeatWrapping,
  SRGBColorSpace
} from 'three'
import { describe, expect, it, vi } from 'vitest'
import { buildGeometry } from '../../../shared/geometry'
import {
  emptyScene,
  type Geometry,
  type GroupObject,
  type MeshObject,
  type SceneDocument
} from '../../../shared/scene'
import { syncScene } from './sync'

// Spied, not replaced: counts how often a geometry is built (13.2).
vi.mock('../../../shared/geometry', async (actual) => {
  const real = await actual<typeof import('../../../shared/geometry')>()
  return { ...real, buildGeometry: vi.fn(real.buildGeometry) }
})

type BoxMesh = Mesh<BoxGeometry, MeshStandardMaterial>

function box(id: string, overrides: Partial<MeshObject> = {}): MeshObject {
  return {
    id,
    name: `Box ${id}`,
    geometry: { kind: 'box', width: 1, height: 2, depth: 3 },
    position: [1, 2, 3],
    rotation: [0, Math.PI / 2, 0],
    scale: [1, 1, 2],
    color: '#ff0000',
    ...overrides
  }
}

const meshes = (root: Group) => root.children as BoxMesh[]

describe('syncScene', () => {
  it('turns a document object into a mesh in the three.js scene', () => {
    const root = new Group()
    syncScene(root, { objects: [box('a')] })

    expect(meshes(root)).toHaveLength(1)
    const mesh = meshes(root)[0] as BoxMesh
    expect(mesh.isMesh).toBe(true)
    expect(mesh.userData.sceneId).toBe('a')
    expect(mesh.name).toBe('Box a')
    expect(mesh.geometry.parameters).toMatchObject({ width: 1, height: 2, depth: 3 })
    expect(mesh.position.toArray()).toEqual([1, 2, 3])
    expect(mesh.rotation.y).toBeCloseTo(Math.PI / 2)
    expect(mesh.scale.toArray()).toEqual([1, 1, 2])
    expect(mesh.material.color.getHexString()).toBe('ff0000')
    // Only the floor grid fades into the fog; the model keeps its colours.
    expect(mesh.material.fog).toBe(false)
  })

  it('keeps the same mesh when an object changes and updates it', () => {
    const root = new Group()
    syncScene(root, { objects: [box('a')] })
    const before = meshes(root)[0]

    syncScene(root, { objects: [box('a', { position: [5, 0, 0], color: '#00ff00' })] })

    expect(meshes(root)[0]).toBe(before)
    expect(before?.position.toArray()).toEqual([5, 0, 0])
    expect(before?.material.color.getHexString()).toBe('00ff00')
  })

  it('applies the material: defaults flat, rough and not metal; changes rebuild the shader', () => {
    const root = new Group()
    syncScene(root, { objects: [box('a')] })
    const mesh = meshes(root)[0] as BoxMesh
    expect(mesh.material).toMatchObject({ roughness: 1, metalness: 0, flatShading: true })

    const version = mesh.material.version
    syncScene(root, { objects: [box('a', { roughness: 0.3, metalness: 1, flatShading: false })] })
    expect(mesh.material).toMatchObject({ roughness: 0.3, metalness: 1, flatShading: false })
    // flatShading is compiled into the shader: three.js needs needsUpdate to pick it up.
    expect(mesh.material.version).toBeGreaterThan(version)

    const after = mesh.material.version
    syncScene(root, { objects: [box('a', { roughness: 0.3, metalness: 1, flatShading: false })] })
    expect(mesh.material.version).toBe(after)
  })

  it('replaces the geometry when the box size changes', () => {
    const root = new Group()
    syncScene(root, { objects: [box('a')] })
    const mesh = meshes(root)[0] as BoxMesh
    const oldGeometry = mesh.geometry
    const dispose = vi.spyOn(oldGeometry, 'dispose')

    syncScene(root, {
      objects: [box('a', { geometry: { kind: 'box', width: 4, height: 4, depth: 4 } })]
    })

    expect(mesh.geometry).not.toBe(oldGeometry)
    expect(mesh.geometry.parameters.width).toBe(4)
    expect(dispose).toHaveBeenCalled()
  })

  // One case per primitive: the three.js geometry type and the parameters it was built with.
  it.each([
    [
      { kind: 'box', width: 1, height: 2, depth: 3 },
      'BoxGeometry',
      { width: 1, height: 2, depth: 3 }
    ],
    [
      { kind: 'sphere', radius: 0.5, segments: 12 },
      'SphereGeometry',
      { radius: 0.5, widthSegments: 12, heightSegments: 8 }
    ],
    [
      { kind: 'cylinder', radius: 0.3, height: 2, segments: 6 },
      'CylinderGeometry',
      { radiusTop: 0.3, radiusBottom: 0.3, height: 2, radialSegments: 6 }
    ],
    [
      { kind: 'cone', radius: 1, height: 3, segments: 5 },
      'ConeGeometry',
      { radius: 1, height: 3, radialSegments: 5 }
    ],
    [
      { kind: 'torus', radius: 1, tube: 0.25, segments: 12 },
      'TorusGeometry',
      { radius: 1, tube: 0.25, radialSegments: 8, tubularSegments: 12 }
    ],
    [{ kind: 'plane', width: 4, depth: 2 }, 'PlaneGeometry', { width: 4, height: 2 }]
  ] as const)('builds a %o as a three.js mesh', (geometry: Geometry, type, parameters) => {
    const root = new Group()
    syncScene(root, { objects: [box('a', { geometry })] })
    const mesh = meshes(root)[0] as unknown as Mesh
    expect(mesh.geometry.type).toBe(type)
    expect((mesh.geometry as unknown as { parameters: object }).parameters).toMatchObject(
      parameters
    )
    expect(mesh.geometry.getAttribute('position').count).toBeGreaterThan(0)
  })

  it('lays a plane flat, facing up, and shows it from both sides', () => {
    const root = new Group()
    syncScene(root, { objects: [box('a', { geometry: { kind: 'plane', width: 4, depth: 2 } })] })
    const mesh = meshes(root)[0] as unknown as Mesh<BoxGeometry, MeshStandardMaterial>
    mesh.geometry.computeBoundingBox()
    const size = mesh.geometry.boundingBox?.getSize(mesh.position.clone())
    expect(size?.x).toBeCloseTo(4)
    expect(size?.y).toBeCloseTo(0)
    expect(size?.z).toBeCloseTo(2)
    expect(mesh.geometry.getAttribute('normal').getY(0)).toBeCloseTo(1)
    expect(mesh.material.side).toBe(DoubleSide)

    // Turned into a box, the mesh gets one-sided again.
    syncScene(root, { objects: [box('a')] })
    expect(mesh.material.side).toBe(FrontSide)
    expect(mesh.geometry.type).toBe('BoxGeometry')
  })

  it('shows an open lathe from both sides and a closed one from the front (13.4)', () => {
    const root = new Group()
    const lathe = (points: [number, number][]) =>
      box('a', { geometry: { kind: 'lathe', points, segments: 8 } })
    syncScene(root, {
      objects: [
        lathe([
          [0.5, 0],
          [1, 1]
        ])
      ]
    })
    const mesh = meshes(root)[0] as unknown as Mesh<BoxGeometry, MeshStandardMaterial>
    expect(mesh.material.side).toBe(DoubleSide)
    syncScene(root, {
      objects: [
        lathe([
          [0, 0],
          [1, 1],
          [0, 2]
        ])
      ]
    })
    expect(mesh.material.side).toBe(FrontSide)
  })

  it('replaces the geometry when the shape changes, and only then', () => {
    const root = new Group()
    syncScene(root, {
      objects: [box('a', { geometry: { kind: 'sphere', radius: 1, segments: 12 } })]
    })
    const mesh = meshes(root)[0] as BoxMesh
    const sphere = mesh.geometry
    syncScene(root, {
      objects: [box('a', { geometry: { kind: 'sphere', radius: 1, segments: 12 } })]
    })
    expect(mesh.geometry).toBe(sphere)
    syncScene(root, {
      objects: [box('a', { geometry: { kind: 'sphere', radius: 1, segments: 6 } })]
    })
    expect(mesh.geometry).not.toBe(sphere)
  })

  it('removes and disposes meshes whose objects are gone', () => {
    const root = new Group()
    const doc: SceneDocument = { objects: [box('a'), box('b')] }
    syncScene(root, doc)
    const removed = meshes(root)[0] as BoxMesh
    const geometryDispose = vi.spyOn(removed.geometry, 'dispose')
    const materialDispose = vi.spyOn(removed.material, 'dispose')

    syncScene(root, { objects: [box('b')] })

    expect(meshes(root).map((m) => m.userData.sceneId)).toEqual(['b'])
    expect(geometryDispose).toHaveBeenCalled()
    expect(materialDispose).toHaveBeenCalled()

    syncScene(root, emptyScene)
    expect(root.children).toHaveLength(0)
  })

  it('draws a texture as a white-tinted 64x64 nearest repeat map, reused until its pixels change (11.1)', () => {
    const root = new Group()
    const texture = { pattern: 'noise', color2: '#000000', scale: 0.5 } as const
    syncScene(root, { objects: [box('a', { texture })] })
    const mesh = meshes(root)[0] as BoxMesh
    const map = mesh.material.map as DataTexture
    expect(map).toBeInstanceOf(DataTexture)
    expect([map.image.width, map.image.height]).toEqual([64, 64])
    expect([map.magFilter, map.minFilter, map.wrapS, map.wrapT]).toEqual([
      NearestFilter,
      NearestFilter,
      RepeatWrapping,
      RepeatWrapping
    ])
    expect(map.colorSpace).toBe(SRGBColorSpace)
    expect(map.repeat.toArray()).toEqual([2, 2])
    expect(mesh.material.color.getHexString()).toBe('ffffff')

    syncScene(root, { objects: [box('a', { texture: { ...texture, scale: 0.25 } })] })
    expect(mesh.material.map).toBe(map)
    expect(map.repeat.toArray()).toEqual([4, 4])

    const dispose = vi.spyOn(map, 'dispose')
    syncScene(root, { objects: [box('a', { texture, color: '#00ff00' })] })
    expect(dispose).toHaveBeenCalled()
    expect(mesh.material.map).not.toBe(map)

    const last = mesh.material.map as DataTexture
    const lastDispose = vi.spyOn(last, 'dispose')
    syncScene(root, { objects: [box('a')] })
    expect(mesh.material.map).toBeNull()
    expect(lastDispose).toHaveBeenCalled()
    expect(mesh.material.color.getHexString()).toBe('ff0000')
  })

  it('rebuilds the texture UV when the world scale changes: own, parent or new parent (11.1)', () => {
    const root = new Group()
    const texture = { pattern: 'noise', color2: '#000000', scale: 1 } as const
    const group = (scale: [number, number, number]): GroupObject => ({
      id: 'g',
      name: 'Chest',
      kind: 'group',
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale
    })
    // Widest U of the 1 x 2 x 3 box, in world units: its depth across the x faces.
    const span = () => {
      const uv = mesh.geometry.getAttribute('uv')
      const u = Array.from({ length: uv.count }, (_, i) => uv.getX(i))
      return Math.max(...u) - Math.min(...u)
    }
    const a = (overrides: Partial<MeshObject> = {}) =>
      box('a', { texture, scale: [1, 1, 1], ...overrides })

    syncScene(root, { objects: [group([1, 1, 1]), a()] })
    const mesh = meshes(root)[1] as BoxMesh
    const first = mesh.geometry
    expect(span()).toBeCloseTo(3)

    syncScene(root, { objects: [group([1, 1, 1]), a({ scale: [2, 2, 2] })] })
    expect(mesh.geometry).not.toBe(first)
    expect(span()).toBeCloseTo(6)

    syncScene(root, { objects: [group([3, 3, 3]), a({ parent: 'g' })] })
    expect(span()).toBeCloseTo(9)

    syncScene(root, { objects: [group([1, 1, 1]), a({ parent: 'g' })] })
    expect(span()).toBeCloseTo(3)

    const same = mesh.geometry
    syncScene(root, { objects: [group([1, 1, 1]), a({ parent: 'g', position: [5, 0, 0] })] })
    expect(mesh.geometry).toBe(same)
  })

  it('builds a shared geometry once per sync and gives every copy its own clone (13.2)', () => {
    const cut: Geometry = {
      kind: 'boolean',
      base: { kind: 'box', width: 2, height: 2, depth: 2 },
      steps: [
        {
          operation: 'subtract',
          geometry: { kind: 'box', width: 1, height: 1, depth: 1 },
          position: [1, 1, 1],
          rotation: [0, 0, 0],
          scale: [1, 1, 1]
        }
      ]
    }
    const build = vi.mocked(buildGeometry)
    build.mockClear()
    const root = new Group()
    syncScene(root, { objects: ['a', 'b', 'c'].map((id) => box(id, { geometry: cut })) })
    expect(build).toHaveBeenCalledTimes(1)
    const [a, b] = meshes(root)
    expect(a.geometry).not.toBe(b.geometry)
    // clone() shares userData by reference; each mesh keeps its own geometry key.
    expect(a.geometry.userData).not.toBe(b.geometry.userData)
    expect(a.geometry.getAttribute('position').count).toBe(
      b.geometry.getAttribute('position').count
    )
    expect(a.geometry.getAttribute('position').count).toBeGreaterThan(0)
  })

  it('builds groups as empty nodes and nests objects under their parents (4.4)', () => {
    const root = new Group()
    const chest: GroupObject = {
      id: 'g',
      name: 'Chest',
      kind: 'group',
      position: [0, 1, 0],
      rotation: [0, 0, 0],
      scale: [2, 2, 2]
    }
    syncScene(root, { objects: [box('a', { parent: 'g' }), chest, box('b', { parent: 'a' })] })

    expect(root.children.map((n) => n.name)).toEqual(['Chest'])
    const node = root.children[0] as Group
    expect(node.type).toBe('Group')
    expect(node.scale.toArray()).toEqual([2, 2, 2])
    expect(node.children.map((n) => n.name)).toEqual(['Box a'])
    expect(node.children[0]?.children.map((n) => n.name)).toEqual(['Box b'])
  })

  it('moves a node to its new parent, keeping the same mesh', () => {
    const root = new Group()
    const chest: GroupObject = {
      id: 'g',
      name: 'Chest',
      kind: 'group',
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1]
    }
    syncScene(root, { objects: [chest, box('a')] })
    const mesh = root.children[1]
    syncScene(root, { objects: [chest, box('a', { parent: 'g' })] })
    expect(root.children.map((n) => n.name)).toEqual(['Chest'])
    expect(root.children[0]?.children[0]).toBe(mesh)

    syncScene(root, { objects: [chest, box('a')] })
    expect(root.children.map((n) => n.name)).toEqual(['Chest', 'Box a'])
    expect(root.children[1]).toBe(mesh)
  })

  it('disposes the meshes inside a removed group', () => {
    const root = new Group()
    const chest: GroupObject = {
      id: 'g',
      name: 'Chest',
      kind: 'group',
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1]
    }
    syncScene(root, { objects: [chest, box('a', { parent: 'g' })] })
    const inner = (root.children[0] as Group).children[0] as BoxMesh
    const dispose = vi.spyOn(inner.geometry, 'dispose')
    syncScene(root, emptyScene)
    expect(root.children).toHaveLength(0)
    expect(dispose).toHaveBeenCalled()
  })

  it('hands removed meshes to onRemoved with their world matrix and does not dispose them (4.7)', () => {
    const root = new Group()
    const g: GroupObject = {
      id: 'g',
      name: 'G',
      kind: 'group',
      position: [10, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1]
    }
    syncScene(root, { objects: [g, box('a', { parent: 'g', position: [1, 0, 0] })] })
    const mesh = (root.children[0] as Group).children[0] as BoxMesh
    const dispose = vi.spyOn(mesh.geometry, 'dispose')
    const onRemoved = vi.fn()

    syncScene(root, { objects: [] }, onRemoved)

    expect(onRemoved).toHaveBeenCalledTimes(1)
    const [handed, world] = onRemoved.mock.calls[0] ?? []
    expect(handed).toBe(mesh)
    // The parent's offset is in the world matrix: x = 10 + 1.
    expect(world.elements[12]).toBe(11)
    expect(dispose).not.toHaveBeenCalled()
    expect(root.children).toHaveLength(0)
  })
})
