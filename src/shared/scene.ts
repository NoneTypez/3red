// Scene core (task 1.4): the scene as plain data and a pure reducer over scene actions.
// No three.js here; the 3D view renders a SceneDocument, and agent tools produce SceneActions.

import { z } from 'zod'

const finite = z.number().finite()
const positive = finite.positive()
const vec3 = z.tuple([finite, finite, finite]).readonly()

export const boxGeometrySchema = z.strictObject({
  kind: z.literal('box'),
  width: positive,
  height: positive,
  depth: positive
})

export const sceneObjectSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().trim().min(1),
  geometry: boxGeometrySchema,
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
