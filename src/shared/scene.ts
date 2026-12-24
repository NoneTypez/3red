// Scene core (task 1.4): the scene as plain data and a pure reducer over scene actions.
// No three.js rendering here (only its math, in ./transform); the 3D view renders a SceneDocument,
// and agent tools produce SceneActions.

import { z } from 'zod'
import { extrudeProblem, latheClosed, latheProblem } from './profile'
import { keepWorldUnder, matchesWorld } from './transform'

const finite = z.number().finite()
const positive = finite.positive()
const vec3 = z.tuple([finite, finite, finite]).readonly()
const unit = finite.min(0).max(1)

/** Fewest and most segments around a round shape (low-poly by default, owner 2026-12-19). */
export const SEGMENTS_MIN = 3
export const SEGMENTS_MAX = 64
/** Segments around a round shape when the agent gives none. */
export const DEFAULT_SEGMENTS = 12
const segments = z.number().int().min(SEGMENTS_MIN).max(SEGMENTS_MAX)

export const boxGeometrySchema = z.strictObject({
  kind: z.literal('box'),
  width: positive,
  height: positive,
  depth: positive
})

export const sphereGeometrySchema = z.strictObject({
  kind: z.literal('sphere'),
  radius: positive,
  /** Around the equator; the poles get `minorSegments(segments)`. */
  segments
})

export const cylinderGeometrySchema = z.strictObject({
  kind: z.literal('cylinder'),
  radius: positive,
  height: positive,
  segments
})

export const coneGeometrySchema = z.strictObject({
  kind: z.literal('cone'),
  /** Radius of the base. */
  radius: positive,
  height: positive,
  segments
})

export const torusGeometrySchema = z.strictObject({
  kind: z.literal('torus'),
  /** From the centre to the middle of the tube. */
  radius: positive,
  /** Radius of the tube. */
  tube: positive,
  /** Around the ring; around the tube `minorSegments(segments)`. */
  segments
})

export const planeGeometrySchema = z.strictObject({
  kind: z.literal('plane'),
  /** A flat rectangle lying on the ground plane: size along X. */
  width: positive,
  /** Size along Z. */
  depth: positive
})

/** Most points of a profile (13.3). */
export const PROFILE_POINTS_MAX = 64

export const extrudeGeometrySchema = z
  .strictObject({
    kind: z.literal('extrude'),
    /** The outline [x, y] as a closed polygon, at least 3 points; the last joins the first. */
    points: z
      .array(z.tuple([finite, finite]).readonly())
      .min(3)
      .max(PROFILE_POINTS_MAX)
      .readonly(),
    /** Thickness along Z. */
    depth: positive
  })
  .check((ctx) => {
    const problem = extrudeProblem(ctx.value.points)
    if (problem)
      ctx.issues.push({
        code: 'custom',
        message: problem,
        input: ctx.value.points,
        path: ['points']
      })
  })

export const latheGeometrySchema = z
  .strictObject({
    kind: z.literal('lathe'),
    /** The profile [r, y] turned about the Y axis: 2 points or more, r >= 0. */
    points: z
      .array(z.tuple([finite.min(0), finite]).readonly())
      .min(2)
      .max(PROFILE_POINTS_MAX)
      .readonly(),
    /** Around the axis. */
    segments
  })
  .check((ctx) => {
    const problem = latheProblem(ctx.value.points)
    if (problem)
      ctx.issues.push({
        code: 'custom',
        message: problem,
        input: ctx.value.points,
        path: ['points']
      })
  })

export const primitiveGeometrySchema = z.discriminatedUnion('kind', [
  boxGeometrySchema,
  sphereGeometrySchema,
  cylinderGeometrySchema,
  coneGeometrySchema,
  torusGeometrySchema,
  planeGeometrySchema,
  extrudeGeometrySchema,
  latheGeometrySchema
])

export type PrimitiveGeometry = z.infer<typeof primitiveGeometrySchema>

/** Boolean operations (task 4.5), in the order the agent sees them. */
export const booleanOperations = ['union', 'subtract', 'intersect'] as const
export type BooleanOperation = (typeof booleanOperations)[number]

