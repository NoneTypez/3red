import { describe, expect, it } from 'vitest'
import {
  exportPathOverride,
  shouldOpenDevTools,
  shouldShowWindow,
  userDataOverride
} from './dev-flags'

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

describe('userDataOverride', () => {
  it('uses the given directory in development, so tests never touch the real app data', () => {
    expect(userDataOverride({ isPackaged: false, dir: '/tmp/3red-e2e' })).toBe('/tmp/3red-e2e')
  })

  it('keeps the default when the variable is unset or empty', () => {
    expect(userDataOverride({ isPackaged: false, dir: undefined })).toBeUndefined()
    expect(userDataOverride({ isPackaged: false, dir: '' })).toBeUndefined()
  })

  it('is ignored in the packaged app', () => {
    expect(userDataOverride({ isPackaged: true, dir: '/tmp/3red-e2e' })).toBeUndefined()
  })
})

describe('exportPathOverride (7.1)', () => {
  it('uses THREERED_EXPORT_PATH only outside the packaged app', () => {
    expect(exportPathOverride({ isPackaged: false, path: '/tmp/a.glb' })).toBe('/tmp/a.glb')
    expect(exportPathOverride({ isPackaged: true, path: '/tmp/a.glb' })).toBeUndefined()
    expect(exportPathOverride({ isPackaged: false, path: '' })).toBeUndefined()
  })
})
