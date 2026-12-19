import type { TFunction } from 'i18next'
import type { ConversationSummary } from '../../../shared/conversation'

/** Colour changes of .15 s ease-out, off for reduced motion (DESIGN.md). */
const motion = 'transition-colors duration-150 ease-[ease-out] motion-reduce:transition-none'

/**
 * The sidebar's New chat button and Recent list (mockup B `.new`, `.cap`, `.conv`). Rows are
 * 34 px, 8 px radius, Body type, muted; the open conversation is Text on Surface. While the agent
 * runs, switching is off (the owner's decision for 3.5): the button and rows are disabled.
 */
export function ConversationList({
  t,
  conversations,
  currentId,
  disabled,
  onNew,
  onOpen
}: {
  t: TFunction
  conversations: readonly ConversationSummary[]
  currentId: string | null
  disabled: boolean
  onNew: () => void
  onOpen: (id: string) => void
}) {
  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={onNew}
        className={`flex h-9 flex-none items-center gap-sm rounded-control border border-hairline bg-surface px-panel text-body text-text ${motion} enabled:cursor-pointer enabled:hover:bg-surface-raised disabled:cursor-not-allowed`}
      >
        <PlusIcon />
        {t('sidebar.newChat')}
      </button>
      {conversations.length > 0 && (
        <nav aria-labelledby="recent-heading" className="flex min-h-0 flex-col">
          <h2 id="recent-heading" className="px-sm pb-xs text-label text-text-muted">
            {t('sidebar.recent')}
          </h2>
          <ul className="flex min-h-0 flex-col gap-0.5 overflow-y-auto">
            {conversations.map((conversation) => {
              const open = conversation.id === currentId
              return (
                <li key={conversation.id}>
                  <button
                    type="button"
                    disabled={disabled}
                    aria-current={open ? 'page' : undefined}
                    title={conversation.title}
                    onClick={() => onOpen(conversation.id)}
                    className={`flex h-8.5 w-full items-center rounded-row px-2.5 text-left text-body ${motion} enabled:cursor-pointer disabled:cursor-not-allowed ${
                      open ? 'bg-surface text-text' : 'text-text-muted enabled:hover:text-text'
                    }`}
                  >
                    <span className="truncate">{conversation.title}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </nav>
      )}
    </>
  )
}

/** The mockup B plus icon: 16 px, stroke 1.6, round caps. */
function PlusIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      className="size-4 flex-none fill-none stroke-current stroke-[1.6] [stroke-linecap:round] [stroke-linejoin:round]"
    >
      <path d="M8 3v10M3 8h10" />
    </svg>
  )
}
