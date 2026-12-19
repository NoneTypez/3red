import type { FeedLine } from '../agent/store'

/**
 * Scene tools with a dictionary action (`feed.tools.*`) and a mockup B icon. add_primitive names
 * its shape: `feed.tools.add.<shape>`.
 */
export const sceneTools = {
  mcp__scene__add_primitive: { key: 'add', icon: 'box' },
  mcp__scene__set_material: { key: 'setMaterial', icon: 'paint' },
  mcp__scene__transform: { key: 'transform', icon: 'move' }
} as const

export type ToolIconName = (typeof sceneTools)[keyof typeof sceneTools]['icon']

/** The dictionary key under `feed.tools` for a tool line, or null when it has none. */
function actionKey(line: FeedLine): string | null {
  if (!Object.hasOwn(sceneTools, line.text)) return null
  const { key } = sceneTools[line.text as keyof typeof sceneTools]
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
      /** The step the running agent is on: the last row, when it is a tool of the running run. */
      current: boolean
      /** The last step of a run that is done: the last row, when it is a tool of that run. */
      last: boolean
    }
  | { id: number; kind: 'stopped'; runMs?: number }
  | { id: number; kind: 'failed'; runMs?: number }

/**
 * The feed rows for the store lines: tool calls and the stopped / failed end of a run.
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
        icon: action === null ? undefined : sceneTools[line.text as keyof typeof sceneTools].icon,
        name: line.text,
        target: line.target,
        current: false,
        last: false
      })
    } else if (line.kind === 'stopped' || line.kind === 'failed') {
      rows.push(
        line.kind === 'stopped'
          ? { id: line.id, kind: 'stopped', runMs: line.runMs }
          : { id: line.id, kind: 'failed', runMs: line.runMs }
      )
    }
  }
  const last = rows.at(-1)
  if (runFirstLineId !== null && last?.kind === 'tool' && last.id >= runFirstLineId)
    last.current = true
  if (doneFirstLineId !== null && last?.kind === 'tool' && last.id >= doneFirstLineId)
    last.last = true
  return rows
}
