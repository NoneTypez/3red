// Scene core (task 1.4): the scene as plain data and a pure reducer over scene actions.
// No three.js here; the 3D view renders a SceneDocument, and agent tools produce SceneActions.

import { z } from 'zod'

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

export const geometrySchema = z.discriminatedUnion('kind', [
  boxGeometrySchema,
  sphereGeometrySchema,
  cylinderGeometrySchema,
  coneGeometrySchema,
  torusGeometrySchema,
  planeGeometrySchema
])

export type Geometry = z.infer<typeof geometrySchema>

/** The primitive shapes, in the order the agent sees them. */
export const primitiveKinds = ['box', 'sphere', 'cylinder', 'cone', 'torus', 'plane'] as const
export type PrimitiveKind = (typeof primitiveKinds)[number]

/** Segments of the second direction of a sphere or torus: two thirds, at least 3 (12 -> 8). */
export function minorSegments(segments: number): number {
  return Math.max(SEGMENTS_MIN, Math.round((segments * 2) / 3))
}

/**
 * Height of the centre above the grid at which the shape rests on it, unrotated. A plane floats
 * 1 cm above the grid so the two do not flicker through each other (assumption).
 */
export function restingHeight(geometry: Geometry): number {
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
  }
}

export const sceneObjectSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().trim().min(1),
  geometry: geometrySchema,
  /** world units */
  position: vec3,
  /** Euler angles in radians, XYZ order */
  rotation: vec3,
  scale: z.tuple([positive, positive, positive]).readonly(),
  /** sRGB hex, e.g. #8a9a5b */
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  // Material (task 4.3). Optional: scenes saved before 4.3 have none; materialOf fills the defaults.
  /** 0 = mirror-smooth, 1 = fully rough */
  roughness: unit.optional(),
  /** 0 = dielectric, 1 = metal */
  metalness: unit.optional(),
  /** Faceted low-poly look: one normal per face */
  flatShading: z.boolean().optional()
})

export type SceneObject = z.infer<typeof sceneObjectSchema>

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
export function materialOf(object: SceneObject): Material {
  return {
    color: object.color,
    roughness: object.roughness ?? DEFAULT_ROUGHNESS,
    metalness: object.metalness ?? DEFAULT_METALNESS,
    flatShading: object.flatShading ?? DEFAULT_FLAT_SHADING
  }
}

export const sceneDocumentSchema = z.strictObject({
  /** Objects in the order they were added. */
  objects: z.array(sceneObjectSchema).readonly()
})

export type SceneDocument = z.infer<typeof sceneDocumentSchema>

export type SceneAction =
  | { readonly type: 'add'; readonly object: SceneObject }
  | { readonly type: 'remove'; readonly id: string }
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
    }

export const emptyScene: SceneDocument = { objects: [] }

/** A scene action that cannot be applied; the message is meant for the agent. */
export class SceneActionError extends Error {
  override name = 'SceneActionError'
}

/** Names compare without case and outer spaces: the agent refers to objects by name (4.2). */
function nameKey(name: string): string {
  return name.trim().toLowerCase()
}

/**
 * The object with that name, or undefined. Throws SceneActionError when several share it: scenes
 * saved before names became unique (4.2) may hold duplicates, and guessing could edit the wrong one.
 */
export function findObjectByName(doc: SceneDocument, name: string): SceneObject | undefined {
  const matches = doc.objects.filter((o) => nameKey(o.name) === nameKey(name))
  if (matches.length > 1) {
    throw new SceneActionError(`Several objects are named "${name.trim()}"; cannot tell which one.`)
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
      return { ...doc, objects: [...doc.objects, object] }
    }
    case 'transform': {
      const current = doc.objects.find((o) => o.id === action.id)
      if (!current) throw new SceneActionError(`No object with id "${action.id}".`)
      const next = parseObject({
        ...current,
        ...(action.position ? { position: action.position } : {}),
        ...(action.rotation ? { rotation: action.rotation } : {}),
        ...(action.scale ? { scale: action.scale } : {})
      })
      return { ...doc, objects: doc.objects.map((o) => (o.id === action.id ? next : o)) }
    }
    case 'material': {
      const current = doc.objects.find((o) => o.id === action.id)
      if (!current) throw new SceneActionError(`No object with id "${action.id}".`)
      const next = parseObject({
        ...current,
        ...(action.color !== undefined ? { color: action.color } : {}),
        ...(action.roughness !== undefined ? { roughness: action.roughness } : {}),
        ...(action.metalness !== undefined ? { metalness: action.metalness } : {}),
        ...(action.flatShading !== undefined ? { flatShading: action.flatShading } : {})
      })
      return { ...doc, objects: doc.objects.map((o) => (o.id === action.id ? next : o)) }
    }
    case 'remove': {
      if (!doc.objects.some((o) => o.id === action.id)) {
        throw new SceneActionError(`No object with id "${action.id}".`)
      }
      return { ...doc, objects: doc.objects.filter((o) => o.id !== action.id) }
    }
  }
}
