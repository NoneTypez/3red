import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { LimitEvent } from '../shared/ipc'
import { createLimitStore } from './limit'

let dir: string
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), '3red-limit-'))
})
afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

const event = (utilization: number): LimitEvent => ({
  type: 'limit',
  status: 'allowed',
  resetsAt: 1797801000,
  fiveHour: { utilization, resetsAt: 1797801000 },
  sevenDay: { utilization: 0.41, resetsAt: 1798066800 }
})

describe('limit store', () => {
  it('returns null when nothing was saved', async () => {
    expect(await createLimitStore(dir).load()).toBeNull()
  })

  it('saves and loads the last event', async () => {
    const store = createLimitStore(dir)
    await store.save(event(0.2))
    await store.save(event(0.42))
    expect(await createLimitStore(dir).load()).toEqual(event(0.42))
  })

  it('keeps the later of two saves started together', async () => {
    const store = createLimitStore(dir)
    await Promise.all([store.save(event(0.2)), store.save(event(0.42))])
    expect(await store.load()).toEqual(event(0.42))
  })

  it('returns null for a damaged file', async () => {
    const file = join(dir, 'limit.json')
    await writeFile(file, '{bad')
    expect(await createLimitStore(dir).load()).toBeNull()
    await writeFile(file, '{"type":"text","text":"x"}')
    expect(await createLimitStore(dir).load()).toBeNull()
  })
})
