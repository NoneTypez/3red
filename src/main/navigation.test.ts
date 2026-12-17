import { describe, expect, it, vi } from 'vitest'
import { guardNavigation } from './navigation'

const APP_URL = 'file:///app/out/renderer/index.html'

type NavigateListener = (event: { preventDefault(): void }, url: string) => void

function fakeContents() {
  const listeners = new Map<string, NavigateListener>()
  let openHandler: ((details: { url: string }) => { action: string }) | undefined
  const contents = {
    on: (name: string, listener: NavigateListener) => {
      listeners.set(name, listener)
    },
    setWindowOpenHandler: (handler: typeof openHandler) => {
      openHandler = handler
    }
  }
  guardNavigation(contents as never, APP_URL)
  const navigate = (name: string, url: string) => {
    const event = { preventDefault: vi.fn() }
    listeners.get(name)?.(event, url)
    return event.preventDefault
  }
  return { navigate, open: (url: string) => openHandler?.({ url }) }
}

describe('guardNavigation', () => {
  it.each(['will-navigate', 'will-redirect'])('blocks %s away from the app page', (name) => {
    const { navigate } = fakeContents()
    expect(navigate(name, 'https://example.com/')).toHaveBeenCalled()
    expect(navigate(name, 'file:///tmp/evil.html')).toHaveBeenCalled()
  })

  it('lets the app page reload itself', () => {
    const { navigate } = fakeContents()
    expect(navigate('will-navigate', APP_URL)).not.toHaveBeenCalled()
  })

  it('denies every new window', () => {
    const { open } = fakeContents()
    expect(open('https://example.com/')).toEqual({ action: 'deny' })
    expect(open(APP_URL)).toEqual({ action: 'deny' })
  })
})
