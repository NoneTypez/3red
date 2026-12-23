import {
  Color,
  type Euler,
  type Group,
  Matrix4,
  type Object3D,
  Quaternion,
  type Vector3
} from 'three'
import type { SceneDocument } from '../../../shared/scene'
import { diffScene, glowTargets } from './diff'
import { sceneGlow, sceneMotion, tweenProgress } from './motion'
import { disposeMesh, isSceneMesh, type SceneMesh, syncScene } from './sync'

/** Live scene changes in the 3D view (task 4.7): fades, glides and the indigo glow, driven by a clock. */
export interface Animator {
  /** Make `objects` match `doc`. live=false: at once, tweens finished, leaving disposed, glow off. */
  apply(doc: SceneDocument, live: boolean, now: number): void
  /** The current step ended or changed: the glow fades out over scene-glow. */
  endGlow(now: number): void
  /** Advance every tween; dispose leaving meshes whose fade ended. */
  tick(now: number): void
  /** Run fn with every node at its final values, opaque, no glow, leaving hidden; restore after. */
  settled<T>(fn: () => T): T
  dispose(): void
}

interface Timing {
  start: number
  duration: number
}

interface Placement extends Timing {
  fromPosition: Vector3
  fromQuaternion: Quaternion
  fromScale: Vector3
  toPosition: Vector3
  toQuaternion: Quaternion
  toScale: Vector3
  /** The document's own Euler numbers, set exactly when the glide ends (4.4 keeps them). */
  toRotation: Euler
}

interface Style extends Timing {
  fromColor: Color
  toColor: Color
  fromRoughness: number
  toRoughness: number
  fromMetalness: number
  toMetalness: number
}

interface Fade extends Timing {
  from: number
  to: number
}

interface Saved {
  node: Object3D
  position: Vector3
  rotation: Euler
  scale: Vector3
  color?: Color
  /** Whether the mesh had a texture map (11.1) */
  textured?: boolean
  roughness?: number
  metalness?: number
  opacity?: number
  emissiveIntensity?: number
}

const glowColor = new Color(sceneGlow.color)

function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t
}

function setTransparent(mesh: SceneMesh, transparent: boolean): void {
  if (mesh.material.transparent === transparent) return
  // Changes the shader program: three.js rebuilds it only after needsUpdate.
  mesh.material.transparent = transparent
  mesh.material.needsUpdate = true
}

function freeMesh(mesh: SceneMesh): void {
  mesh.removeFromParent()
  disposeMesh(mesh)
}

function nodesById(root: Group): Map<string, Object3D> {
  const nodes = new Map<string, Object3D>()
  root.traverse((node) => {
    const id = node.userData.sceneId
    if (node !== root && typeof id === 'string') nodes.set(id, node)
  })
  return nodes
}

function meshesOf(root: Group): SceneMesh[] {
  const meshes: SceneMesh[] = []
  root.traverse((node) => {
    if (isSceneMesh(node)) meshes.push(node)
  })
  return meshes
}

/**
 * Animates `objects` towards each document it is given. It captures what is on screen, lets syncScene set
 * the final values, then tweens from the captured ones. Removed meshes move to `leaving` (outside the framed
 * model) and fade there. three.js objects only, no renderer: the clock is passed in, so tests drive it.
 */
