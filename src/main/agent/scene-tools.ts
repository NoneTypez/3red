// The agent's scene tools (task 1.6; add_primitive since 4.1; transform, remove and list since 4.2; set_material since 4.3), served in-process through the Agent SDK's MCP transport.
// A tool call turns into a SceneAction, goes through the reducer and is announced as a scene event.

import { randomUUID } from 'node:crypto'
import { createSdkMcpServer, tool } from '@anthropic-ai/claude-agent-sdk'
import { z } from 'zod'
import type { AgentEvent } from '../../shared/ipc'
import {
  applySceneAction,
  boxGeometrySchema,
  coneGeometrySchema,
  cylinderGeometrySchema,
  DEFAULT_FLAT_SHADING,
  DEFAULT_METALNESS,
  DEFAULT_ROUGHNESS,
  DEFAULT_SEGMENTS,
  emptyScene,
  findObjectByName,
  type Geometry,
  materialOf,
  planeGeometrySchema,
  primitiveKinds,
  restingHeight,
  type SceneAction,
  SceneActionError,
  type SceneDocument,
  type SceneObject,
  SEGMENTS_MAX,
  SEGMENTS_MIN,
  sceneObjectSchema,
  sphereGeometrySchema,
  torusGeometrySchema
} from '../../shared/scene'
import { SCENE_SERVER } from './permissions'

export interface SceneToolsDeps {
  emit(event: AgentEvent): void
  newId?: () => string
  initial?: SceneDocument
}

const object = sceneObjectSchema.shape
const segmentsField = sphereGeometrySchema.shape.segments
  .optional()
  .describe(
    `Segments around the shape, ${SEGMENTS_MIN}-${SEGMENTS_MAX}; default ${DEFAULT_SEGMENTS} (low-poly)`
  )

/** The geometry the agent passes: as stored, with `segments` optional and every field described. */
const toolGeometrySchema = z.discriminatedUnion('kind', [
  boxGeometrySchema.extend({
    width: boxGeometrySchema.shape.width.describe('Size along X, world units'),
    height: boxGeometrySchema.shape.height.describe('Size along Y, world units'),
    depth: boxGeometrySchema.shape.depth.describe('Size along Z, world units')
  }),
  sphereGeometrySchema.extend({
    radius: sphereGeometrySchema.shape.radius.describe('World units'),
    segments: segmentsField
  }),
  cylinderGeometrySchema.extend({
    radius: cylinderGeometrySchema.shape.radius.describe('World units'),
    height: cylinderGeometrySchema.shape.height.describe('Along Y, world units'),
    segments: segmentsField
  }),
  coneGeometrySchema.extend({
    radius: coneGeometrySchema.shape.radius.describe('Radius of the base, world units'),
    height: coneGeometrySchema.shape.height.describe('Along Y, tip up, world units'),
    segments: segmentsField
  }),
  torusGeometrySchema.extend({
    radius: torusGeometrySchema.shape.radius.describe(
      'From the centre to the middle of the tube, world units; the ring stands upright in XY'
    ),
    tube: torusGeometrySchema.shape.tube.describe('Radius of the tube, world units'),
    segments: segmentsField
  }),
  planeGeometrySchema.extend({
    width: planeGeometrySchema.shape.width.describe('Size along X, world units; lies flat'),
    depth: planeGeometrySchema.shape.depth.describe('Size along Z, world units')
  })
])

type ToolGeometry = z.infer<typeof toolGeometrySchema>

/** The stored geometry: round shapes get the default segments when the agent gave none. */
export function resolveGeometry(geometry: ToolGeometry): Geometry {
  if (geometry.kind === 'box' || geometry.kind === 'plane') return geometry
  return { ...geometry, segments: geometry.segments ?? DEFAULT_SEGMENTS }
}

/**
 * Material fields beyond colour (task 4.3), all optional. On a new object a field left out takes
 * its default; on set_material it keeps the object's current value.
 */
function materialFields(use: 'add' | 'set') {
  const left = (value: number | boolean) =>
    use === 'add' ? `default ${value}` : 'left out keeps the current value'
  return {
    roughness: object.roughness.describe(
      `0 = mirror-smooth, 1 = fully rough; ${left(DEFAULT_ROUGHNESS)}`
    ),
    metalness: object.metalness.describe(`0 = not metal, 1 = metal; ${left(DEFAULT_METALNESS)}`),
    flatShading: object.flatShading.describe(
      `Faceted low-poly look; ${left(DEFAULT_FLAT_SHADING)}. false shades round shapes smoothly`
    )
  }
}

const addPrimitiveShape = {
  name: object.name.describe('Short human-readable name, unique in the scene, e.g. "Crate"'),
  geometry: toolGeometrySchema.describe(
    `Shape and size; kind is one of ${primitiveKinds.join(', ')}`
  ),
  // unwrap(): the scene's readonly tuples become `readOnly: true` in JSON Schema, which the model
  // reads as "do not set".
  position: object.position
    .unwrap()
    .optional()
    .describe(
      'Centre [x, y, z]; default: centred on the origin, resting on the grid when unrotated. ' +
        'Give a position when you rotate the shape'
    ),
  rotation: object.rotation.unwrap().optional().describe('Euler XYZ in radians; default [0, 0, 0]'),
  color: object.color.describe('sRGB hex colour, e.g. #8a9a5b'),
  ...materialFields('add')
}

/** The object a tool edits: an existing scene object's name (task 4.2). */
const nameField = object.name.describe(
  'Name of an object in the scene, as given to add_primitive or shown by list_objects'
)

