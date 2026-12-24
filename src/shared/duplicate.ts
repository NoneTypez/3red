// Copies of an object with everything inside it, in a row or a ring (task 13.2). Pure: main's
// duplicate tool commits the copies as one batch of adds.

import { Matrix4 } from 'three'
import { SceneActionError, type SceneDocument, type SceneObject, subtreeIds } from './scene'
import { decompose, localMatrix, vec } from './transform'

type Vec3 = readonly [number, number, number]

export const DUPLICATE_MAX = 32

export interface DuplicateOptions {
  /** How many copies, 1 to DUPLICATE_MAX. */
  readonly count: number
  /** Copy k moves by k x offset, in its parent's space. */
  readonly offset?: Vec3
  /** Copy k also turns by k x angle (radians) about the parent's vertical axis through `center`. */
  readonly angle?: number
  /** [x, z] of that axis in the parent's space; default the parent origin. */
  readonly center?: readonly [number, number]
}

/** Names compare like the name lookup: without case and outer spaces (4.2). */
const key = (name: string) => name.trim().toLowerCase()

const TRAILING_NUMBER = /^(.*\S)\s+\d+$/

/** The object and everything inside it, each parent before its children (adds need the parent). */
function subtreeInOrder(doc: SceneDocument, id: string): SceneObject[] {
  const ids = subtreeIds(doc, id)
  const ordered = doc.objects.filter((o) => o.id === id)
  for (let i = 0; i < ordered.length; i++) {
    const parent = ordered[i].id
    ordered.push(...doc.objects.filter((o) => o.parent === parent && ids.has(o.id)))
  }
  return ordered
}

/** The root's place for copy k: moved by k x offset, then turned by k x angle about the axis. */
function placed(
  root: SceneObject,
  k: number,
  options: DuplicateOptions
): Pick<SceneObject, 'position' | 'rotation' | 'scale'> {
  const [ox, oy, oz] = options.offset ?? [0, 0, 0]
  const [x, y, z] = root.position
  const position = vec(x + k * ox, y + k * oy, z + k * oz)
  // A row keeps the root's own rotation numbers (4.4); a turn recomputes them.
  if (!options.angle) return { position, rotation: root.rotation, scale: root.scale }
  const moved = { ...root, position }
  const [cx, cz] = options.center ?? [0, 0]
  const matrix = localMatrix(moved)
    .premultiply(new Matrix4().makeTranslation(-cx, 0, -cz))
    .premultiply(new Matrix4().makeRotationY(k * options.angle))
    .premultiply(new Matrix4().makeTranslation(cx, 0, cz))
  return decompose(matrix)
}

/**
 * The copies of object `id` with its subtree: new ids, the root in the same parent. Each copy takes
 * one number n, the smallest from 2 up that makes all its names free: a trailing number is replaced
 * ("Leg 1" -> "Leg 2"), or, when that would give two names of one copy the same name, every name
 * keeps its own and gets " n" appended. Throws SceneActionError when the copies cannot be made.
 */
export function duplicateObjects(
  doc: SceneDocument,
  id: string,
  options: DuplicateOptions,
  newId: () => string
): SceneObject[] {
  const { count } = options
  if (!Number.isInteger(count) || count < 1 || count > DUPLICATE_MAX) {
    throw new SceneActionError(`count must be a whole number from 1 to ${DUPLICATE_MAX}.`)
  }
  const subtree = subtreeInOrder(doc, id)
  const root = subtree[0]
  if (!root) throw new SceneActionError(`No object with id "${id}".`)
  if (new Set(subtree.map((o) => key(o.name))).size !== subtree.length) {
    throw new SceneActionError(
      `Several objects inside "${root.name}" share a name; rename them first with rename_object and nth.`
    )
  }
  const names = subtree.map((o) => o.name.trim())
  const bases = names.map((name) => name.match(TRAILING_NUMBER)?.[1] ?? name)
  const replace = new Set(bases.map(key)).size === subtree.length
  const nameOf = (i: number, n: number) => `${replace ? bases[i] : names[i]} ${n}`

  const used = new Set(doc.objects.map((o) => key(o.name)))
  const copies: SceneObject[] = []
  let n = 2
  for (let k = 1; k <= count; k++) {
    while (subtree.some((_, i) => used.has(key(nameOf(i, n))))) n++
    const ids = new Map(subtree.map((o) => [o.id, newId()]))
    subtree.forEach((o, i) => {
      const name = nameOf(i, n)
      used.add(key(name))
      const copy = { ...o, id: ids.get(o.id) as string, name }
      if (o === root) copies.push({ ...copy, ...placed(root, k, options) })
      else copies.push({ ...copy, parent: ids.get(o.parent as string) as string })
    })
    n++
  }
  return copies
}
