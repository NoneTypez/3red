import type { WebContents } from 'electron'
import { isAppUrl } from './ipc'

/**
 * Keeps a window on the app page (task 1.7c): navigation and redirects away from `appUrl` are
 * blocked and new windows are denied, so no other page gets the preload and the agent events.
 */
export function guardNavigation(
  contents: Pick<WebContents, 'on' | 'setWindowOpenHandler'>,
  appUrl: string
): void {
  const keepOnApp = (event: { preventDefault(): void }, url: string) => {
    if (!isAppUrl(url, appUrl)) event.preventDefault()
  }
  contents.on('will-navigate', keepOnApp)
  contents.on('will-redirect', keepOnApp)
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
}
