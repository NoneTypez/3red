import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { emptyScene, type SceneDocument } from '../../../shared/scene'
import { createI18n } from '../i18n'
import en from '../i18n/en.json'
import ruTexts from '../i18n/ru.json'
import { clockOf, weekClockOf } from './limit'
import { PanelView, type PanelViewProps, SnapshotPanel } from './RightPanel'

const t = (await createI18n('en')).t

function panel(props: Partial<PanelViewProps> = {}) {
  return renderToStaticMarkup(
    <PanelView
      t={t}
      status="idle"
      runMs={null}
      scene={emptyScene}
      lines={[]}
      runFirstLineId={null}
      {...props}
    />
  )
}

const card = (html: string, name: string) =>
  html.match(new RegExp(`<div data-card="${name}"[\\s\\S]*?(?=<div data-card=|$)`))?.[0] ?? ''

const box = (id: string) => ({
  id,
  name: id,
  geometry: { kind: 'box' as const, width: 1, height: 1, depth: 1 },
  position: [0, 0, 0] as [number, number, number],
  rotation: [0, 0, 0] as [number, number, number],
  scale: [1, 1, 1] as [number, number, number],
  color: '#8f9299'
})

describe('right panel', () => {
  it('shows the idle state: Ready, no run yet, an empty scene and an empty feed', () => {
    const html = panel()
    expect(card(html, 'status')).toContain(en.status.ready)
    expect(card(html, 'status')).toContain(en.status.noRun)
    expect(card(html, 'scene')).toContain('Scene · 0 objects')
    expect(card(html, 'scene')).toContain(en.scene.empty)
    expect(card(html, 'feed')).toContain(en.feed.empty)
    expect(card(html, 'feed')).not.toMatch(/\d+ steps?/)
  })

  it.each([
    ['running', en.status.running],
    ['done', en.status.done],
    ['stopped', en.status.stopped],
    ['error', en.status.error],
    ['waiting', en.status.waiting],
    ['limit', en.status.limitReached]
  ] as const)('shows the %s pill with the run time', (status, text) => {
    const html = card(panel({ status, runMs: 69_000 }), 'status')
    expect(html).toContain(`data-status="${status}"`)
    expect(html).toContain(text)
    expect(html).toContain(`${en.status.runTime}</span> 1:09`)
    // Mockup B: red card for error and limit, amber card while waiting.
    expect(html.includes('bg-red-card')).toBe(status === 'error' || status === 'limit')
    expect(html.includes('bg-amber-card')).toBe(status === 'waiting')
  })

  it.each([
    ['formatting', en.status.preparing, 'bg-surface'],
    ['confirm', en.status.confirm, 'bg-amber-card']
  ] as const)('shows the %s pill with no run yet, even after a run (6.2)', (status, text, tint) => {
    const html = card(panel({ status, runMs: 69_000, costUsd: 0.12 }), 'status')
    expect(html).toContain(`data-status="${status}"`)
    expect(html).toContain(text)
    expect(html).toContain(tint)
    expect(html).toContain(en.status.noRun)
    expect(html).not.toContain('1:09')
    expect(html).not.toContain('0.12')
  })

  it('draws the Done check at 12 px, as in the mockup', () => {
    const svg =
      card(panel({ status: 'done', runMs: 1_000 }), 'status').match(/<svg[^>]*>/)?.[0] ?? ''
    expect(svg).toContain('size-3')
    expect(svg).not.toContain('size-4')
  })

  it('counts the scene objects and drops the empty text once there are any', () => {
    const one: SceneDocument = { objects: [box('a')] }
    expect(card(panel({ scene: one }), 'scene')).toContain('Scene · 1 object<')
    const two = card(panel({ scene: { objects: [box('a'), box('b')] } }), 'scene')
    expect(two).toContain('Scene · 2 objects')
    expect(two).not.toContain(en.scene.empty)
  })

  it('counts shapes only: a group is an empty node (4.4)', () => {
    const scene: SceneDocument = {
      objects: [
        {
          id: 'g',
          name: 'Chest',
          kind: 'group',
          position: [0, 0, 0],
          rotation: [0, 0, 0],
          scale: [1, 1, 1]
        },
        { ...box('a'), parent: 'g' }
      ]
    }
    expect(card(panel({ scene }), 'scene')).toContain('Scene · 1 object<')
  })

  it('lists the steps with time, action, target and the current mark', () => {
    const html = card(
      panel({
        status: 'running',
        runFirstLineId: 0,
        lines: [
          {
            id: 0,
            kind: 'tool',
            text: 'mcp__scene__add_primitive',
            runMs: 5_000,
            target: 'Chest base',
            shape: 'sphere'
          },
          { id: 1, kind: 'text', text: 'Adding.' },
          { id: 2, kind: 'tool', text: 'Skill', runMs: 41_000 }
        ]
      }),
      'feed'
    )
    expect(html).toContain('2 steps')
    expect(html).toContain('0:05')
    expect(html).toContain(
      `${en.feed.tools.add.sphere} <b class="font-medium text-text">Chest base</b>`
    )
    expect(html).toContain('Skill')
    expect(html).not.toContain('Adding.')
    expect(html.match(/aria-current="step"/g)).toHaveLength(1)
    expect(html).toMatch(/aria-current="step"[\s\S]*0:41[\s\S]*current<\/span>/)
  })

  it('shows the question step in amber without the current mark while waiting (5.4)', () => {
    const html = card(
      panel({
        status: 'waiting',
        runFirstLineId: 0,
        lines: [{ id: 0, kind: 'tool', text: 'AskUserQuestion', runMs: 44_000 }]
      }),
      'feed'
    )
    expect(html).toContain(en.feed.tools.ask)
    expect(html).toContain('bg-amber/10')
    expect(html).not.toContain(`>${en.feed.now}</span>`)
  })

  it('marks the last step of a done run with the raised row', () => {
    const html = card(
      panel({
        status: 'done',
        doneFirstLineId: 0,
        lines: [
          { id: 0, kind: 'tool', text: 'mcp__scene__add_primitive', runMs: 1_000, target: 'Lid' },
          { id: 1, kind: 'tool', text: 'mcp__scene__add_primitive', runMs: 2_000, target: 'Lock' }
        ]
      }),
      'feed'
    )
    expect(html.match(/data-last="true"/g)).toHaveLength(1)
    expect(html).toMatch(/data-last="true" class="[^"]*bg-surface-raised[^"]*"[\s\S]*Lock/)
    expect(html).not.toContain('aria-current')
  })

  it('shows the end of a stopped or failed run as its own row', () => {
    const html = card(
      panel({
        lines: [
          { id: 0, kind: 'stopped', text: '', runMs: 41_000 },
          { id: 1, kind: 'failed', text: 'Boom', runMs: 2_000 }
        ]
      }),
      'feed'
    )
    expect(html).toContain(`data-row="stopped"`)
    expect(html).toContain(en.feed.stopped)
    expect(html).toContain(`data-row="failed"`)
    expect(html).toContain(en.feed.runFailed)
    // A run fails without any scene tool too (not logged in, network): no tool blame.
    expect(html).not.toContain(en.feed.error)
    expect(html).not.toContain('Boom')
    expect(html).not.toContain('aria-current')
  })

  it('shows the end of a run the limit refused as a red limit row (5.7)', () => {
    const html = card(
      panel({ lines: [{ id: 0, kind: 'limit', text: '', runMs: 43_000, resetsAt: 1797801000 }] }),
      'feed'
    )
    expect(html).toMatch(/data-row="limit" class="[^"]*text-red-text/)
    expect(html).toContain('0:43')
    expect(html).toContain(en.feed.limit)
    expect(html).not.toContain(en.feed.runFailed)
  })

  it('shows a render_view row with its angle and, once it came, a preview button (4.6)', () => {
    const html = card(
      panel({
        lines: [
          { id: 0, kind: 'tool', text: 'mcp__scene__render_view', angle: 'three-quarter' },
          {
            id: 1,
            kind: 'tool',
            text: 'mcp__scene__render_view',
            angle: 'front',
            snapshot: 'data:image/png;base64,AAA'
          }
        ]
      }),
      'feed'
    )
    expect(html).toContain(`${en.feed.tools.view} <b class="font-medium text-text">3/4</b>`)
    expect(html).toContain(`${en.feed.tools.view} <b class="font-medium text-text">front</b>`)
    // The two tab buttons come first (5.3).
    expect(html.match(/<button(?! type="button" role="tab")/g)).toHaveLength(1)
    expect(html).toContain(`aria-label="${en.feed.snapshot.show}"`)
    expect(html).toMatch(
      /<img[^>]*src="data:image\/png;base64,AAA"[^>]*class="[^"]*h-\[21px\] w-\[37px\]/
    )
  })

  it('shows a compare row with its verdict and the notes on a second line (8.2)', () => {
    const html = card(
      panel({
        lines: [
          {
            id: 0,
            kind: 'tool',
            text: 'mcp__scene__compare_reference',
            verdict: 'differs',
            notes: 'Lid too flat.'
          },
          { id: 1, kind: 'tool', text: 'mcp__scene__list_objects' }
        ]
      }),
      'feed'
    )
    expect(html).toContain(
      `${en.feed.tools.compare} <b class="font-medium text-text">${en.feed.verdicts.differs}</b>`
    )
    expect(html).toMatch(
      /<p title="Lid too flat\." class="[^"]*line-clamp-2[^"]*">Lid too flat\.<\/p>/
    )
    // Only the row with notes grows; the others keep the 27px row.
    const [compare, other] = html.split('data-row="tool"').slice(1)
    expect(compare).toMatch(/^[^>]*min-h-\[27px\]/)
    expect(other).toMatch(/^[^>]*\bh-\[27px\]/)
  })

  describe('rollback (10.2)', () => {
    const lines: PanelViewProps['lines'] = [
      {
        id: 0,
        kind: 'tool',
        text: 'mcp__scene__add_primitive',
        shape: 'box',
        target: 'Crate',
        toolUseId: 'toolu_a',
        restorable: true
      },
      { id: 1, kind: 'tool', text: 'mcp__scene__list_objects', toolUseId: 'toolu_l' },
      { id: 2, kind: 'rollback', text: '', toolUseId: 'toolu_a' }
    ]
    const button = `aria-label="${en.feed.rollback.action}"`

    it('offers the undo button only on a step that changed the scene, outside a run', () => {
      const done = card(panel({ status: 'done', lines, onRollback: () => {} }), 'feed')
      const [step, other] = done.split('data-row="tool"').slice(1)
      expect(step).toContain(button)
      expect(step).toContain(`title="${en.feed.rollback.action}"`)
      expect(other).not.toContain(button)
      for (const status of ['running', 'waiting', 'formatting', 'confirm'] as const)
        expect(card(panel({ status, lines, onRollback: () => {} }), 'feed')).not.toContain(button)
      expect(card(panel({ status: 'done', lines }), 'feed')).not.toContain(button)
    })

    it('shows the rollback row with its step, not counted as a step', () => {
      const html = card(panel({ status: 'done', lines }), 'feed')
      const row = html.slice(html.indexOf('data-row="rollback"'))
      expect(row).toContain(
        `${en.feed.rollback.line} ${en.feed.tools.add.box} <b class="font-medium text-text">Crate</b>`
      )
      expect(html).toContain(en.feed.steps_other.replace('{{count}}', '2'))
    })
  })

  it('keeps the now mark and the preview together at the end of the current row (4.6)', () => {
    const html = card(
      panel({
        status: 'running',
        runFirstLineId: 0,
        lines: [
          {
            id: 0,
            kind: 'tool',
            text: 'mcp__scene__render_view',
            angle: 'front',
            snapshot: 'data:image/png;base64,AAA'
          }
        ]
      }),
      'feed'
    )
    expect(html).toContain(en.feed.now)
    // Only the now mark pushes to the end; the preview follows it instead of splitting the row.
    const row = html.slice(html.indexOf('data-row="tool"'))
    expect(row.match(/ml-auto/g)).toHaveLength(1)
    expect(html).toMatch(/<img(?![^>]*ml-auto)[^>]*h-\[21px\]/)
  })

  it('draws the large snapshot with its alt and a close button (4.6)', () => {
    const html = renderToStaticMarkup(
      <SnapshotPanel t={t} url="data:image/png;base64,AAA" angle="top" onClose={() => {}} />
    )
    expect(html).toContain('alt="Agent&#x27;s view, top"')
    expect(html).toContain(`aria-label="${en.feed.snapshot.close}"`)
    expect(html).toContain('w-64')
  })

  it('offers Select in scene on rows whose object is in the scene, and none on others (4.8)', () => {
    const html = card(
      panel({
        scene: { objects: [box('Crate')] },
        lines: [
          { id: 0, kind: 'tool', text: 'mcp__scene__add_primitive', target: 'Crate' },
          { id: 1, kind: 'tool', text: 'mcp__scene__remove_object', target: 'Barrel' },
          { id: 2, kind: 'tool', text: 'mcp__scene__list_objects' }
        ]
      }),
      'feed'
    )
    // The two tab buttons come first (5.3).
    expect(html.match(/<button(?! type="button" role="tab")/g)).toHaveLength(1)
    expect(html).toMatch(
      /<li[^>]*>\s*<button type="button" title="Select in scene" aria-pressed="false"[^>]*>[\s\S]*?Crate[\s\S]*?<\/li>/
    )
  })
})

