import { describe, expect, it } from 'vitest'
import type { LimitEvent } from '../../../shared/ipc'
import { clockOf, limitMeter, recheckDelay, resetClockOf, weekClockOf } from './limit'

const limit = (fields: Partial<LimitEvent> = {}): LimitEvent => ({
  type: 'limit',
  status: 'allowed',
  fiveHour: { utilization: 0.42, resetsAt: 2000 },
  ...fields
})

describe('limitMeter', () => {
  it('returns null without an event or a five-hour window', () => {
    expect(limitMeter(null, 0)).toBeNull()
    expect(limitMeter(limit({ fiveHour: undefined, sevenDay: { utilization: 0.4 } }), 0)).toBeNull()
  })

  it('hides an expired window', () => {
    const event = limit({ fiveHour: { utilization: 0.42, resetsAt: 1000 } })
    expect(limitMeter(event, 1_000_000)).toBeNull()
    expect(limitMeter(event, 999_999)).not.toBeNull()
  })

  it('rounds and clamps the percent', () => {
    expect(limitMeter(limit(), 0)?.percent).toBe(42)
    expect(limitMeter(limit({ fiveHour: { utilization: 1.3 } }), 0)?.percent).toBe(100)
    expect(limitMeter(limit({ fiveHour: { utilization: 0 } }), 0)?.percent).toBe(0)
  })

  it('warns at 80 percent or on allowed_warning', () => {
    expect(limitMeter(limit({ fiveHour: { utilization: 0.79 } }), 0)?.tone).toBe('normal')
    expect(limitMeter(limit({ fiveHour: { utilization: 0.795 } }), 0)).toMatchObject({
      percent: 80,
      tone: 'warning'
    })
    const warned = limit({ status: 'allowed_warning', fiveHour: { utilization: 0.1 } })
    expect(limitMeter(warned, 0)?.tone).toBe('warning')
  })

  it('is full when rejected', () => {
    const rejected = limit({ status: 'rejected', fiveHour: { utilization: 0.4 } })
    expect(limitMeter(rejected, 0)).toMatchObject({ percent: 40, tone: 'full' })
  })

  it('takes the reset time from the window, else the event', () => {
    expect(limitMeter(limit({ resetsAt: 3000 }), 0)?.resetsAt).toBe(2000)
    expect(limitMeter(limit({ resetsAt: 3000, fiveHour: { utilization: 0.1 } }), 0)?.resetsAt).toBe(
      3000
    )
  })

  it('adds the weekly window', () => {
    const event = limit({ sevenDay: { utilization: 0.41, resetsAt: 5 } })
    expect(limitMeter(event, 0)?.week).toEqual({ percent: 41, resetsAt: 5 })
    expect(limitMeter(limit(), 0)?.week).toBeUndefined()
  })

  it('drops a weekly window that has reset or has no reset time', () => {
    const event = limit({
      fiveHour: { utilization: 0.42, resetsAt: 9000 },
      sevenDay: { utilization: 0.41, resetsAt: 5 }
    })
    expect(limitMeter(event, 5000)?.week).toBeUndefined()
    expect(limitMeter(limit({ sevenDay: { utilization: 0.41 } }), 0)?.week).toBeUndefined()
  })
})

describe('resetClockOf (5.7)', () => {
  it('gives the clock time on the same day and adds the day otherwise', () => {
    const noon = new Date(2026, 11, 21, 12, 0).getTime()
    const evening = new Date(2026, 11, 21, 18, 0).getTime() / 1000
    const nextDay = new Date(2026, 11, 22, 9, 30).getTime() / 1000
    expect(resetClockOf(evening, noon)).toBe(clockOf(evening))
    expect(resetClockOf(nextDay, noon)).toBe(weekClockOf(nextDay))
  })
})

describe('recheckDelay (5.7)', () => {
  it('waits until the reset, at most a minute, and stops once it passed', () => {
    expect(recheckDelay(null, 0)).toBeNull()
    expect(recheckDelay(100, 100_000)).toBeNull()
    expect(recheckDelay(100, 99_000)).toBe(1_000)
    expect(recheckDelay(3_600, 0)).toBe(60_000)
  })
})
