import { describe, expect, it } from 'vitest'
import { shouldOpenDevTools, shouldShowWindow } from './dev-flags'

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

describe('shouldShowWindow', () => {
  it('shows the window unless the hide flag is "1"', () => {
    expect(shouldShowWindow({ isPackaged: false, hideFlag: undefined })).toBe(true)
    expect(shouldShowWindow({ isPackaged: false, hideFlag: 'true' })).toBe(true)
    expect(shouldShowWindow({ isPackaged: false, hideFlag: '1' })).toBe(false)
  })

  it('always shows the window in the packaged app', () => {
    expect(shouldShowWindow({ isPackaged: true, hideFlag: '1' })).toBe(true)
  })
})
