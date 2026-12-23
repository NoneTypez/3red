import { findObjectByName, SceneActionError, type SceneDocument } from '../../../shared/scene'
import type { CompareVerdict, ViewAngle } from '../../../shared/view'
import type { FeedLine } from '../agent/store'

/** The mockup B icons of the scene tools. */
export type ToolIconName = 'box' | 'paint' | 'move' | 'ask'

/**
 * Scene tools with a dictionary action (`feed.tools.*`) and, when mockup B draws one, an icon.
 * add_primitive names its shape: `feed.tools.add.<shape>`. remove_object, list_objects (4.2) and the
 * hierarchy tools (4.4) have no mockup icon: their rows keep an empty icon column. boolean (4.5) names
 * its operation, `feed.tools.boolean.<operation>`, and has no icon either. render_view (4.6) shows its
 * angle, `feed.angles.<angle>`, as the target, and its snapshot once it came. compare_reference (8.2)
 * shows its verdict, `feed.verdicts.<verdict>`, as the target and its notes under the row.
 */
export const sceneTools: Readonly<Record<string, { key: string; icon?: ToolIconName }>> = {
  mcp__scene__add_primitive: { key: 'add', icon: 'box' },
  mcp__scene__set_material: { key: 'setMaterial', icon: 'paint' },
  mcp__scene__transform_object: { key: 'transform', icon: 'move' },
  mcp__scene__remove_object: { key: 'remove' },
  mcp__scene__list_objects: { key: 'list' },
  mcp__scene__group: { key: 'group' },
  mcp__scene__ungroup: { key: 'ungroup' },
  mcp__scene__set_parent: { key: 'setParent' },
  mcp__scene__boolean: { key: 'boolean' },
  mcp__scene__render_view: { key: 'view' },
  mcp__scene__compare_reference: { key: 'compare' },
  // The agent hands a part to the builder subagent (5.3); the target is its task.
  Agent: { key: 'agent' },
  // The agent asks the owner in the chat (5.4).
  AskUserQuestion: { key: 'ask', icon: 'ask' }
}

/** The dictionary key under `feed.tools` for a tool line, or null when it has none. */
function actionKey(line: FeedLine): string | null {
  const tool = Object.hasOwn(sceneTools, line.text) ? sceneTools[line.text] : undefined
  if (!tool) return null
  const { key } = tool
  if (key === 'boolean') {
    return line.operation === undefined ? null : `boolean.${line.operation}`
  }
  if (key !== 'add') return key
  return line.shape === undefined ? null : `add.${line.shape}`
}

/** One row of the action feed. */
export type FeedRow =
  | {
      id: number
      kind: 'tool'
      /** Milliseconds since its run started; undefined when it is unknown. */
      runMs?: number
      /** The dictionary key under `feed.tools`, or null: then `name` is shown as it is. */
      action: string | null
      /** The mockup B icon of a known scene tool, else undefined (a generic icon). */
      icon?: ToolIconName
      name: string
      target?: string
      /** render_view: the angle, shown as the target in the dictionary's words (4.6). */
      angle?: ViewAngle
      /** render_view: the snapshot as a data URL, once it came (4.6). */
      snapshot?: string
      /** compare_reference: the agent's verdict, shown as the target, and its notes (8.2). */
      verdict?: CompareVerdict
      notes?: string
      /** The step the running agent is on: the last row, when it is a tool of the running run. */
      current: boolean
      /** The last step of a run that is done: the last row, when it is a tool of that run. */
      last: boolean
    }
  | { id: number; kind: 'stopped'; runMs?: number }
  | { id: number; kind: 'failed'; runMs?: number }
  | { id: number; kind: 'limit'; runMs?: number }
  /** A saved export with gltf-validator's counts, null when it could not run (7.2). */
  | {
      id: number
      kind: 'export'
      runMs?: undefined
      name: string
      errors: number | null
      warnings: number | null
    }

/**
 * The feed rows for the store lines: tool calls, the stopped / failed / limit end of a run and
 * saved exports (7.2).
 * `runFirstLineId` is the first line id of the running run, null when no run goes on;
 * `doneFirstLineId` the first line id of the run that just ended done, null otherwise.
 */
export function feedRows(
  lines: readonly FeedLine[],
  runFirstLineId: number | null,
  doneFirstLineId: number | null = null
): FeedRow[] {
  const rows: FeedRow[] = []
  for (const line of lines) {
    if (line.kind === 'tool') {
      const action = actionKey(line)
      rows.push({
        id: line.id,
        kind: 'tool',
        runMs: line.runMs,
        action,
        icon: action === null ? undefined : sceneTools[line.text]?.icon,
        name: line.text,
        target: line.target,
        ...(line.angle === undefined ? {} : { angle: line.angle }),
        ...(line.snapshot === undefined ? {} : { snapshot: line.snapshot }),
        ...(line.verdict === undefined ? {} : { verdict: line.verdict }),
        ...(line.notes === undefined ? {} : { notes: line.notes }),
        current: false,
        last: false
      })
    } else if (line.kind === 'stopped' || line.kind === 'failed' || line.kind === 'limit') {
      rows.push({ id: line.id, kind: line.kind, runMs: line.runMs })
    } else if (line.kind === 'export') {
      rows.push({
        id: line.id,
        kind: 'export',
        name: line.text,
        errors: line.errors ?? null,
        warnings: line.warnings ?? null
      })
    }
  }
  // An export saved during a run is no step of it: the current / last step is the last other row.
  const last = rows.findLast((row) => row.kind !== 'export')
  if (runFirstLineId !== null && last?.kind === 'tool' && last.id >= runFirstLineId)
    last.current = true
  if (doneFirstLineId !== null && last?.kind === 'tool' && last.id >= doneFirstLineId)
    last.last = true
  return rows
}

/** The id of the object a tool row names, or null (none named, gone, render_view, or a duplicate name). */
export function objectOfRow(doc: SceneDocument, row: FeedRow): string | null {
  if (row.kind !== 'tool' || row.target === undefined || row.angle !== undefined) return null
  try {
    return findObjectByName(doc, row.target)?.id ?? null
  } catch (error) {
    if (!(error instanceof SceneActionError)) throw error
    // Several objects share the name (scene saved before 4.2): no guessing.
    return null
  }
}
