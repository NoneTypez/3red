import { Color, Group, type Object3D } from 'three'
import { describe, expect, it, vi } from 'vitest'
import type { GroupObject, MeshObject, SceneDocument } from '../../../shared/scene'
import { createAnimator } from './animator'
import { sceneGlow } from './motion'
import type { SceneMesh } from './sync'

function box(id: string, overrides: Partial<MeshObject> = {}): MeshObject {
  return {
    id,
    name: `Box ${id}`,
    geometry: { kind: 'box', width: 1, height: 1, depth: 1 },
    position: [0, 0.5, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    color: '#ff0000',
    ...overrides
  }
}

function group(id: string, overrides: Partial<GroupObject> = {}): GroupObject {
  return {
    id,
    name: `Group ${id}`,
    kind: 'group',
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    ...overrides
  }
}

const doc = (...objects: SceneDocument['objects']): SceneDocument => ({ objects })

function setup(reducedMotion = false) {
  const objects = new Group()
  const leaving = new Group()
  const animator = createAnimator(objects, leaving, { reducedMotion: () => reducedMotion })
  const node = (id: string): Object3D => {
    let found: Object3D | undefined
    objects.traverse((child) => {
      if (child.userData.sceneId === id) found = child
    })
    if (!found) throw new Error(`no node ${id}`)
    return found
  }
  const mesh = (id: string) => node(id) as SceneMesh
  return { objects, leaving, animator, node, mesh }
}

describe('animator: fades (4.7)', () => {
  it('fades a new mesh in over scene-enter while a run is live', () => {
    const { animator, mesh } = setup()
    animator.apply(doc(box('a')), true, 0)
    expect(mesh('a').material.opacity).toBe(0)
    expect(mesh('a').material.transparent).toBe(true)
    animator.tick(125)
    expect(mesh('a').material.opacity).toBeCloseTo(0.875)
    animator.tick(250)
    expect(mesh('a').material.opacity).toBe(1)
    expect(mesh('a').material.transparent).toBe(false)
  })

  it('applies at once and without glow when no run is live', () => {
    const { animator, mesh } = setup()
    animator.apply(doc(box('a')), false, 0)
    expect(mesh('a').material.opacity).toBe(1)
    expect(mesh('a').material.transparent).toBe(false)
    expect(mesh('a').material.emissiveIntensity).toBe(0)
  })

  it('fades a removed mesh out in the leaving group, then disposes it', () => {
    const { animator, objects, leaving, mesh } = setup()
    animator.apply(doc(box('a', { position: [3, 0.5, 0] })), false, 0)
    const removed = mesh('a')
    const dispose = vi.spyOn(removed.geometry, 'dispose')

    animator.apply(doc(), true, 1000)
    expect(removed.parent).toBe(leaving)
    expect(objects.children).toHaveLength(0)
    // Keeps its place on screen.
    expect(removed.position.x).toBe(3)
    expect(removed.material.opacity).toBe(1)
    animator.tick(1100)
    expect(removed.material.opacity).toBeCloseTo(0.125)
    expect(dispose).not.toHaveBeenCalled()
    animator.tick(1200)
    expect(dispose).toHaveBeenCalled()
    expect(removed.parent).toBeNull()
  })

  it('fades a mesh removed while fading in out from its current opacity', () => {
    const { animator, mesh } = setup()
    animator.apply(doc(box('a')), true, 0)
    const removed = mesh('a')
    animator.apply(doc(), true, 100)
    expect(removed.material.opacity).toBeCloseTo(0.784)
    animator.tick(200)
    expect(removed.material.opacity).toBeCloseTo(0.784 * 0.125)
  })
})

describe('animator: glides (4.7)', () => {
  it('glides a moved object and ends on the exact document numbers', () => {
    const { animator, node } = setup()
    animator.apply(doc(box('a', { position: [0, 0.5, 0] })), false, 0)
    animator.apply(doc(box('a', { position: [4, 0.5, 0], rotation: [0.3, 0.2, 0.1] })), true, 0)
    expect(node('a').position.x).toBe(0)
    animator.tick(125)
    expect(node('a').position.x).toBeCloseTo(3.5)
    animator.tick(250)
    expect(node('a').position.x).toBe(4)
    expect(node('a').rotation.toArray().slice(0, 3)).toEqual([0.3, 0.2, 0.1])
  })

  it('retargets a glide from where the object is on screen', () => {
    const { animator, node } = setup()
    animator.apply(doc(box('a', { position: [0, 0.5, 0] })), false, 0)
    animator.apply(doc(box('a', { position: [4, 0.5, 0] })), true, 0)
    animator.tick(125)
    animator.apply(doc(box('a', { position: [0, 0.5, 0] })), true, 125)
    expect(node('a').position.x).toBeCloseTo(3.5)
    animator.tick(250)
    expect(node('a').position.x).toBeCloseTo(3.5 * 0.125)
    animator.tick(375)
    expect(node('a').position.x).toBe(0)
  })

  it('snaps a reparented object to its new local values and glows it', () => {
    const { animator, node, mesh } = setup()
    animator.apply(
      doc(group('g', { position: [2, 0, 0] }), box('a', { position: [2, 0.5, 0] })),
      false,
      0
    )
    animator.apply(
      doc(group('g', { position: [2, 0, 0] }), box('a', { parent: 'g', position: [0, 0.5, 0] })),
      true,
      0
    )
    expect(node('a').parent).toBe(node('g'))
    expect(node('a').position.x).toBe(0)
    animator.tick(150)
    expect(mesh('a').material.emissiveIntensity).toBeCloseTo(sceneGlow.strength)
  })

  it('glides the colour and flips flat shading at once', () => {
    const { animator, mesh } = setup()
    animator.apply(doc(box('a', { color: '#000000', flatShading: true })), false, 0)
    animator.apply(doc(box('a', { color: '#ffffff', flatShading: false })), true, 0)
    expect(mesh('a').material.flatShading).toBe(false)
    expect(mesh('a').material.color.r).toBe(0)
    animator.tick(125)
    // Linear space: three.js keeps colours linear, so the lerp runs there.
    expect(mesh('a').material.color.r).toBeCloseTo(0.875)
    animator.tick(250)
    expect(mesh('a').material.color.getHexString()).toBe('ffffff')
  })

  it('switches the tint at once when a texture comes or goes (11.1)', () => {
    const { animator, mesh } = setup()
    const texture = { pattern: 'noise', color2: '#000000', scale: 1 } as const
    animator.apply(doc(box('a')), false, 0)
    animator.apply(doc(box('a', { texture })), true, 0)
    expect(mesh('a').material.map).not.toBeNull()
    expect(mesh('a').material.color.getHexString()).toBe('ffffff')
    animator.apply(doc(box('a')), true, 300)
    expect(mesh('a').material.map).toBeNull()
    expect(mesh('a').material.color.getHexString()).toBe('ff0000')
  })
})

describe('animator: glow (4.7)', () => {
  it('lights the changed meshes over scene-glow and fades them on endGlow', () => {
    const { animator, mesh } = setup()
    animator.apply(doc(box('a'), box('b')), false, 0)
    animator.apply(doc(box('a', { color: '#00ff00' }), box('b')), true, 0)
    expect(mesh('a').material.emissive.getHexString()).toBe(
      new Color(sceneGlow.color).getHexString()
    )
    animator.tick(75)
    expect(mesh('a').material.emissiveIntensity).toBeCloseTo(sceneGlow.strength * 0.875)
    animator.tick(150)
    expect(mesh('a').material.emissiveIntensity).toBeCloseTo(sceneGlow.strength)
    expect(mesh('b').material.emissiveIntensity).toBe(0)

    animator.endGlow(1000)
    animator.tick(1075)
    expect(mesh('a').material.emissiveIntensity).toBeCloseTo(sceneGlow.strength * 0.125)
    animator.tick(1150)
    expect(mesh('a').material.emissiveIntensity).toBe(0)

    animator.apply(doc(box('a', { color: '#00ff00' }), box('b', { color: '#0000ff' })), true, 2000)
    animator.tick(2150)
    expect(mesh('a').material.emissiveIntensity).toBe(0)
    expect(mesh('b').material.emissiveIntensity).toBeCloseTo(sceneGlow.strength)
  })

  it('starts nothing for an equal document with new references and keeps the glow', () => {
    const { animator, mesh } = setup()
    const first = doc(box('a'))
    animator.apply(first, true, 0)
    animator.tick(100)
    const opacity = mesh('a').material.opacity
    animator.apply(structuredClone(first), true, 100)
    expect(mesh('a').material.opacity).toBe(opacity)
    animator.tick(250)
    expect(mesh('a').material.opacity).toBe(1)
    expect(mesh('a').material.emissiveIntensity).toBeCloseTo(sceneGlow.strength)
  })
})

describe('animator: finishing (4.7)', () => {
  it('an instant apply finishes everything and disposes leaving meshes', () => {
    const { animator, leaving, mesh } = setup()
    animator.apply(doc(box('a'), box('b')), false, 0)
    const removed = mesh('b')
    const dispose = vi.spyOn(removed.geometry, 'dispose')
    animator.apply(doc(box('a', { position: [4, 0.5, 0] }), box('c')), true, 0)
    animator.tick(50)

    animator.apply(doc(box('a', { position: [4, 0.5, 0] }), box('c')), false, 60)
    expect(dispose).toHaveBeenCalled()
    expect(leaving.children).toHaveLength(0)
    expect(mesh('a').position.x).toBe(4)
    expect(mesh('c').material.opacity).toBe(1)
    expect(mesh('c').material.transparent).toBe(false)
    expect(mesh('a').material.emissiveIntensity).toBe(0)
    expect(mesh('c').material.emissiveIntensity).toBe(0)
    animator.tick(100)
    expect(mesh('a').position.x).toBe(4)
  })

  it('a tick after a long pause finishes every tween', () => {
    const { animator, leaving, mesh } = setup()
    animator.apply(doc(box('a'), box('b')), false, 0)
    animator.apply(doc(box('a', { position: [4, 0.5, 0] })), true, 0)
    animator.tick(1e9)
    expect(mesh('a').position.x).toBe(4)
    expect(leaving.children).toHaveLength(0)
  })

  it('dispose frees the leaving meshes', () => {
    const { animator, leaving, mesh } = setup()
    animator.apply(doc(box('a')), false, 0)
    const removed = mesh('a')
    const dispose = vi.spyOn(removed.material, 'dispose')
    animator.apply(doc(), true, 0)
    animator.dispose()
    expect(dispose).toHaveBeenCalled()
    expect(leaving.children).toHaveLength(0)
  })

  it('with reduced motion applies at once and switches the glow without a fade', () => {
    const { animator, leaving, mesh } = setup(true)
    animator.apply(doc(box('a'), box('b')), false, 0)
    animator.apply(doc(box('a', { position: [4, 0.5, 0] }), box('c')), true, 0)
    expect(mesh('a').position.x).toBe(4)
    expect(mesh('c').material.opacity).toBe(1)
    expect(mesh('c').material.transparent).toBe(false)
    expect(leaving.children).toHaveLength(0)
    expect(mesh('a').material.emissiveIntensity).toBeCloseTo(sceneGlow.strength)
    animator.endGlow(10)
    expect(mesh('a').material.emissiveIntensity).toBe(0)
  })

  it('settled runs with final values, opaque, no glow, leaving hidden, then restores', () => {
    const { animator, leaving, mesh } = setup()
    animator.apply(doc(box('a'), box('b')), false, 0)
    animator.apply(doc(box('a', { position: [4, 0.5, 0] }), box('c')), true, 0)
    animator.tick(125)

    const inside = animator.settled(() => ({
      x: mesh('a').position.x,
      opacity: mesh('c').material.opacity,
      glow: mesh('a').material.emissiveIntensity,
      leaving: leaving.visible
    }))
    expect(inside).toEqual({ x: 4, opacity: 1, glow: 0, leaving: false })
    expect(mesh('a').position.x).toBeCloseTo(3.5)
    expect(mesh('c').material.opacity).toBeCloseTo(0.875)
    expect(mesh('a').material.emissiveIntensity).toBeGreaterThan(0)
    expect(leaving.visible).toBe(true)
  })
})
