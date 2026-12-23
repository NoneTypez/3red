// The owner's macOS notification while the agent waits (12.2). The window picks the texts (its
// language); main shows the notification, because only main can bring a minimised window back.

/** The parts of a BrowserWindow the notification reads and brings forward. */
export interface NotifyWindow {
  isFocused(): boolean
  isMinimized(): boolean
  restore(): void
  show(): void
  focus(): void
}

/** The parts of an Electron Notification used here. */
export interface SystemNotification {
  on(event: 'click', listener: () => void): unknown
  show(): void
}

export interface NotifyDeps {
  /** The app window; none when it was closed. */
  window: () => NotifyWindow | undefined
  /** False for the hidden end-to-end test windows, which never have focus. */
  shown: boolean
  create: (options: { title: string; body: string }) => SystemNotification
  /** Activates the app, so the window comes to the front of other apps. */
  activate: () => void
}

/**
 * Returns `notify(title, body)`: a system notification unless the window has focus or is a
 * hidden test window; a click restores, shows and focuses the window.
 */
export function createNotifier(deps: NotifyDeps): (title: string, body: string) => void {
  // Held until the next one: Electron drops the click of a notification no longer referenced.
  let last: SystemNotification | undefined
  return (title, body) => {
    const window = deps.window()
    if (!deps.shown || !window || window.isFocused()) return
    last = deps.create({ title, body })
    last.on('click', () => {
      // Read again: on macOS the window may be closed (and destroyed) before the click.
      const current = deps.window()
      if (current) {
        if (current.isMinimized()) current.restore()
        current.show()
        current.focus()
      }
      deps.activate()
    })
    last.show()
  }
}
