// The agent's scene tools (task 1.6; add_primitive since 4.1; transform, remove and list since 4.2; set_material since 4.3; group, ungroup and set_parent since 4.4; boolean since 4.5), served in-process through the Agent SDK's MCP transport.
// A tool call turns into a SceneAction, goes through the reducer and is announced as a scene event.

import { randomUUID } from 'node:crypto'
import { createSdkMcpServer, tool } from '@anthropic-ai/claude-agent-sdk'
import { z } from 'zod'
import { DUPLICATE_MAX, duplicateObjects } from '../../shared/duplicate'
import { booleanParts } from '../../shared/geometry'
import type { AgentEvent } from '../../shared/ipc'
import { extrudeProblem, latheProblem } from '../../shared/profile'
import {
  applySceneAction,
  type BooleanOperation,
  booleanOperations,
  boxGeometrySchema,
  coneGeometrySchema,
  cylinderGeometrySchema,
  DEFAULT_FLAT_SHADING,
  DEFAULT_METALNESS,
  DEFAULT_ROUGHNESS,
  DEFAULT_SEGMENTS,
  emptyScene,
  extrudeGeometrySchema,
  findObjectByName,
  type GroupObject,
  isGroup,
  latheGeometrySchema,
  type MeshObject,
  materialOf,
  meshObjectSchema,
  objectsNamed,
  PROFILE_POINTS_MAX,
  type PrimitiveGeometry,
  planeGeometrySchema,
  primitiveKinds,
  restingHeight,
  type SceneAction,
  SceneActionError,
  type SceneDocument,
  type SceneObject,
  SEGMENTS_MAX,
  SEGMENTS_MIN,
  sphereGeometrySchema,
  subtreeIds,
  texturePatterns,
  textureSchema,
  torusGeometrySchema
} from '../../shared/scene'
import { vec, worldPosition } from '../../shared/transform'
import { compareVerdicts, NOTES_LENGTH, type ViewAngle, viewAngles } from '../../shared/view'
import { SCENE_SERVER } from './permissions'

export interface SceneToolsDeps {
  emit(event: AgentEvent): void
  /** A base64 PNG of `document` from `angle`, made by the window (render_view, 4.6). */
  snapshot?: (angle: ViewAngle, document: SceneDocument) => Promise<string>
  newId?: () => string
  initial?: SceneDocument
  /**
   * The run's request came with a reference picture (8.1). Without one the server has no
   * compare_reference: a refused call would still show its verdict in the feed (review, 8.2).
   */
  reference?: boolean
}

const object = meshObjectSchema.shape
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
  }),
  // Without the profile check: add_primitive runs it and tells the agent what is wrong.
  z.strictObject({
    kind: extrudeGeometrySchema.shape.kind,
    // Without readonly: it becomes `readOnly: true` in JSON Schema (see position below).
    points: z
      .array(z.tuple([z.number().finite(), z.number().finite()]))
      .min(3)
      .max(PROFILE_POINTS_MAX)
      .describe(
        `Outline [x, y] in world units, 3-${PROFILE_POINTS_MAX} points of a simple polygon (the last joins the first); it must not cross itself, repeat a neighbouring point or have three neighbouring points on one line`
      ),
    depth: extrudeGeometrySchema.shape.depth.describe(
      'Thickness along Z, world units; the shape is centred on its bounds'
    )
  }),
  z.strictObject({
    kind: latheGeometrySchema.shape.kind,
    points: z
      .array(z.tuple([z.number().finite().min(0), z.number().finite()]))
      .min(2)
      .max(PROFILE_POINTS_MAX)
      .describe(
        `Profile [r, y] in world units, 2-${PROFILE_POINTS_MAX} points, turned about the Y axis (r = distance from the axis, >= 0). ` +
          'Start and end on the axis (r = 0), or repeat the first point at the end for a ring, to get a closed solid that boolean can cut; ' +
          'other ends stay open, a thin shell like a lampshade. It must not cross itself or repeat a neighbouring point'
      ),
    segments: segmentsField
  })
])

type ToolGeometry = z.infer<typeof toolGeometrySchema>

