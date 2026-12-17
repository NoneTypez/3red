import { describe, expect, it } from 'vitest'
import { mainWindowOptions } from './window-options'

describe('mainWindowOptions', () => {
  it('titles the window 3red and keeps it hidden until ready to show', () => {
    const options = mainWindowOptions('/app/out/preload/index.cjs')

    expect(options.title).toBe('3red')
    expect(options.show).toBe(false)
    expect(options.width).toBe(1280)
    expect(options.height).toBe(800)
  })

  it('isolates the renderer from Node', () => {
    const { webPreferences } = mainWindowOptions('/app/out/preload/index.cjs')

    expect(webPreferences?.contextIsolation).toBe(true)
    expect(webPreferences?.sandbox).toBe(true)
    expect(webPreferences?.nodeIntegration).toBe(false)
    expect(webPreferences?.webSecurity).toBe(true)
  })

  it('loads the given preload script', () => {
    const { webPreferences } = mainWindowOptions('/app/out/preload/index.cjs')

    expect(webPreferences?.preload).toBe('/app/out/preload/index.cjs')
  })
})
