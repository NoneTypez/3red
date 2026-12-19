import { describe, expect, it } from 'vitest'
import { isSidebarShortcut, type ShortcutKeys } from './shortcut'

const plain: ShortcutKeys = {
  key: '\\',
  metaKey: true,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  repeat: false
}

describe('isSidebarShortcut', () => {
  it('matches Cmd+\\', () => {
    expect(isSidebarShortcut(plain)).toBe(true)
  })

  it('needs Cmd and the backslash key', () => {
    expect(isSidebarShortcut({ ...plain, metaKey: false })).toBe(false)
    expect(isSidebarShortcut({ ...plain, key: '/' })).toBe(false)
  })

  it('ignores Cmd+\\ with another modifier', () => {
    expect(isSidebarShortcut({ ...plain, ctrlKey: true })).toBe(false)
    expect(isSidebarShortcut({ ...plain, altKey: true })).toBe(false)
    expect(isSidebarShortcut({ ...plain, shiftKey: true })).toBe(false)
  })

  it('ignores key repeat, so holding the keys toggles once', () => {
    expect(isSidebarShortcut({ ...plain, repeat: true })).toBe(false)
  })
})