/** One cut or join of a boolean shape: the tool's shape and its place in the object's own space. */
export interface BooleanStep {
  readonly operation: BooleanOperation
  readonly geometry: Geometry
  readonly position: readonly [number, number, number]
  readonly rotation: readonly [number, number, number]
  readonly scale: readonly [number, number, number]
}

/**
 * A shape kept as a recipe (owner, 4.5): the base shape, then each step applied in order. The mesh
 * is rebuilt from it; nothing but numbers is stored.
 */
export interface BooleanGeometry {
  readonly kind: 'boolean'
  readonly base: Geometry
  readonly steps: readonly BooleanStep[]
}

export type Geometry = PrimitiveGeometry | BooleanGeometry

const booleanStepSchema: z.ZodType<BooleanStep> = z.strictObject({
  operation: z.enum(booleanOperations),
  get geometry() {
    return geometrySchema
  },
  position: vec3,
  rotation: vec3,
  scale: z.tuple([positive, positive, positive]).readonly()
})

export const booleanGeometrySchema: z.ZodType<BooleanGeometry> = z.strictObject({
  kind: z.literal('boolean'),
  get base() {
    return geometrySchema
  },
  steps: z.array(booleanStepSchema).min(1).readonly()
})

export const geometrySchema: z.ZodType<Geometry> = z.union([
  primitiveGeometrySchema,
  booleanGeometrySchema
])

/** The primitive shapes, in the order the agent sees them. */
export const primitiveKinds = [
  'box',
  'sphere',
  'cylinder',
  'cone',
  'torus',
  'plane',
  'extrude',
  'lathe'
] as const
export type PrimitiveKind = (typeof primitiveKinds)[number]

/** Segments of the second direction of a sphere or torus: two thirds, at least 3 (12 -> 8). */
export function minorSegments(segments: number): number {
  return Math.max(SEGMENTS_MIN, Math.round((segments * 2) / 3))
}

/**
 * Height of the centre above the grid at which the shape rests on it, unrotated. A plane floats
 * 1 cm above the grid so the two do not flicker through each other (assumption).
 */
export function restingHeight(geometry: PrimitiveGeometry): number {
  switch (geometry.kind) {
    case 'box':
    case 'cylinder':
    case 'cone':
      return geometry.height / 2
    case 'sphere':
      return geometry.radius
    case 'torus':
      // The ring stands upright in the XY plane, as three.js builds it.
      return geometry.radius + geometry.tube
    case 'plane':
      return 0.01
    case 'extrude':
    case 'lathe': {
      // Centred on its bounds along Y, so it rests at half its height.
      const ys = geometry.points.map(([, y]) => y)
      return (Math.max(...ys) - Math.min(...ys)) / 2
    }
  }
}

const hexColor = z.string().regex(/^#[0-9a-f]{6}$/i)

/** Procedural patterns (tasks 11.1 and 11.2, ADR-012). */
export const texturePatterns = ['wood', 'planks', 'stone', 'brick', 'noise'] as const

/** A procedural texture over the object's colour (task 11.1). */
export const textureSchema = z.strictObject({
  pattern: z.enum(texturePatterns),
  /** The second colour, sRGB hex; the first is the object's colour */
  color2: hexColor,
  /** Size of one 64-pixel tile in world units */
  scale: positive
})

export type Texture = z.infer<typeof textureSchema>

/** Id of the parent object (task 4.4); left out = the scene root. Transforms are relative to it. */
const parentField = z.string().min(1).optional()

export const meshObjectSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().trim().min(1),
  geometry: geometrySchema,
  /** world units, relative to the parent */
  position: vec3,
  /** Euler angles in radians, XYZ order, relative to the parent */
  rotation: vec3,
  scale: z.tuple([positive, positive, positive]).readonly(),
  /** sRGB hex, e.g. #8a9a5b */
  color: hexColor,
  // Material (task 4.3). Optional: scenes saved before 4.3 have none; materialOf fills the defaults.
  /** 0 = mirror-smooth, 1 = fully rough */
  roughness: unit.optional(),
  /** 0 = dielectric, 1 = metal */
  metalness: unit.optional(),
  /** Faceted low-poly look: one normal per face */
  flatShading: z.boolean().optional(),
  /** Optional (task 11.1): left out = plain colour, as in every scene saved before 11.1 */
  texture: textureSchema.optional(),
  parent: parentField
})

