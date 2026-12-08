import { useState, type ReactNode } from 'react'

type DismissibleMessageProps = {
  children: ReactNode
  className?: string
  role?: 'alert' | 'status'
  onDismiss?: () => void
}

export function DismissibleMessage({ children, className = '', role = 'status', onDismiss }: DismissibleMessageProps) {
  const [dismissed, setDismissed] = useState(false)
  if (dismissed) return null

  return (
    <div className={`dismissible-message ${className}`.trim()} role={role}>
      <div className="dismissible-message-content">{children}</div>
      <button type="button" className="dismissible-message-close" aria-label="Chiudi messaggio"
        onClick={() => { setDismissed(true); onDismiss?.() }}>×</button>
    </div>
  )
}
