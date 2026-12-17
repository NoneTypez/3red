import { describe, expect, it } from 'vitest'
import { shouldOpenDevTools } from './dev-flags'

describe('shouldOpenDevTools', () => {
  it('opens DevTools in development when the flag is "true"', () => {
    expect(shouldOpenDevTools({ isPackaged: false, flag: 'true' })).toBe(true)
  })

  it('stays closed when the flag is unset or not "true"', () => {
    expect(shouldOpenDevTools({ isPackaged: false, flag: undefined })).toBe(false)
    expect(shouldOpenDevTools({ isPackaged: false, flag: 'false' })).toBe(false)
    expect(shouldOpenDevTools({ isPackaged: false, flag: '1' })).toBe(false)
  })

  it('never opens DevTools in the packaged app', () => {
    expect(shouldOpenDevTools({ isPackaged: true, flag: 'true' })).toBe(false)
  })
})
