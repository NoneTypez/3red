import type { LimitEvent, LimitWindow } from '../../../shared/ipc'

/** The bar turns amber from this share of the five-hour window on (owner, 2026-12-21). */
export const WARNING_PERCENT = 80

export type LimitTone = 'normal' | 'warning' | 'full'

/** What the status card draws for the subscription limit (5.5); times are unix seconds. */
export interface LimitMeter {
  percent: number
  tone: LimitTone
  resetsAt?: number
  /** The weekly window, shown only with a reset time still ahead. */
  week?: { percent: number; resetsAt: number }
}

const percentOf = (window: LimitWindow) =>
  Math.min(100, Math.max(0, Math.round(window.utilization * 100)))

/**
 * The five-hour window of the last limit event, or null when there is none or it has reset: after a reset
 * the real usage is unknown until the next event (the account may be used elsewhere).
 */
export function limitMeter(event: LimitEvent | null, nowMs: number): LimitMeter | null {
  const window = event?.fiveHour
  if (!event || !window) return null
  const resetsAt = window.resetsAt ?? event.resetsAt
  if (resetsAt !== undefined && resetsAt * 1000 <= nowMs) return null
  const percent = percentOf(window)
  const tone: LimitTone =
    event.status === 'rejected'
      ? 'full'
      : event.status === 'allowed_warning' || percent >= WARNING_PERCENT
        ? 'warning'
        : 'normal'
  const week = event.sevenDay
  const weekAhead = week?.resetsAt !== undefined && week.resetsAt * 1000 > nowMs
  return {
    percent,
    tone,
    ...(resetsAt !== undefined ? { resetsAt } : {}),
    ...(week && weekAhead
      ? { week: { percent: percentOf(week), resetsAt: week.resetsAt as number } }
      : {})
  }
}

// The system locale picks the clock format (24-hour or not), as the owner's Mac shows time elsewhere.
const clock = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' })
const weekClock = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit'
})

/** A reset time (unix seconds) as a local clock time, e.g. 18:00. */
export const clockOf = (seconds: number) => clock.format(seconds * 1000)

/** A weekly reset time with its day, e.g. Mon 18:00. */
export const weekClockOf = (seconds: number) => weekClock.format(seconds * 1000)

/** A limit reset time (unix seconds): the clock time on the day of `nowMs`, else with its day (5.7). */
export function resetClockOf(seconds: number, nowMs: number): string {
  const sameDay = new Date(seconds * 1000).toDateString() === new Date(nowMs).toDateString()
  return sameDay ? clockOf(seconds) : weekClockOf(seconds)
}

/**
 * How long the closed composer waits before it checks the clock again: until the reset, at most a
 * minute, so a late or early timer (sleep, clock correction) still opens it soon (5.7). Null: open.
 */
export function recheckDelay(closedUntil: number | null, nowMs: number): number | null {
  if (closedUntil === null || closedUntil * 1000 <= nowMs) return null
  return Math.min(closedUntil * 1000 - nowMs, 60_000)
}
