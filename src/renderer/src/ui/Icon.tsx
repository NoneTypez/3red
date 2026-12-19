import type { ReactNode } from 'react'

/** A mockup B line icon: 16 px, stroke 1.6, round caps and joins. */
export function Icon({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      className={`size-4 flex-none fill-none stroke-current stroke-[1.6] [stroke-linecap:round] [stroke-linejoin:round] ${className}`}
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

export function SquareIcon({ className }: { className?: string }) {
  return (
    <Icon className={className}>
      <rect x="4" y="4" width="8" height="8" rx="1.5" />
    </Icon>
  )
}

export function CheckIcon({ className }: { className?: string }) {
  return (
    <Icon className={className}>
      <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
    </Icon>
  )
}
