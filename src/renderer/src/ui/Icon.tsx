import type { ReactNode } from 'react'

/**
 * A mockup B line icon: 16 px unless `size` says otherwise (one size class only, as Tailwind's
 * order, not the class order, decides between two), stroke 1.6, round caps and joins.
 */
export function Icon({
  children,
  className = '',
  size = 'size-4'
}: {
  children: ReactNode
  className?: string
  size?: 'size-3' | 'size-4'
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      className={`${size} flex-none fill-none stroke-current stroke-[1.6] [stroke-linecap:round] [stroke-linejoin:round] ${className}`}
    >
      {children}
    </svg>
  )
}

export function AlertIcon({ className }: { className?: string }) {
  return (
    <Icon className={className}>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 5v3.5M8 11v.01" />
    </Icon>
  )
}

/** The agent's question (mockup B `#ask`): a speech bubble. */
export function AskIcon({ className }: { className?: string }) {
  return (
    <Icon className={className}>
      <path d="M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z" />
    </Icon>
  )
}

export function BoxIcon({ className }: { className?: string }) {
  return (
    <Icon className={className}>
      <path d="M8 1.8 14 5v6l-6 3.2L2 11V5zM2 5l6 3.2L14 5M8 8.2v6" />
    </Icon>
  )
}

export function PaintIcon({ className }: { className?: string }) {
  return (
    <Icon className={className}>
      <circle cx="8" cy="8" r="5.5" />
      <circle cx="8" cy="8" r="1.8" />
    </Icon>
  )
}

export function MoveIcon({ className }: { className?: string }) {
  return (
    <Icon className={className}>
      <path d="M8 2v12M2 8h12M8 2 6.2 3.8M8 2l1.8 1.8M8 14l-1.8-1.8M8 14l1.8-1.8" />
    </Icon>
  )
}

export function CloseIcon({ className }: { className?: string }) {
  return (
    <Icon className={className}>
      <path d="M4 4l8 8M12 4l-8 8" />
    </Icon>
  )
}

export function SquareIcon({ className }: { className?: string }) {
  return (
    <Icon className={className}>
      <rect x="4" y="4" width="8" height="8" rx="1.5" />
    </Icon>
  )
}

export function CheckIcon({ className, size }: { className?: string; size?: 'size-3' | 'size-4' }) {
  return (
    <Icon className={className} size={size}>
      <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
    </Icon>
  )
}

/** The subscription limit (mockup B `#limit`): a clock. */
export function ClockIcon({ className }: { className?: string }) {
  return (
    <Icon className={className}>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 4.5V8l2.5 1.5" />
    </Icon>
  )
}

export function DownloadIcon({ className }: { className?: string }) {
  return (
    <Icon className={className}>
      <path d="M8 2.5v7.5M5 7l3 3 3-3M3 11.5v1.5h10v-1.5" />
    </Icon>
  )
}

/** Opens a menu (9.1): a small arrow pointing down. */
export function ChevronDownIcon({ className }: { className?: string }) {
  return (
    <Icon className={className} size="size-3">
      <path d="M4 6l4 4 4-4" />
    </Icon>
  )
}

/** Roll the scene back (10.2): an arrow turning back to the left. */
export function UndoIcon({ className }: { className?: string }) {
  return (
    <Icon className={className}>
      <path d="M5.5 3.5 3 6l2.5 2.5M3 6h6.5a3.5 3.5 0 0 1 0 7H6" />
    </Icon>
  )
}

/** Delete a chat (12.1): a bin with a lid. */
export function TrashIcon({ className }: { className?: string }) {
  return (
    <Icon className={className}>
      <path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5" />
    </Icon>
  )
}
