import { describe, expect, it } from 'vitest'
import { mainWindowOptions } from './window-options'

describe('mainWindowOptions', () => {
  it('titles the window 3red and keeps it hidden until ready to show', () => {
    const options = mainWindowOptions()

    expect(options.title).toBe('3red')
    expect(options.show).toBe(false)
    expect(options.width).toBe(1280)
    expect(options.height).toBe(800)
  })
})
