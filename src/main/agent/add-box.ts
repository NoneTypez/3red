// The agent's scene tools (task 1.6), served in-process through the Agent SDK's MCP transport.
// A tool call turns into a SceneAction, goes through the reducer and is announced as a scene event.

import { randomUUID } from 'node:crypto'
import { createSdkMcpServer, tool } from '@anthropic-ai/claude-agent-sdk'
import type { AgentEvent } from '../../shared/ipc'
import {
  applySceneAction,
  boxGeometrySchema,
  emptyScene,
  SceneActionError,
  type SceneDocument,
  type SceneObject,
  sceneObjectSchema
} from '../../shared/scene'
import { SCENE_SERVER } from './permissions'

export interface SceneToolsDeps {
  emit(event: AgentEvent): void
  newId?: () => string
  initial?: SceneDocument
}

const object = sceneObjectSchema.shape
const box = boxGeometrySchema.shape

const addBoxShape = {
  name: object.name.describe('Short human-readable name, e.g. "Crate"'),
  width: box.width.describe('Size along X, world units'),
  height: box.height.describe('Size along Y, world units'),
  depth: box.depth.describe('Size along Z, world units'),
  // unwrap(): the scene's readonly tuples become `readOnly: true` in JSON Schema, which the model
  // reads as "do not set".
  position: object.position
    .unwrap()
    .optional()
    .describe('Centre [x, y, z]; default: centred on the origin, resting on the grid'),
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

  const addBox = tool(
    'add_box',
    'Add a box to the 3D scene. Returns the id of the new object.',
    addBoxShape,
    async (args) => {
      const added: SceneObject = {
        id: newId(),
        name: args.name,
        geometry: { kind: 'box', width: args.width, height: args.height, depth: args.depth },
        // Assumption: without a position the box stands on the grid at the origin.
        position: args.position ?? [0, args.height / 2, 0],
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
      return text(`Added box "${added.name}" with id "${added.id}".`)
    }
  )

  return {
    addBox,
    server: createSdkMcpServer({ name: SCENE_SERVER, version: '0.1.0', tools: [addBox] }),
    scene: (): SceneDocument => doc
  }
}