describe('duplicate rows (13.2)', () => {
  it('say how many copies were made, with the plural the count needs', () => {
    const html = card(
      panel({
        lines: [
          { id: 0, kind: 'tool', text: 'mcp__scene__duplicate', target: 'Leg', count: 3 },
          { id: 1, kind: 'tool', text: 'mcp__scene__duplicate', target: 'Lid', count: 1 }
        ]
      }),
      'feed'
    )
    expect(html).toMatch(/3 copies of <b[^>]*>Leg<\/b>/)
    expect(html).toMatch(/1 copy of <b[^>]*>Lid<\/b>/)
  })
})

describe('subagents tab (5.3)', () => {
  const lines = [
    { id: 0, kind: 'tool' as const, text: 'Agent', target: 'Lid builder', toolUseId: 'toolu_a' },
    {
      id: 1,
      kind: 'tool' as const,
      text: 'mcp__scene__add_primitive',
      target: 'Strap R',
      shape: 'box' as const,
      parentToolUseId: 'toolu_a'
    }
  ]
  const subagents = [
    {
      taskId: 't1',
      toolUseId: 'toolu_a',
      name: 'Strap builder',
      status: 'running' as const,
      startedAt: 1000,
      stepLineId: 1
    },
    {
      taskId: 't2',
      toolUseId: 'toolu_b',
      name: 'Lock detail',
      status: 'done' as const,
      startedAt: 1000,
      endedAt: 4000
    }
  ]
  const tabs = (html: string) => html.match(/<div role="tablist"[\s\S]*?<\/div>/)?.[0] ?? ''

  it('shows the Feed tab first and the Subagents tab with its count', () => {
    const html = card(panel({ lines, subagents, now: 9000 }), 'feed')
    expect(tabs(html)).toMatch(/aria-selected="true"[^>]*>Feed/)
    expect(tabs(html)).toMatch(/aria-selected="false"[^>]*>Subagents<span[^>]*>2<\/span>/)
    expect(html).toContain('2 steps')
    expect(html).not.toContain('Strap builder')
  })

  it('counts zero subagents on the tab before any run', () => {
    expect(tabs(card(panel(), 'feed'))).toMatch(/Subagents<span[^>]*>0<\/span>/)
  })

  it('lists each subagent with its pill, step and time on the Subagents tab', () => {
    const html = card(panel({ lines, subagents, now: 9000, feedTab: 'subagents' }), 'feed')
    expect(html).toContain(t('subagents.running', { count: 1 }))
    expect(html).not.toContain('2 steps')
    const rows = html.match(/<li data-subagent[\s\S]*?<\/li>/g) ?? []
    expect(rows).toHaveLength(2)
    expect(rows[0]).toContain('Strap builder')
    expect(rows[0]).toContain('data-status="running"')
    expect(rows[0]).toContain(en.status.running)
    expect(rows[0]).toContain('add box <b class="font-medium text-text">Strap R</b>')
    expect(rows[0]).toContain('0:08')
    expect(rows[1]).toContain('data-status="done"')
    // Done carries the same check as the status pill.
    expect(rows[1]).toContain('<svg')
    expect(rows[0]).not.toContain('<svg')
    expect(rows[1]).toContain('0:03')
  })

  it('shows the empty text when the run has no subagents', () => {
    const html = card(panel({ feedTab: 'subagents' }), 'feed')
    expect(html).toContain(en.subagents.empty)
  })

  it("names the agent's Agent call in the feed as a subagent with its task", () => {
    const html = card(panel({ lines }), 'feed')
    expect(html).toContain(
      `${en.feed.tools.agent} <b class="font-medium text-text">Lid builder</b>`
    )
  })
})

