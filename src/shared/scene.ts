// Scene core (task 1.4): the scene as plain data and a pure reducer over scene actions.
// No three.js here; the 3D view renders a SceneDocument, and agent tools produce SceneActions.

import { z } from 'zod'

const finite = z.number().finite()
const positive = finite.positive()
const vec3 = z.tuple([finite, finite, finite]).readonly()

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
  color: z.string().regex(/^#[0-9a-f]{6}$/i)
})

export type SceneObject = z.infer<typeof sceneObjectSchema>

export const sceneDocumentSchema = z.strictObject({
  /** Objects in the order they were added. */
  objects: z.array(sceneObjectSchema).readonly()
})

export type SceneDocument = z.infer<typeof sceneDocumentSchema>

export type SceneAction =
  | { readonly type: 'add'; readonly object: SceneObject }
  | { readonly type: 'remove'; readonly id: string }

export const emptyScene: SceneDocument = { objects: [] }

/** A scene action that cannot be applied; the message is meant for the agent. */
export class SceneActionError extends Error {
  override name = 'SceneActionError'
}

/** Returns the next document; never mutates `doc`. Throws SceneActionError on an invalid action. */
export function applySceneAction(doc: SceneDocument, action: SceneAction): SceneDocument {
  switch (action.type) {
    case 'add': {
      const parsed = sceneObjectSchema.safeParse(action.object)
      if (!parsed.success) {
        throw new SceneActionError(`Invalid object: ${z.prettifyError(parsed.error)}`)
      }
      if (doc.objects.some((o) => o.id === parsed.data.id)) {
        throw new SceneActionError(`An object with id "${parsed.data.id}" already exists.`)
      }
      return { ...doc, objects: [...doc.objects, parsed.data] }
    }
    case 'remove': {
      if (!doc.objects.some((o) => o.id === action.id)) {
        throw new SceneActionError(`No object with id "${action.id}".`)
      }
      return { ...doc, objects: doc.objects.filter((o) => o.id !== action.id) }
    }
  }
}