/** The stored geometry: round shapes get the default segments when the agent gave none. */
export function resolveGeometry(geometry: ToolGeometry): PrimitiveGeometry {
  if (geometry.kind === 'box' || geometry.kind === 'plane' || geometry.kind === 'extrude')
    return geometry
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
  position: object.position
    .unwrap()
    .optional()
    .describe("New centre [x, y, z], world units, relative to the object's parent"),
  rotation: object.rotation
    .unwrap()
    .optional()
    .describe("New Euler XYZ in radians, relative to the object's parent"),
  scale: object.scale
    .unwrap()
    .optional()
    .describe('New scale [x, y, z], each above 0; 1 is the built size')
}

/** The SDK's tool_use id in a tool call's `extra._meta` (render_view, 4.6), if it is there. */
function toolUseIdOf(extra: unknown): string | undefined {
  if (typeof extra !== 'object' || extra === null || !('_meta' in extra)) return undefined
  const meta = extra._meta
  if (typeof meta !== 'object' || meta === null || !('claudecode/toolUseId' in meta))
    return undefined
  const id = meta['claudecode/toolUseId']
  return typeof id === 'string' && id ? id : undefined
}

function text(message: string) {
  return { content: [{ type: 'text' as const, text: message }] }
}

function failure(message: string) {
  return { ...text(message), isError: true }
}

/**
 * Why a boolean step is refused, if it is: nothing left, or nothing changed because the shapes are
 * apart, only touch, or one holds the other (review, 4.5). The message tells the agent what to move.
 */
function booleanRefusal(
  target: MeshObject,
  next: MeshObject,
  tool: string,
  operation: BooleanOperation
): string | undefined {
  const step = next.geometry.kind === 'boolean' ? next.geometry.steps.at(-1) : undefined
  if (!step) return undefined
  const parts = booleanParts(target.geometry, step)
  const name = `"${target.name}"`
  const by = `"${tool}"`
  const unchanged = (why: string) =>
    `${why}, so this would change nothing. Move ${by} first. Nothing changed.`
  switch (operation) {
    case 'union':
      return !parts.toolOutside ? unchanged(`${by} is entirely inside ${name}`) : undefined
    case 'subtract':
      if (!parts.overlap) return unchanged(`${by} does not reach into ${name}`)
      return !parts.targetOutside
        ? `${by} covers all of ${name}: cutting it out would leave nothing. Nothing changed.`
        : undefined
    case 'intersect':
      if (!parts.overlap) {
        return `${name} and ${by} do not overlap, so their intersection is empty. Nothing changed.`
      }
      return !parts.targetOutside ? unchanged(`${name} is entirely inside ${by}`) : undefined
  }
}