/** An empty node with a name and a transform (owner, 4.4): its children move with it. */
export const groupObjectSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().trim().min(1),
  kind: z.literal('group'),
  position: vec3,
  rotation: vec3,
  scale: z.tuple([positive, positive, positive]).readonly(),
  parent: parentField
})

export const sceneObjectSchema = z.union([meshObjectSchema, groupObjectSchema])

export type MeshObject = z.infer<typeof meshObjectSchema>
export type GroupObject = z.infer<typeof groupObjectSchema>
export type SceneObject = z.infer<typeof sceneObjectSchema>

export function isGroup(object: SceneObject): object is GroupObject {
  return 'kind' in object && object.kind === 'group'
}

/** Material defaults (owner, 4.3): rough, not metal, flat-shaded for the low-poly look. */
export const DEFAULT_ROUGHNESS = 1
export const DEFAULT_METALNESS = 0
export const DEFAULT_FLAT_SHADING = true

export interface Material {
  color: string
  roughness: number
  metalness: number
  flatShading: boolean
}

/** The object's material with the defaults filled in. */
export function materialOf(object: MeshObject): Material {
  return {
    color: object.color,
    roughness: object.roughness ?? DEFAULT_ROUGHNESS,
    metalness: object.metalness ?? DEFAULT_METALNESS,
    flatShading: object.flatShading ?? DEFAULT_FLAT_SHADING
  }
}

/**
 * What is wrong with the hierarchy, or null: every parent must be an object of the scene, and no
 * object may be its own ancestor (task 4.4).
 */
export function hierarchyProblem(objects: readonly SceneObject[]): string | null {
  const byId = new Map(objects.map((o) => [o.id, o]))
  for (const object of objects) {
    if (object.parent !== undefined && !byId.has(object.parent)) {
      return `"${object.name}" has a parent that is not in the scene.`
    }
    const seen = new Set<string>()
    let current: SceneObject | undefined = object
    while (current?.parent !== undefined) {
      if (seen.has(current.id)) return `"${object.name}" is inside itself.`
      seen.add(current.id)
      current = byId.get(current.parent)
    }
  }
  return null
}

export const sceneDocumentSchema = z
  .strictObject({
    /** Objects in the order they were added. */
    objects: z.array(sceneObjectSchema).readonly()
  })
  .superRefine((doc, ctx) => {
    const problem = hierarchyProblem(doc.objects)
    if (problem) ctx.addIssue({ code: 'custom', message: problem, path: ['objects'] })
  })

export type SceneDocument = z.infer<typeof sceneDocumentSchema>

export type SceneAction =
  | { readonly type: 'add'; readonly object: SceneObject }
  /** Removes the object and everything inside it (owner, 4.4). */
  | { readonly type: 'remove'; readonly id: string }
  /** A new name, free in the scene apart from the object itself (13.1). */
  | { readonly type: 'rename'; readonly id: string; readonly name: string }
  /** A new parent (null = the scene root); the object stays where it is in the scene (owner, 4.4). */
  | { readonly type: 'parent'; readonly id: string; readonly parent: string | null }
  /**
   * Cuts or joins `tool` into `id` (owner, 4.5): the target keeps its name, material, place and
   * parent and gains a step in its recipe; the tool object is removed.
   */
  | {
      readonly type: 'boolean'
      readonly id: string
      readonly tool: string
      readonly operation: BooleanOperation
    }
  /** Several actions applied in order, all or none (task 4.4). */
  | { readonly type: 'batch'; readonly actions: readonly SceneAction[] }
  | {
      readonly type: 'transform'
      readonly id: string
      /** Absolute values; a field left out keeps its value (task 4.2). */
      readonly position?: SceneObject['position']
      readonly rotation?: SceneObject['rotation']
      readonly scale?: SceneObject['scale']
    }
  | {
      readonly type: 'material'
      readonly id: string
      /** A field left out keeps its value (task 4.3). */
      readonly color?: string
      readonly roughness?: number
      readonly metalness?: number
      readonly flatShading?: boolean
      /** null removes the texture (task 11.1). */
      readonly texture?: Texture | null
    }

