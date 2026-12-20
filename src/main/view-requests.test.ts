import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ViewRenderRequest } from '../shared/ipc'
import { emptyScene } from '../shared/scene'
import { pngHeader } from '../shared/test-png'
import { SNAPSHOT_SIZE } from '../shared/view'
import { createViewRequests } from './view-requests'

const ID = '9d0c2b1a-4e5f-4a6b-8c7d-0e1f2a3b4c5d'
const OTHER_ID = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d'
const PNG = pngHeader(SNAPSHOT_SIZE, SNAPSHOT_SIZE, 30)

function setup(windowAnswers = true) {
  const sent: ViewRenderRequest[] = []
  const views = createViewRequests({
    send: (request) => {
      sent.push(request)
      return windowAnswers
    },
    timeoutMs: 10_000,
    newId: () => ID
  })
  return { views, sent }
}

describe('createViewRequests', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('sends the angle and the scene and resolves with the png of its own request', async () => {
    const { views, sent } = setup()
    const snapshot = views.render('front', emptyScene)
    expect(sent).toEqual([{ requestId: ID, angle: 'front', document: emptyScene }])
    views.reply({ requestId: OTHER_ID, png: PNG })
    views.reply({ requestId: ID, png: PNG })
    await expect(snapshot).resolves.toBe(PNG)
  })

  it('rejects at once when no window can take the request', async () => {
    const { views } = setup(false)
    await expect(views.render('top', emptyScene)).rejects.toThrow(/window/)
  })

  it('rejects after the timeout and ignores a late reply', async () => {
    const { views } = setup()
    const snapshot = views.render('front', emptyScene)
    const failed = expect(snapshot).rejects.toThrow(/10000 ms/)
    vi.advanceTimersByTime(10_000)
    await failed
    expect(() => views.reply({ requestId: ID, png: PNG })).not.toThrow()
  })

  it('rejects with the window error', async () => {
    const { views } = setup()
    const snapshot = views.render('front', emptyScene)
    views.reply({ requestId: ID, error: 'WebGL context lost' })
    await expect(snapshot).rejects.toThrow('WebGL context lost')
  })

  it('rejects a png of the wrong size', async () => {
    const { views } = setup()
    const snapshot = views.render('front', emptyScene)
    views.reply({ requestId: ID, png: pngHeader(512, 512) })
    await expect(snapshot).rejects.toThrow(/PNG/)
  })

  it('ignores a malformed reply and keeps waiting', async () => {
    const { views } = setup()
    const snapshot = views.render('front', emptyScene)
    views.reply({ requestId: ID })
    views.reply('nonsense')
    views.reply({ requestId: ID, png: PNG })
    await expect(snapshot).resolves.toBe(PNG)
  })
})
