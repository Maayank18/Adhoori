import type { ReactNode } from 'react'

type Props = {
  label: ReactNode
  onClick?: () => void
  disabled?: boolean
  busy?: boolean
  type?: 'button' | 'submit'
  className?: string
}

export function TicketButton({
  label,
  onClick,
  disabled = false,
  busy = false,
  type = 'button',
  className = '',
}: Props) {
  return (
    <button
      type={type}
      className={`ticket-btn ${className}`}
      disabled={disabled || busy}
      onClick={onClick}
    >
      {busy ? '…' : label}
    </button>
  )
}