export const emptyScene: SceneDocument = { objects: [] }

/** A scene action that cannot be applied; the message is meant for the agent. */
export class SceneActionError extends Error {
  override name = 'SceneActionError'
}

/** Names compare without case and outer spaces: the agent refers to objects by name (4.2). */
export function nameKey(name: string): string {
  return name.trim().toLowerCase()
}

/** Every object with that name, in scene order (= list_objects order). */
export function objectsNamed(doc: SceneDocument, name: string): SceneObject[] {
  return doc.objects.filter((o) => nameKey(o.name) === nameKey(name))
}

/**
 * The object with that name, or undefined. Throws SceneActionError when several share it: scenes
 * saved before names became unique (4.2) may hold duplicates, and guessing could edit the wrong one.
 */
export function findObjectByName(doc: SceneDocument, name: string): SceneObject | undefined {
  const matches = objectsNamed(doc, name)
  if (matches.length > 1) {
    throw new SceneActionError(
      `Several objects are named "${name.trim()}"; cannot tell which one. Rename them first with rename_object and nth.`
    )
  }
  return matches[0]
}

function parseObject(object: SceneObject): SceneObject {
  const parsed = sceneObjectSchema.safeParse(object)
  if (!parsed.success) {
    throw new SceneActionError(`Invalid object: ${z.prettifyError(parsed.error)}`)
  }
  return parsed.data
}

/** The ids of the object and of everything inside it. */
export function subtreeIds(doc: SceneDocument, id: string): Set<string> {
  const ids = new Set([id])
  let grew = true
  while (grew) {
    grew = false
    for (const o of doc.objects) {
      if (o.parent !== undefined && ids.has(o.parent) && !ids.has(o.id)) {
        ids.add(o.id)
        grew = true
      }
    }
  }
  return ids
}

function find(doc: SceneDocument, id: string): SceneObject {
  const object = doc.objects.find((o) => o.id === id)
  if (!object) throw new SceneActionError(`No object with id "${id}".`)
  return object
}

function replace(doc: SceneDocument, next: SceneObject): SceneDocument {
  return { ...doc, objects: doc.objects.map((o) => (o.id === next.id ? next : o)) }
}

/** The object as a mesh with volume, for boolean (4.5); a group or a plane is refused. */
function solid(object: SceneObject): MeshObject {
  if (isGroup(object)) {
    throw new SceneActionError(`"${object.name}" is a group; boolean works on single objects.`)
  }
  if (object.geometry.kind === 'plane') {
    throw new SceneActionError(`"${object.name}" is a plane and has no volume to cut or join.`)
  }
  if (object.geometry.kind === 'lathe' && !latheClosed(object.geometry.points)) {
    throw new SceneActionError(
      `"${object.name}" is an open lathe (its profile neither starts and ends on the axis nor ends where it starts) and has no volume to cut or join.`
    )
  }
  return object
}

