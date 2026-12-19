import type { TFunction } from 'i18next'
import { type ReactNode, useEffect, useState } from 'react'
import { isSidebarShortcut } from './shortcut'

/** Width and colour changes of the layout: .15 s ease-out, off for reduced motion. */
const motion = 'duration-150 ease-[ease-out] motion-reduce:transition-none'

/**
 * The window in three columns (DESIGN.md Layout, mockup B): sidebar 232 px, chat 520 px and the
 * right panel taking the rest (760 px in the 1512 px window), divided by 1 px hairlines. Hiding
 * the sidebar (header button or Cmd+\) hands its width to the right panel; the chat keeps 520 px.
 */
export function AppLayout({
  t,
  title,
  sidebar,
  chat,
  panel
}: {
  t: TFunction
  /** The open conversation's title, in the chat header (DESIGN.md Title). */
  title: string
  sidebar: ReactNode
  chat: ReactNode
  panel: ReactNode
}) {
  const [sidebarShown, setSidebarShown] = useState(true)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isSidebarShortcut(event)) return
      event.preventDefault()
      setSidebarShown((shown) => !shown)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const toggleLabel = t(sidebarShown ? 'sidebar.hide' : 'sidebar.show')
  return (
    <div className="fixed inset-0 flex overflow-hidden bg-ground text-text">
      {/* The column animates its width to 0; the inner box keeps 232 px so nothing reflows. */}
      <aside
        data-region="sidebar"
        aria-hidden={!sidebarShown}
        inert={!sidebarShown}
        className={`flex-none overflow-hidden transition-[width] ${motion} ${
          sidebarShown ? 'w-58' : 'w-0'
        }`}
      >
        <div className="flex h-full w-58 flex-col gap-md border-r border-hairline px-panel py-md">
          {sidebar}
        </div>
      </aside>
      <main data-region="chat" className="flex w-130 flex-none flex-col">
        <header className="flex h-13 flex-none items-center gap-sm border-b border-hairline px-xl">
          <button
            type="button"
            aria-label={toggleLabel}
            title={toggleLabel}
            aria-expanded={sidebarShown}
            onClick={() => setSidebarShown((shown) => !shown)}
            className={`-ml-sm flex size-8 items-center justify-center rounded-row text-text-muted transition-colors ${motion} cursor-pointer hover:bg-surface hover:text-text`}
          >
            <SidebarIcon />
          </button>
          <h1 className="min-w-0 truncate text-title">{title}</h1>
        </header>
        <div className="flex min-h-0 flex-1 flex-col">{chat}</div>
      </main>
      <section
        data-region="panel"
        className="flex min-w-0 flex-1 flex-col gap-panel border-l border-hairline p-panel"
      >
        {panel}
      </section>
    </div>
  )
}

/** A window with a left pane, in the 16 px line style of the mockup B icons (stroke 1.6). */
function SidebarIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      className="size-4 flex-none fill-none stroke-current stroke-[1.6] [stroke-linecap:round] [stroke-linejoin:round]"
    >
      <rect x="2" y="3" width="12" height="10" rx="2" />
      <path d="M6.5 3v10" />
    </svg>
  )
}