describe('limit meter in the status card (5.5)', () => {
  const resetsAt = 1797801000
  const status = (props: Partial<PanelViewProps>) => card(panel(props), 'status')

  it('shows no limit row without a meter', () => {
    expect(status({ meter: null })).not.toContain(en.status.limit)
  })

  it('shows the five-hour usage and reset', () => {
    const html = status({ meter: { percent: 38, tone: 'normal', resetsAt } })
    expect(html).toContain(en.status.limit)
    expect(html).toContain('38% used')
    expect(html).toContain(`resets ${clockOf(resetsAt)}`)
    expect(html).toContain('width:38%')
    expect(html).toContain('bg-indigo')
  })

  it('warns near the limit', () => {
    const html = status({ meter: { percent: 86, tone: 'warning', resetsAt } })
    expect(html).toContain('86% used, close to the limit')
    expect(html).toContain('bg-amber')
    expect(html).toContain('text-amber-text')
  })

  it('is red when the limit is reached', () => {
    const html = status({
      status: 'limit',
      runMs: 1_000,
      meter: { percent: 100, tone: 'full', resetsAt }
    })
    expect(html).toContain('100% used')
    expect(html).not.toContain('close to the limit')
    expect(html).toMatch(/class="[^"]*bg-red(?!-)/)
    expect(html).toContain('text-red-text')
  })

  it('puts the weekly window in the tooltip', () => {
    const html = status({
      meter: { percent: 38, tone: 'normal', resetsAt, week: { percent: 41, resetsAt: 1798066800 } }
    })
    expect(html).toContain(`title="Week: 41% used, resets ${weekClockOf(1798066800)}"`)
  })

  it('marks the run cost as an estimate', () => {
    expect(status({ status: 'done', runMs: 1_000, costUsd: 0.4213 })).toContain('≈ $0.42 est.')
    expect(status({ status: 'done', runMs: 1_000, costUsd: null })).not.toContain('$')
  })
})