export function createSceneTools({
  emit,
  newId = randomUUID,
  initial = emptyScene,
  reference = false,
  snapshot = async () => {
    throw new Error('No window to take a snapshot')
  }
}: SceneToolsDeps) {
  let doc = initial

  /** Applies the action and announces the new scene; a SceneActionError message is returned. */
  function commit(action: SceneAction, extra: unknown): string | null {
    try {
      doc = applySceneAction(doc, action)
    } catch (error) {
      if (error instanceof SceneActionError) return error.message
      throw error
    }
    try {
      // The call's id ties the new scene to its step in the action log (10.1).
      const toolUseId = toolUseIdOf(extra)
      emit({ type: 'scene', scene: doc, ...(toolUseId ? { toolUseId } : {}) })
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
    async (args, extra) => {
      const geometry = resolveGeometry(args.geometry)
      const problem =
        geometry.kind === 'extrude'
          ? extrudeProblem(geometry.points)
          : geometry.kind === 'lathe'
            ? latheProblem(geometry.points)
            : null
      if (problem) return failure(`${problem} Nothing added.`)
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
      const error = commit({ type: 'add', object: added }, extra)
      if (error) return failure(error)
      return text(`Added ${geometry.kind} "${added.name}".`)
    }
  )

  const transformObject = tool(
    'transform_object',
    'Move, rotate or scale an object or a group in the 3D scene. Values are absolute and relative to its parent (list_objects shows it); a field left out keeps its value. ' +
      "Rotation and scale are about the object's centre: an object resting on the grid sinks into it or lifts off unless you also set position. " +
      'A group carries the objects inside it along.',
    transformObjectShape,
    async (args, extra) => {
      if (!args.position && !args.rotation && !args.scale) {
        return failure('Give at least one of position, rotation or scale.')
      }
      const target = named(args.name)
      if (typeof target === 'string') return failure(target)
      const error = commit(
        {
          type: 'transform',
          id: target.id,
          ...(args.position ? { position: args.position } : {}),
          ...(args.rotation ? { rotation: args.rotation } : {}),
          ...(args.scale ? { scale: args.scale } : {})
        },
        extra
      )
      if (error) return failure(error)
      return text(`Transformed "${target.name}".`)
    }
  )

  const removeObject = tool(
    'remove_object',
    'Remove an object or a group from the 3D scene, with everything inside it. To keep what is inside a group, use ungroup.',
    { name: nameField },
    async (args, extra) => {
      const target = named(args.name)
      if (typeof target === 'string') return failure(target)
      const inside = subtreeIds(doc, target.id).size - 1
      const error = commit({ type: 'remove', id: target.id }, extra)
      if (error) return failure(error)
      if (inside === 0) return text(`Removed "${target.name}".`)
      return text(
        `Removed "${target.name}" and ${inside} ${inside === 1 ? 'object' : 'objects'} inside it.`
      )
    }
  )

  const renameObject = tool(
    'rename_object',
    'Rename an object or a group. The new name must not belong to another object. ' +
      'In an older scene several objects can share a name: then nth picks one of them, counted from 1 in list_objects order.',
    {
      name: nameField,
      newName: object.name.describe('The new name, short, readable and unique in the scene'),
      nth: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe(
          'Only when several objects share the name: which one, from 1, in list_objects order'
        )
    },
    async (args, extra) => {
      const matches = objectsNamed(doc, args.name)
      if (matches.length === 0) {
        return failure(`No object named "${args.name.trim()}". Call list_objects to see the scene.`)
      }
      if (matches.length > 1 && args.nth === undefined) {
        return failure(
          `${matches.length} objects are named "${args.name.trim()}"; give nth (1-${matches.length}, list_objects order).`
        )
      }
      const nth = args.nth ?? 1
      const target = matches[nth - 1]
      if (!target) {
        return failure(
          matches.length === 1
            ? `Only one object is named "${args.name.trim()}"; leave nth out.`
            : `Only ${matches.length} objects are named "${args.name.trim()}"; nth must be 1-${matches.length}.`
        )
      }
      const error = commit({ type: 'rename', id: target.id, name: args.newName }, extra)
      if (error) return failure(error)
      return text(`Renamed "${target.name}" to "${args.newName.trim()}".`)
    }
  )

  const duplicate = tool(
    'duplicate',
    'Copy an object or a group with everything inside it, once or several times, into the same parent. ' +
      'Copy k moves by k x offset and, with angle, also turns by k x angle about the vertical axis through center: a row of fence posts, a ring of chair legs or wheel spokes. ' +
      'Copies get numbered names ("Leg" -> "Leg 2", "Leg 3"); rename them afterwards if needed.',
    {
      name: nameField,
      count: z
        .number()
        .int()
        .min(1)
        .max(DUPLICATE_MAX)
        .optional()
        .describe(`How many copies, 1-${DUPLICATE_MAX}; default 1`),
      offset: object.position
        .unwrap()
        .optional()
        .describe(
          "[x, y, z] each copy moves on from the previous one, relative to the object's parent"
        ),
      angle: z
        .number()
        .finite()
        .optional()
        .describe(
          'Radians each copy turns on from the previous one about the vertical axis; 2*pi / n spreads n items in a full ring'
        ),
      center: z
        .tuple([z.number().finite(), z.number().finite()])
        .optional()
        .describe("[x, z] of that vertical axis, relative to the object's parent; default [0, 0]")
    },
    async (args, extra) => {
      const target = named(args.name)
      if (typeof target === 'string') return failure(target)
      let copies: SceneObject[]
      try {
        copies = duplicateObjects(
          doc,
          target.id,
          {
            count: args.count ?? 1,
            ...(args.offset ? { offset: args.offset } : {}),
            ...(args.angle !== undefined ? { angle: args.angle } : {}),
            ...(args.center ? { center: args.center } : {})
          },
          newId
        )
      } catch (error) {
        if (error instanceof SceneActionError) return failure(error.message)
        throw error
      }
      const error = commit(
        { type: 'batch', actions: copies.map((copy) => ({ type: 'add', object: copy })) },
        extra
      )
      if (error) return failure(error)
      const roots = copies
        .filter((copy) => copy.parent === target.parent)
        .map((copy) => `"${copy.name}"`)
      return text(`Copied "${target.name}" as ${roots.join(', ')}.`)
    }
  )

  const listObjects = tool(
    'list_objects',
    'List the objects and groups in the 3D scene with their shape, size, position, rotation, scale, colour, texture and parent. ' +
      'Position, rotation and scale are relative to the parent; an object without a parent sits in the scene itself.',
    {},
    async () => {
      if (doc.objects.length === 0) return text('The scene is empty.')
      const names = new Map(doc.objects.map((o) => [o.id, o.name]))
      // Ids stay internal: the agent refers to objects, and to parents, by name.
      const objects = doc.objects.map((o) => {
        const { id: _id, parent, ...rest } = o
        return {
          ...rest,
          // Objects saved before 4.3 have no material fields: show the defaults they are drawn with.
          ...(isGroup(o) ? {} : materialOf(o)),
          ...(parent !== undefined ? { parent: names.get(parent) } : {})
        }
      })
      return text(JSON.stringify(objects))
    }
  )

  const setMaterial = tool(
    'set_material',
    'Change the material of an object in the 3D scene: colour, roughness, metalness, flat shading, texture. A field left out keeps its value.',
    {
      name: nameField,
      color: object.color.optional().describe('New sRGB hex colour, e.g. #8a9a5b'),
      ...materialFields('set'),
      texture: textureSchema
        .extend({
          pattern: textureSchema.shape.pattern.describe(
            `Procedural pattern; one of ${texturePatterns.join(', ')}`
          ),
          color2: textureSchema.shape.color2.describe(
            'Second sRGB hex colour of the pattern; the first is the object colour'
          ),
          scale: textureSchema.shape.scale.describe(
            'Size of one pattern tile in world units, e.g. 0.5'
          )
        })
        .nullable()
        .optional()
        .describe('Pixel texture in two colours, the same size on every face; null removes it')
    },
    async (args, extra) => {
      const changes = {
        ...(args.color !== undefined ? { color: args.color } : {}),
        ...(args.roughness !== undefined ? { roughness: args.roughness } : {}),
        ...(args.metalness !== undefined ? { metalness: args.metalness } : {}),
        ...(args.flatShading !== undefined ? { flatShading: args.flatShading } : {}),
        ...(args.texture !== undefined ? { texture: args.texture } : {})
      }
      if (Object.keys(changes).length === 0) {
        return failure('Give at least one of color, roughness, metalness, flatShading or texture.')
      }
      const target = named(args.name)
      if (typeof target === 'string') return failure(target)
      const error = commit({ type: 'material', id: target.id, ...changes }, extra)
      if (error) return failure(error)
      return text(`Set the material of "${target.name}".`)
    }
  )

  const group = tool(
    'group',
    'Put objects into a new group: an empty node with its own name that moves, rotates and scales them together. ' +
      'The objects stay where they are. The group sits at the middle of their centres; it is placed inside their common parent when they share one.',
    {
      name: object.name.describe('Name of the new group, unique in the scene, e.g. "Wheel"'),
      objects: z.array(nameField).min(1).describe('Names of the objects or groups to put into it')
    },
    async (args, extra) => {
      const members: SceneObject[] = []
      for (const memberName of args.objects) {
        const member = named(memberName)
        if (typeof member === 'string') return failure(member)
        if (members.some((m) => m.id === member.id)) {
          return failure(`"${member.name}" is listed twice.`)
        }
        members.push(member)
      }
      for (const member of members) {
        const outer = members.find((m) => m !== member && subtreeIds(doc, m.id).has(member.id))
        if (outer) {
          return failure(`"${member.name}" is inside "${outer.name}"; list only "${outer.name}".`)
        }
      }
      const parents = new Set(members.map((m) => m.parent))
      const shared = parents.size === 1 ? members[0]?.parent : undefined
      // In the common parent the middle of the members' own positions; otherwise in the scene.
      const centres = members.map((m) =>
        parents.size === 1 ? m.position : worldPosition(doc.objects, m.id)
      )
      const sum = (axis: 0 | 1 | 2) =>
        centres.reduce((total, c) => total + c[axis], 0) / centres.length
      // Rounded: a mean of decimals carries float noise such as 0.48750000000000004.
      const middle = vec(sum(0), sum(1), sum(2))
      const created: GroupObject = {
        id: newId(),
        name: args.name,
        kind: 'group',
        position: middle,
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        ...(shared !== undefined ? { parent: shared } : {})
      }
      const error = commit(
        {
          type: 'batch',
          actions: [
            { type: 'add', object: created },
            ...members.map((m) => ({ type: 'parent' as const, id: m.id, parent: created.id }))
          ]
        },
        extra
      )
      if (error) return failure(error)
      return text(`Grouped ${members.length} into "${created.name}".`)
    }
  )

  const ungroup = tool(
    'ungroup',
    "Dissolve a group: the objects inside it move up to the group's parent and stay where they are; the group is removed.",
    { name: nameField.describe('Name of a group in the scene') },
    async (args, extra) => {
      const target = named(args.name)
      if (typeof target === 'string') return failure(target)
      if (!isGroup(target)) return failure(`"${target.name}" is not a group.`)
      const children = doc.objects.filter((o) => o.parent === target.id)
      const error = commit(
        {
          type: 'batch',
          actions: [
            ...children.map((c) => ({
              type: 'parent' as const,
              id: c.id,
              parent: target.parent ?? null
            })),
            { type: 'remove', id: target.id }
          ]
        },
        extra
      )
      if (error) return failure(error)
      return text(`Ungrouped "${target.name}".`)
    }
  )

  const setParent = tool(
    'set_parent',
    'Put an object or a group inside another object or group, or back into the scene itself. ' +
      'It stays where it is; from then on it moves with its parent.',
    {
      name: nameField,
      parent: nameField
        .optional()
        .describe('Name of the new parent; leave out to put the object back into the scene itself')
    },
    async (args, extra) => {
      const target = named(args.name)
      if (typeof target === 'string') return failure(target)
      let parent: SceneObject | null = null
      if (args.parent !== undefined) {
        const found = named(args.parent)
        if (typeof found === 'string') return failure(found)
        parent = found
      }
      const error = commit({ type: 'parent', id: target.id, parent: parent?.id ?? null }, extra)
      if (error) return failure(error)
      return text(
        parent
          ? `Put "${target.name}" into "${parent.name}".`
          : `Put "${target.name}" into the scene itself.`
      )
    }
  )

  const booleanTool = tool(
    'boolean',
    'Cut or join two objects: union adds the tool object to the target, subtract cuts it out of the target, intersect keeps only where they overlap. ' +
      'The target keeps its name, material, place and parent; the tool object is used up and removed. ' +
      'Both must be single objects with volume (not groups or planes) and must overlap where you want the change. ' +
      'The result is kept as a recipe: list_objects shows the base shape and each step.',
    {
      name: nameField.describe('Name of the target object, which keeps the result'),
      tool: nameField.describe('Name of the tool object, removed afterwards'),
      operation: z
        .enum(booleanOperations)
        .describe('union = add the tool, subtract = cut the tool out, intersect = keep the overlap')
    },
    async (args, extra) => {
      const target = named(args.name)
      if (typeof target === 'string') return failure(target)
      const used = named(args.tool)
      if (typeof used === 'string') return failure(used)
      const action: SceneAction = {
        type: 'boolean',
        id: target.id,
        tool: used.id,
        operation: args.operation
      }
      // Check the step before committing: main builds only the three CSG parts of target and tool,
      // because three-bvh-csg can return nothing, change nothing or fail (risk, 4.5).
      try {
        const next = applySceneAction(doc, action).objects.find((o) => o.id === target.id)
        if (next && !isGroup(next) && !isGroup(target)) {
          const refused = booleanRefusal(target, next, used.name, args.operation)
          if (refused) return failure(refused)
        }
      } catch (error) {
        if (error instanceof SceneActionError) return failure(error.message)
        console.error('3red: boolean failed', error)
        return failure('The boolean operation failed on these shapes. Nothing changed.')
      }
      const error = commit(action, extra)
      if (error) return failure(error)
      const verb = { union: 'Joined', subtract: 'Cut', intersect: 'Intersected' }[args.operation]
      const preposition = { union: 'into', subtract: 'out of', intersect: 'with' }[args.operation]
      return text(`${verb} "${used.name}" ${preposition} "${target.name}".`)
    }
  )

  const renderView = tool(
    'render_view',
    'Look at the model: returns a picture of all shapes from one angle, framed to fit, so you can check your work. ' +
      'The scene is Y up; front looks at the +Z side, back at -Z, right at +X, left at -X; ' +
      'top looks down with -Z at the top of the picture, bottom looks up with +Z at the top; ' +
      'three-quarter (the default) looks from the front right, above. It changes nothing.',
    {
      angle: z.enum(viewAngles).optional().describe('Where to look from; default three-quarter')
    },
    async (args, extra) => {
      const angle = args.angle ?? 'three-quarter'
      const shapes = doc.objects.filter((o) => !isGroup(o)).length
      if (shapes === 0) return failure('The scene is empty, so there is nothing to show.')
      let png: string
      try {
        png = await snapshot(angle, doc)
      } catch (error) {
        console.error('3red: render_view could not take a snapshot', error)
        return failure('The 3D view could not take a snapshot. Nothing changed.')
      }
      // The SDK names the tool call in _meta (seen live, 2026-12-20); the feed matches the snapshot
      // to its line by it. Without it the agent still gets the picture.
      const toolUseId = toolUseIdOf(extra)
      if (toolUseId) {
        try {
          emit({ type: 'snapshot', toolUseId, png })
        } catch (error) {
          console.error('3red: could not emit the snapshot event', error)
        }
      } else {
        console.error('3red: render_view got no tool_use id; the feed shows no snapshot')
      }
      return {
        content: [
          { type: 'image' as const, data: png, mimeType: 'image/png' },
          { type: 'text' as const, text: `View from ${angle}: ${shapes} shapes.` }
        ]
      }
    }
  )

  // The tool only reports: the comparison is the model's own look at both pictures (8.2). The feed
  // shows the verdict and notes from the call's input.
  const compareReference = tool(
    'compare_reference',
    "Report how your last render_view compares with the request's reference picture: shape, " +
      'proportions and colours. Call it after render_view, only when the request has a reference ' +
      'picture. The owner sees your verdict and notes in the feed. It changes nothing.',
    {
      verdict: z
        .enum(compareVerdicts)
        .describe('matches: the model looks like the reference; differs: something is off'),
      notes: z
        .string()
        .min(1)
        .max(NOTES_LENGTH)
        .describe(
          'What matches and what differs, in one or two short sentences, in the language of the request'
        )
    },
    async (args) => text(`Noted: ${args.verdict}.`)
  )

  const tools = [
    addPrimitive,
    transformObject,
    removeObject,
    renameObject,
    duplicate,
    listObjects,
    setMaterial,
    group,
    ungroup,
    setParent,
    booleanTool,
    renderView,
    ...(reference ? [compareReference] : [])
  ]
  return {
    addPrimitive,
    transformObject,
    removeObject,
    renameObject,
    duplicate,
    listObjects,
    setMaterial,
    group,
    ungroup,
    setParent,
    boolean: booleanTool,
    renderView,
    compareReference,
    /** The names of the tools the server offers (8.2: compare_reference only with a reference). */
    served: tools.map((t) => t.name),
    server: createSdkMcpServer({ name: SCENE_SERVER, version: '0.1.0', tools }),
    scene: (): SceneDocument => doc
  }
}
