/** The keys of a keyboard event that the sidebar shortcut looks at. */
export type ShortcutKeys = Pick<
  KeyboardEvent,
  'key' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'repeat'
>

/** Cmd+\ hides and shows the sidebar (macOS only, so Cmd, not Ctrl); key repeat is ignored. */
export function isSidebarShortcut(event: ShortcutKeys): boolean {
  return (
    event.key === '\\' &&
    event.metaKey &&
    !event.ctrlKey &&
    !event.altKey &&
    !event.shiftKey &&
    !event.repeat
  )
}