describe('Export button (7.1, 9.1)', () => {
  const exportButton = (html: string) =>
    card(html, 'scene').match(
      /<button[^>]*>(?:(?!<\/button>)[\s\S])*Export<svg(?:(?!<\/button>)[\s\S])*<\/button>/
    )?.[0]
  const onExport = async () => 'scene.glb'

  it('is disabled while the scene has no shapes, groups included', () => {
    expect(exportButton(panel({ onExport }))).toContain('disabled=""')
    const groupOnly: SceneDocument = {
      objects: [
        {
          id: 'g',
          name: 'g',
          kind: 'group',
          position: [0, 0, 0],
          rotation: [0, 0, 0],
          scale: [1, 1, 1]
        }
      ]
    }
    expect(exportButton(panel({ onExport, scene: groupOnly }))).toContain('disabled=""')
  })

  it('is enabled with a shape, also while the agent runs', () => {
    const scene: SceneDocument = { objects: [box('a')] }
    expect(exportButton(panel({ onExport, scene }))).not.toContain('disabled=""')
    expect(exportButton(panel({ onExport, scene, status: 'running' }))).not.toContain('disabled=""')
  })

  it('opens a format menu, closed at first', () => {
    const button = exportButton(panel({ onExport, scene: { objects: [box('a')] } }))
    expect(button).toContain('aria-haspopup="menu"')
    expect(button).toContain('aria-expanded="false"')
    expect(card(panel({ onExport, scene: { objects: [box('a')] } }), 'scene')).not.toContain(
      'role="menu"'
    )
  })

  it('is absent without an export handler', () => {
    expect(exportButton(panel({ scene: { objects: [box('a')] } }))).toBeUndefined()
  })
})