const transformObjectShape = {
  name: nameField,
  position: object.position.unwrap().optional().describe('New centre [x, y, z], world units'),
  rotation: object.rotation.unwrap().optional().describe('New Euler XYZ in radians'),
  scale: object.scale
    .unwrap()
    .optional()
    .describe('New scale [x, y, z], each above 0; 1 is the built size')
}

function text(message: string) {
  return { content: [{ type: 'text' as const, text: message }] }
}

function failure(message: string) {
  return { ...text(message), isError: true }
}

export function createSceneTools({
  emit,
  newId = randomUUID,
  initial = emptyScene
}: SceneToolsDeps) {
  let doc = initial

  /** Applies the action and announces the new scene; a SceneActionError message is returned. */
  function commit(action: SceneAction): string | null {
    try {
      doc = applySceneAction(doc, action)
    } catch (error) {
      if (error instanceof SceneActionError) return error.message
      throw error
    }
    try {
      emit({ type: 'scene', scene: doc })
    } catch (error) {
      // The scene did change; a closed window must not make the agent retry the action.
      console.error('3red: could not emit the scene event', error)
    }
    return null
  }

  /** The named object, or the message for the agent when there is none or several. */
  function named(name: string): SceneObject | string {
    try {
      return (
        findObjectByName(doc, name) ??
        `No object named "${name.trim()}". Call list_objects to see the scene.`
      )
    } catch (error) {
      if (error instanceof SceneActionError) return error.message
      throw error
    }
  }

  const addPrimitive = tool(
    'add_primitive',
    `Add a primitive shape (${primitiveKinds.join(', ')}) to the 3D scene. Names are unique in the scene; other tools refer to the object by its name.`,
    addPrimitiveShape,
    async (args) => {
      const geometry = resolveGeometry(args.geometry)
      const added: SceneObject = {
        id: newId(),
        name: args.name,
        geometry,
        // Assumption: without a position the unrotated shape rests on the grid at the origin; the
        // resting height ignores rotation, so the position description asks for one then.
        position: args.position ?? [0, restingHeight(geometry), 0],
        rotation: args.rotation ?? [0, 0, 0],
        scale: [1, 1, 1],
        color: args.color,
        roughness: args.roughness ?? DEFAULT_ROUGHNESS,
        metalness: args.metalness ?? DEFAULT_METALNESS,
        flatShading: args.flatShading ?? DEFAULT_FLAT_SHADING
      }
      const error = commit({ type: 'add', object: added })
      if (error) return failure(error)
      return text(`Added ${geometry.kind} "${added.name}".`)
    }
  )

  const transformObject = tool(
    'transform_object',
    'Move, rotate or scale an object in the 3D scene. Values are absolute; a field left out keeps its value. ' +
      "Rotation and scale are about the object's centre: an object resting on the grid sinks into it or lifts off unless you also set position.",
    transformObjectShape,
    async (args) => {
      if (!args.position && !args.rotation && !args.scale) {
        return failure('Give at least one of position, rotation or scale.')
      }
      const target = named(args.name)
      if (typeof target === 'string') return failure(target)
      const error = commit({
        type: 'transform',
        id: target.id,
        ...(args.position ? { position: args.position } : {}),
        ...(args.rotation ? { rotation: args.rotation } : {}),
        ...(args.scale ? { scale: args.scale } : {})
      })
      if (error) return failure(error)
      return text(`Transformed "${target.name}".`)
    }
  )

  const removeObject = tool(
    'remove_object',
    'Remove an object from the 3D scene.',
    { name: nameField },
    async (args) => {
      const target = named(args.name)
      if (typeof target === 'string') return failure(target)
      const error = commit({ type: 'remove', id: target.id })
      if (error) return failure(error)
      return text(`Removed "${target.name}".`)
    }
  )

  const listObjects = tool(
    'list_objects',
    'List the objects in the 3D scene with their shape, size, position, rotation, scale and colour.',
    {},
    async () => {
      if (doc.objects.length === 0) return text('The scene is empty.')
      // Ids stay internal: the agent refers to objects by name.
      // Objects saved before 4.3 have no material fields: show the defaults they are drawn with.
      const objects = doc.objects.map(({ id: _id, ...rest }) => ({
        ...rest,
        ...materialOf({ id: _id, ...rest })
      }))
      return text(JSON.stringify(objects))
    }
  )

  const setMaterial = tool(
    'set_material',
    'Change the material of an object in the 3D scene: colour, roughness, metalness, flat shading. A field left out keeps its value.',
    {
      name: nameField,
      color: object.color.optional().describe('New sRGB hex colour, e.g. #8a9a5b'),
      ...materialFields('set')
    },
    async (args) => {
      const changes = {
        ...(args.color !== undefined ? { color: args.color } : {}),
        ...(args.roughness !== undefined ? { roughness: args.roughness } : {}),
        ...(args.metalness !== undefined ? { metalness: args.metalness } : {}),
        ...(args.flatShading !== undefined ? { flatShading: args.flatShading } : {})
      }
      if (Object.keys(changes).length === 0) {
        return failure('Give at least one of color, roughness, metalness or flatShading.')
      }
      const target = named(args.name)
      if (typeof target === 'string') return failure(target)
      const error = commit({ type: 'material', id: target.id, ...changes })
      if (error) return failure(error)
      return text(`Set the material of "${target.name}".`)
    }
  )

  const tools = [addPrimitive, transformObject, removeObject, listObjects, setMaterial]
  return {
    addPrimitive,
    transformObject,
    removeObject,
    listObjects,
    setMaterial,
    server: createSdkMcpServer({ name: SCENE_SERVER, version: '0.1.0', tools }),
    scene: (): SceneDocument => doc
  }
}