export function createAnimator(
  objects: Group,
  leaving: Group,
  options: { reducedMotion?: () => boolean } = {}
): Animator {
  const placements = new Map<Object3D, Placement>()
  const styles = new Map<SceneMesh, Style>()
  /** Fade-ins of new meshes in `objects`. */
  const fadesIn = new Map<SceneMesh, Fade>()
  /** Fade-outs of removed meshes in `leaving`. */
  const fadesOut = new Map<SceneMesh, Fade>()
  const glows = new Map<SceneMesh, Fade>()
  let prev: SceneDocument | null = null

  const duration = (ms: number) => (options.reducedMotion?.() ? 0 : ms)

  function stepPlacement(node: Object3D, tween: Placement, t: number): void {
    if (t >= 1) {
      node.position.copy(tween.toPosition)
      node.rotation.copy(tween.toRotation)
      node.scale.copy(tween.toScale)
      return
    }
    node.position.lerpVectors(tween.fromPosition, tween.toPosition, t)
    node.quaternion.slerpQuaternions(tween.fromQuaternion, tween.toQuaternion, t)
    node.scale.lerpVectors(tween.fromScale, tween.toScale, t)
  }

  function stepStyle(mesh: SceneMesh, tween: Style, t: number): void {
    // three.js keeps colours in linear space, so this lerp is linear.
    mesh.material.color.lerpColors(tween.fromColor, tween.toColor, t)
    mesh.material.roughness = lerp(tween.fromRoughness, tween.toRoughness, t)
    mesh.material.metalness = lerp(tween.fromMetalness, tween.toMetalness, t)
  }

  function tick(now: number): void {
    for (const [node, tween] of placements) {
      const t = tweenProgress(now, tween.start, tween.duration)
      stepPlacement(node, tween, t)
      if (t >= 1) placements.delete(node)
    }
    for (const [mesh, tween] of styles) {
      const t = tweenProgress(now, tween.start, tween.duration)
      stepStyle(mesh, tween, t)
      if (t >= 1) styles.delete(mesh)
    }
    for (const [mesh, tween] of fadesIn) {
      const t = tweenProgress(now, tween.start, tween.duration)
      mesh.material.opacity = lerp(tween.from, tween.to, t)
      if (t >= 1) {
        mesh.material.opacity = 1
        setTransparent(mesh, false)
        fadesIn.delete(mesh)
      }
    }
    for (const [mesh, tween] of fadesOut) {
      const t = tweenProgress(now, tween.start, tween.duration)
      mesh.material.opacity = lerp(tween.from, tween.to, t)
      if (t >= 1) {
        freeMesh(mesh)
        fadesOut.delete(mesh)
      }
    }
    for (const [mesh, tween] of glows) {
      const t = tweenProgress(now, tween.start, tween.duration)
      mesh.material.emissiveIntensity = lerp(tween.from, tween.to, t)
      if (t >= 1) glows.delete(mesh)
    }
  }

  function glowTo(mesh: SceneMesh, to: number, now: number): void {
    if (to > 0) mesh.material.emissive.copy(glowColor)
    const from = mesh.material.emissiveIntensity
    if (from === to && !glows.has(mesh)) return
    glows.set(mesh, { start: now, duration: duration(sceneMotion.glow), from, to })
  }

  /** Every tween at its end, leaving meshes freed, glow off: the scene as the document says. */
  function finishAll(): void {
    tick(Number.POSITIVE_INFINITY)
    for (const mesh of [...leaving.children]) if (isSceneMesh(mesh)) freeMesh(mesh)
    fadesOut.clear()
    glows.clear()
    for (const mesh of meshesOf(objects)) mesh.material.emissiveIntensity = 0
  }

  function leave(mesh: SceneMesh, world: Matrix4, now: number): void {
    placements.delete(mesh)
    styles.delete(mesh)
    glows.delete(mesh)
    fadesIn.delete(mesh)
    leaving.updateMatrixWorld(true)
    const local = new Matrix4().copy(leaving.matrixWorld).invert().multiply(world)
    local.decompose(mesh.position, mesh.quaternion, mesh.scale)
    leaving.add(mesh)
    setTransparent(mesh, true)
    fadesOut.set(mesh, {
      start: now,
      duration: duration(sceneMotion.exit),
      from: mesh.material.opacity,
      to: 0
    })
  }

  function apply(doc: SceneDocument, live: boolean, now: number): void {
    if (!live) {
      finishAll()
      syncScene(objects, doc)
      prev = doc
      return
    }
    // What is on screen now is where every new tween starts.
    tick(now)
    const diff = diffScene(prev, doc)
    prev = doc
    const before = nodesById(objects)
    const captured = new Map<string, Saved>()
    for (const id of [...diff.moved, ...diff.restyled]) {
      const node = before.get(id)
      if (node) captured.set(id, save(node))
    }

    syncScene(objects, doc, (mesh, world) => leave(mesh, world, now))

    const after = nodesById(objects)
    for (const id of diff.removed) {
      const node = before.get(id)
      if (node && !isSceneMesh(node)) placements.delete(node)
    }
    for (const id of diff.reparented) {
      const node = after.get(id)
      if (node) placements.delete(node)
    }
    for (const id of diff.moved) {
      const node = after.get(id)
      const from = captured.get(id)
      if (!node || !from) continue
      placements.set(node, {
        start: now,
        duration: duration(sceneMotion.move),
        fromPosition: from.position,
        fromQuaternion: new Quaternion().setFromEuler(from.rotation),
        fromScale: from.scale,
        toPosition: node.position.clone(),
        toQuaternion: node.quaternion.clone(),
        toScale: node.scale.clone(),
        toRotation: node.rotation.clone()
      })
    }
    for (const id of diff.restyled) {
      const node = after.get(id)
      const from = captured.get(id)
      if (!node || !isSceneMesh(node) || !from?.color) continue
      const material = node.material
      styles.set(node, {
        start: now,
        duration: duration(sceneMotion.move),
        // A texture comes or goes at once (white tint under a map): gliding the tint would flash.
        fromColor: from.textured === (material.map !== null) ? from.color : material.color.clone(),
        toColor: material.color.clone(),
        fromRoughness: from.roughness ?? material.roughness,
        toRoughness: material.roughness,
        fromMetalness: from.metalness ?? material.metalness,
        toMetalness: material.metalness
      })
    }
    for (const id of diff.added) {
      const node = after.get(id)
      if (!node || !isSceneMesh(node)) continue
      node.material.opacity = 0
      setTransparent(node, true)
      fadesIn.set(node, { start: now, duration: duration(sceneMotion.enter), from: 0, to: 1 })
    }
    for (const id of glowTargets(diff, doc)) {
      const node = after.get(id)
      if (node && isSceneMesh(node)) glowTo(node, sceneGlow.strength, now)
    }
    // Shows the start of every new tween (or its end, with reduced motion).
    tick(now)
  }

  function endGlow(now: number): void {
    for (const mesh of meshesOf(objects)) {
      if (mesh.material.emissiveIntensity > 0 || glows.has(mesh)) glowTo(mesh, 0, now)
    }
    tick(now)
  }

  function save(node: Object3D): Saved {
    const saved: Saved = {
      node,
      position: node.position.clone(),
      rotation: node.rotation.clone(),
      scale: node.scale.clone()
    }
    if (isSceneMesh(node)) {
      saved.color = node.material.color.clone()
      saved.textured = node.material.map !== null
      saved.roughness = node.material.roughness
      saved.metalness = node.material.metalness
      saved.opacity = node.material.opacity
      saved.emissiveIntensity = node.material.emissiveIntensity
    }
    return saved
  }

  function restore(saved: Saved): void {
    const { node } = saved
    node.position.copy(saved.position)
    node.rotation.copy(saved.rotation)
    node.scale.copy(saved.scale)
    if (!isSceneMesh(node)) return
    if (saved.color) node.material.color.copy(saved.color)
    if (saved.roughness !== undefined) node.material.roughness = saved.roughness
    if (saved.metalness !== undefined) node.material.metalness = saved.metalness
    if (saved.opacity !== undefined) node.material.opacity = saved.opacity
    if (saved.emissiveIntensity !== undefined)
      node.material.emissiveIntensity = saved.emissiveIntensity
  }

  function settled<T>(fn: () => T): T {
    const saved: Saved[] = []
    objects.traverse((node) => {
      if (node !== objects) saved.push(save(node))
    })
    const leavingVisible = leaving.visible
    for (const [node, tween] of placements) stepPlacement(node, tween, 1)
    for (const [mesh, tween] of styles) stepStyle(mesh, tween, 1)
    for (const mesh of fadesIn.keys()) mesh.material.opacity = 1
    for (const mesh of meshesOf(objects)) mesh.material.emissiveIntensity = 0
    leaving.visible = false
    try {
      return fn()
    } finally {
      for (const entry of saved) restore(entry)
      leaving.visible = leavingVisible
    }
  }

  function dispose(): void {
    for (const mesh of [...leaving.children]) if (isSceneMesh(mesh)) freeMesh(mesh)
    placements.clear()
    styles.clear()
    fadesIn.clear()
    fadesOut.clear()
    glows.clear()
  }

  return { apply, endGlow, tick, settled, dispose }
}
