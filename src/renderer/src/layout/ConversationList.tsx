import type { TFunction } from 'i18next'
import { useState } from 'react'
import type { ConversationSummary } from '../../../shared/conversation'
import { TrashIcon } from '../ui/Icon'

/** Colour changes of .15 s ease-out, off for reduced motion (DESIGN.md). */
const motion = 'transition-colors duration-150 ease-[ease-out] motion-reduce:transition-none'

type ListProps = {
  t: TFunction
  conversations: readonly ConversationSummary[]
  currentId: string | null
  disabled: boolean
  onNew: () => void
  onOpen: (id: string) => void
  onDelete: (id: string) => void
}

/** The list with the chat whose delete waits for a second click (12.1). */
export function ConversationList(props: ListProps) {
  const [armedId, setArmedId] = useState<string | null>(null)
  return <ConversationListView {...props} armedId={armedId} onArm={setArmedId} />
}

/**
 * The sidebar's New chat button and Recent list (mockup B `.new`, `.cap`, `.conv`). Rows are
 * 34 px, 8 px radius, Body type, muted; the open conversation is Text on Surface. While the agent
 * runs, switching is off (the owner's decision for 3.5): the button and rows are disabled.
 * A row's trash button (on hover or focus, none while switching is off) arms the delete: it then
 * reads "Delete?" in red, and a second click deletes (12.1). Leaving the row, blur or Esc disarm it.
 */
export function ConversationListView({
  t,
  conversations,
  currentId,
  disabled,
  onNew,
  onOpen,
  onDelete,
  armedId,
  onArm
}: ListProps & { armedId: string | null; onArm: (id: string | null) => void }) {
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
              const armed = !disabled && conversation.id === armedId
              return (
                <li
                  key={conversation.id}
                  className="group relative"
                  onMouseLeave={armed ? () => onArm(null) : undefined}
                >
                  <button
                    type="button"
                    disabled={disabled}
                    aria-current={open ? 'page' : undefined}
                    title={conversation.title}
                    onClick={() => onOpen(conversation.id)}
                    className={`flex h-8.5 w-full items-center rounded-row px-2.5 text-left text-body ${motion} enabled:cursor-pointer enabled:pr-9 disabled:cursor-not-allowed ${
                      open ? 'bg-surface text-text' : 'text-text-muted enabled:hover:text-text'
                    }`}
                  >
                    <span className="truncate">{conversation.title}</span>
                  </button>
                  {!disabled && (
                    <button
                      type="button"
                      aria-label={armed ? t('sidebar.deleteConfirm') : t('sidebar.delete')}
                      title={armed ? undefined : t('sidebar.delete')}
                      onClick={() => deleteClick(conversation.id, armed, onArm, onDelete)}
                      onBlur={armed ? () => onArm(null) : undefined}
                      onKeyDown={(event) => {
                        if (armed && event.key === 'Escape') onArm(null)
                      }}
                      className={`absolute top-1/2 right-1 flex h-6.5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-tag ${motion} ${
                        armed
                          ? 'bg-red-card px-2 text-label text-red-text'
                          : 'w-6.5 text-text-muted opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-surface-raised hover:text-text'
                      }`}
                    >
                      {armed ? t('sidebar.deleteConfirm') : <TrashIcon />}
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        </nav>
      )}
    </>
  )
}

/** The first click on a chat's trash button arms the delete, the second deletes (12.1). */
export function deleteClick(
  id: string,
  armed: boolean,
  onArm: (id: string | null) => void,
  onDelete: (id: string) => void
): void {
  onArm(armed ? null : id)
  if (armed) onDelete(id)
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
