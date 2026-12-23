import { describe, expect, it, vi } from 'vitest'
import { createNotifier, type NotifyWindow } from './notify'

function setup({ focused = false, minimized = true, shown = true } = {}) {
  const window: NotifyWindow = {
    isFocused: () => focused,
    isMinimized: () => minimized,
    restore: vi.fn(),
    show: vi.fn(),
    focus: vi.fn()
  }
  const clicks: (() => void)[] = []
  const notification = { on: vi.fn((_event, listener) => clicks.push(listener)), show: vi.fn() }
  const create = vi.fn(() => notification)
  const activate = vi.fn()
  const notify = createNotifier({ window: () => window, shown, create, activate })
  return { window, notification, create, activate, notify, click: () => clicks[0]?.() }
}

describe('createNotifier (12.2)', () => {
  it('shows a notification while the window has no focus', () => {
    const { notify, create, notification } = setup()
    notify('The agent asks', 'What kind of lock?')
    expect(create).toHaveBeenCalledWith({ title: 'The agent asks', body: 'What kind of lock?' })
    expect(notification.show).toHaveBeenCalledOnce()
  })

  it('brings a minimised window back on click', () => {
    const { notify, window, activate, click } = setup()
    notify('Prompt ready', 'Confirm it to start the run.')
    click()
    expect(window.restore).toHaveBeenCalledOnce()
    expect(window.show).toHaveBeenCalledOnce()
    expect(window.focus).toHaveBeenCalledOnce()
    expect(activate).toHaveBeenCalledOnce()
  })

  it('does not restore a window that is not minimised', () => {
    const { notify, window, click } = setup({ minimized: false })
    notify('Prompt ready', 'Confirm it to start the run.')
    click()
    expect(window.restore).not.toHaveBeenCalled()
    expect(window.focus).toHaveBeenCalledOnce()
  })

  it('stays quiet while the window has focus, and for a hidden test window', () => {
    for (const options of [{ focused: true }, { shown: false }]) {
      const { notify, create } = setup(options)
      notify('Prompt ready', 'Confirm it to start the run.')
      expect(create).not.toHaveBeenCalled()
    }
  })
})