describe('export row in the feed (7.2)', () => {
  const row = (errors: number | null, warnings: number | null) =>
    card(
      panel({ lines: [{ id: 0, kind: 'export', text: 'crate.glb', errors, warnings }] }),
      'feed'
    ).match(/<li data-row="export"[\s\S]*?<\/li>/)?.[0] ?? ''

  it.each([
    [0, 0, 'Exported crate.glb · valid'],
    [0, 3, 'Exported crate.glb · valid, 3 warnings'],
    [2, 1, 'Exported crate.glb · 2 errors, 1 warning'],
    [1, 0, 'Exported crate.glb · 1 error'],
    [null, null, 'Exported crate.glb · not checked']
  ])('errors %s, warnings %s: %s', (errors, warnings, text) => {
    const html = row(errors, warnings)
    expect(html).toContain(text)
    // Red only when the validator found errors.
    expect(html.includes('bg-red/10')).toBe(errors !== null && errors > 0)
  })

  it('says only the name for an OBJ or STL, which nothing checks (9.1)', () => {
    const html =
      card(panel({ lines: [{ id: 0, kind: 'export', text: 'crate.stl' }] }), 'feed').match(
        /<li data-row="export"[\s\S]*?<\/li>/
      )?.[0] ?? ''
    expect(html).toContain('>Exported crate.stl<')
    expect(html).not.toContain('bg-red/10')
  })

  it('is no step in the step count', () => {
    const html = panel({
      lines: [{ id: 0, kind: 'export', text: 'crate.glb', errors: 0, warnings: 0 }]
    })
    expect(card(html, 'feed')).not.toMatch(/\d+ steps?/)
  })

  it('words the counts in Russian with their plural forms', async () => {
    const ru = (await createI18n('ru')).t
    const html = renderToStaticMarkup(
      <PanelView
        t={ru}
        status="idle"
        runMs={null}
        scene={emptyScene}
        lines={[{ id: 0, kind: 'export', text: 'a.glb', errors: 2, warnings: 5 }]}
        runFirstLineId={null}
      />
    )
    const { export: texts } = ruTexts.feed
    const result = `${texts.errors_few.replace('{{count}}', '2')}, ${texts.warnings_many.replace('{{count}}', '5')}`
    expect(html).toContain(texts.line.replace('{{name}}', 'a.glb').replace('{{result}}', result))
  })
})