/** Returns the next document; never mutates `doc`. Throws SceneActionError on an invalid action. */
export function applySceneAction(doc: SceneDocument, action: SceneAction): SceneDocument {
  switch (action.type) {
    case 'add': {
      const object = parseObject(action.object)
      if (doc.objects.some((o) => o.id === object.id)) {
        throw new SceneActionError(`An object with id "${object.id}" already exists.`)
      }
      if (doc.objects.some((o) => nameKey(o.name) === nameKey(object.name))) {
        throw new SceneActionError(
          `An object named "${object.name}" already exists; pick another name.`
        )
      }
      if (object.parent !== undefined && !doc.objects.some((o) => o.id === object.parent)) {
        throw new SceneActionError(`No object with id "${object.parent}".`)
      }
      return { ...doc, objects: [...doc.objects, object] }
    }
    case 'transform': {
      const current = find(doc, action.id)
      return replace(
        doc,
        parseObject({
          ...current,
          ...(action.position ? { position: action.position } : {}),
          ...(action.rotation ? { rotation: action.rotation } : {}),
          ...(action.scale ? { scale: action.scale } : {})
        })
      )
    }
    case 'material': {
      const current = find(doc, action.id)
      if (isGroup(current)) {
        throw new SceneActionError(
          `"${current.name}" is a group and has no material; set the material of the objects in it.`
        )
      }
      const { texture: _old, ...rest } = current
      const texture = action.texture === undefined ? current.texture : action.texture
      return replace(
        doc,
        parseObject({
          ...rest,
          ...(texture ? { texture } : {}),
          ...(action.color !== undefined ? { color: action.color } : {}),
          ...(action.roughness !== undefined ? { roughness: action.roughness } : {}),
          ...(action.metalness !== undefined ? { metalness: action.metalness } : {}),
          ...(action.flatShading !== undefined ? { flatShading: action.flatShading } : {})
        })
      )
    }
    case 'rename': {
      const current = find(doc, action.id)
      const taken = doc.objects.find(
        (o) => o.id !== action.id && nameKey(o.name) === nameKey(action.name)
      )
      if (taken) {
        throw new SceneActionError(
          `An object named "${taken.name}" already exists; pick another name.`
        )
      }
      return replace(doc, parseObject({ ...current, name: action.name }))
    }
    case 'remove': {
      find(doc, action.id)
      const gone = subtreeIds(doc, action.id)
      return { ...doc, objects: doc.objects.filter((o) => !gone.has(o.id)) }
    }
    case 'parent': {
      const current = find(doc, action.id)
      if (action.parent !== null) {
        const parent = find(doc, action.parent)
        if (subtreeIds(doc, action.id).has(parent.id)) {
          throw new SceneActionError(
            parent.id === current.id
              ? `"${current.name}" cannot be its own parent.`
              : `"${parent.name}" is inside "${current.name}"; it cannot become its parent.`
          )
        }
      }
      const { parent: _old, ...rest } = current
      return replace(
        doc,
        parseObject({
          ...rest,
          ...keepWorldUnder(doc.objects, action.id, action.parent),
          ...(action.parent !== null ? { parent: action.parent } : {})
        } as SceneObject)
      )
    }
    case 'boolean': {
      if (action.id === action.tool) {
        const same = find(doc, action.id)
        throw new SceneActionError(`"${same.name}" cannot be cut or joined with itself.`)
      }
      const target = solid(find(doc, action.id))
      const tool = solid(find(doc, action.tool))
      if (doc.objects.some((o) => o.parent === tool.id)) {
        throw new SceneActionError(
          `"${tool.name}" has objects inside it; move them out first (set_parent).`
        )
      }
      const placement = keepWorldUnder(doc.objects, tool.id, target.id)
      if (!matchesWorld(doc.objects, tool.id, target.id, placement)) {
        throw new SceneActionError(
          `"${tool.name}" cannot be placed in "${target.name}" without skewing: one of them, or a group above either, has an unequal scale under a turn. ` +
            'Give both objects and the groups above them a scale of [1, 1, 1] and set sizes in their shapes instead.'
        )
      }
      const step: BooleanStep = {
        operation: action.operation,
        geometry: tool.geometry,
        ...placement
      }
      const geometry: BooleanGeometry =
        target.geometry.kind === 'boolean'
          ? { ...target.geometry, steps: [...target.geometry.steps, step] }
          : { kind: 'boolean', base: target.geometry, steps: [step] }
      const next = parseObject({ ...target, geometry })
      return {
        ...doc,
        objects: doc.objects
          .filter((o) => o.id !== tool.id)
          .map((o) => (o.id === target.id ? next : o))
      }
    }
    case 'batch':
      return action.actions.reduce(applySceneAction, doc)
  }
}
