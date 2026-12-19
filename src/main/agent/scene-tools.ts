// The agent's scene tools (task 1.6; add_primitive since 4.1), served in-process through the Agent SDK's MCP transport.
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
  DEFAULT_SEGMENTS,
  emptyScene,
  type Geometry,
  planeGeometrySchema,
  primitiveKinds,
  restingHeight,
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

const addPrimitiveShape = {
  name: object.name.describe('Short human-readable name, e.g. "Crate"'),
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
  color: object.color.describe('sRGB hex colour, e.g. #8a9a5b')
}

function text(message: string) {
  return { content: [{ type: 'text' as const, text: message }] }
}

export function createSceneTools({
  emit,
  newId = randomUUID,
  initial = emptyScene
}: SceneToolsDeps) {
  let doc = initial

  const addPrimitive = tool(
    'add_primitive',
    `Add a primitive shape (${primitiveKinds.join(', ')}) to the 3D scene. Returns the id of the new object.`,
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
        color: args.color
      }
      try {
        doc = applySceneAction(doc, { type: 'add', object: added })
      } catch (error) {
        if (error instanceof SceneActionError) return { ...text(error.message), isError: true }
        throw error
      }
      try {
        emit({ type: 'scene', scene: doc })
      } catch (error) {
        // The scene did change; a closed window must not make the agent retry and add a duplicate.
        console.error('3red: could not emit the scene event', error)
      }
      return text(`Added ${geometry.kind} "${added.name}" with id "${added.id}".`)
    }
  )

  return {
    addPrimitive,
    server: createSdkMcpServer({ name: SCENE_SERVER, version: '0.1.0', tools: [addPrimitive] }),
    scene: (): SceneDocument => doc
  }
}
