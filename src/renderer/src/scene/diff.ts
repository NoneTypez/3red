import { geometryKey } from '../../../shared/geometry'
import { isGroup, materialOf, type SceneDocument, type SceneObject } from '../../../shared/scene'

/** What changed between two scene documents, by object id and content (task 4.7). */
export interface SceneDiff {
  /** Ids not in the previous document. */
  added: Set<string>
  /** Ids not in the next document. */
  removed: Set<string>
  /** Same parent; position, rotation or scale differ. */
  moved: Set<string>
  /** The parent differs: world placement is kept (4.4), so nothing glides, but the step touched it. */
  reparented: Set<string>
  /** Mesh material values differ (colour, roughness, metalness, flat shading). */
  restyled: Set<string>
  /** Mesh geometry differs (a resize, a boolean). */
  reshaped: Set<string>
  /** Nothing of the above; a rename alone is empty. */
  empty: boolean
}

const sameVec = (a: readonly number[], b: readonly number[]) =>
  a.every((value, i) => value === b[i])

function placementDiffers(a: SceneObject, b: SceneObject): boolean {
  return (
    !sameVec(a.position, b.position) ||
    !sameVec(a.rotation, b.rotation) ||
    !sameVec(a.scale, b.scale)
  )
}

/**
 * Compares by content, not by reference: the render request (4.6) applies main's document before the
 * store delivers an equal one, which must change nothing. `prev === null` means every object is added.
 */
export function diffScene(prev: SceneDocument | null, next: SceneDocument): SceneDiff {
  const before = new Map((prev?.objects ?? []).map((object) => [object.id, object]))
  const after = new Set(next.objects.map((object) => object.id))
  const diff: SceneDiff = {
    added: new Set(),
    removed: new Set([...before.keys()].filter((id) => !after.has(id))),
    moved: new Set(),
    reparented: new Set(),
    restyled: new Set(),
    reshaped: new Set(),
    empty: true
  }
  for (const object of next.objects) {
    const old = before.get(object.id)
    if (!old) {
      diff.added.add(object.id)
      continue
    }
    if (old.parent !== object.parent) diff.reparented.add(object.id)
    else if (placementDiffers(old, object)) diff.moved.add(object.id)
    if (isGroup(old) || isGroup(object)) continue
    const [a, b] = [materialOf(old), materialOf(object)]
    if (
      a.color.toLowerCase() !== b.color.toLowerCase() ||
      a.roughness !== b.roughness ||
      a.metalness !== b.metalness ||
      a.flatShading !== b.flatShading ||
      JSON.stringify(old.texture) !== JSON.stringify(object.texture)
    )
      diff.restyled.add(object.id)
    if (geometryKey(old.geometry) !== geometryKey(object.geometry)) diff.reshaped.add(object.id)
  }
  diff.empty = [
    diff.added,
    diff.removed,
    diff.moved,
    diff.reparented,
    diff.restyled,
    diff.reshaped
  ].every((set) => set.size === 0)
  return diff
}

/**
 * The meshes to glow for a change (task 4.7): every touched mesh, and the descendant meshes of every
 * touched group (a group has no material of its own). Removed objects are gone, so never included.
 */
export function glowTargets(diff: SceneDiff, next: SceneDocument): Set<string> {
  const touched = new Set([
    ...diff.added,
    ...diff.moved,
    ...diff.reparented,
    ...diff.restyled,
    ...diff.reshaped
  ])
  const byId = new Map(next.objects.map((object) => [object.id, object]))
  const lit = (object: SceneObject): boolean => {
    // Walk up: a mesh glows when it or any ancestor was touched.
    let current: SceneObject | undefined = object
    while (current) {
      if (touched.has(current.id)) return true
      current = current.parent === undefined ? undefined : byId.get(current.parent)
    }
    return false
  }
  return new Set(next.objects.filter((o) => !isGroup(o) && lit(o)).map((o) => o.id))
}
