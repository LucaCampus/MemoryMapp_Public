import { useEffect } from 'react'
import { createPortal } from 'react-dom'

type DeleteMemoryDialogProps = {
  memoryTitle: string
  onCancel: () => void
  onConfirm: () => void
}

export function DeleteMemoryDialog({
  memoryTitle,
  onCancel,
  onConfirm,
}: DeleteMemoryDialogProps) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopImmediatePropagation()
        onCancel()
        return
      }

      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.stopImmediatePropagation()
      }
    }

    window.addEventListener('keydown', handleKeyDown, { capture: true })
    return () => window.removeEventListener('keydown', handleKeyDown, { capture: true })
  }, [onCancel])

  return createPortal(
    <div
      className="dialog-backdrop delete-confirm-backdrop"
      role="presentation"
      onClick={(event) => {
        event.stopPropagation()
        if (event.target === event.currentTarget) onCancel()
      }}
    >
      <section
        aria-describedby="delete-memory-description"
        aria-labelledby="delete-memory-title"
        aria-modal="true"
        className="favorite-dialog delete-confirm-dialog"
        role="alertdialog"
        onClick={(event) => event.stopPropagation()}
      >
        <button type="button" className="dialog-close" aria-label="Chiudi messaggio" onClick={onCancel}>×</button>
        <p className="eyebrow">Elimina ricordo</p>
        <h2 id="delete-memory-title">Sei sicuro?</h2>
        <p id="delete-memory-description">
          <strong>{memoryTitle || 'Questo ricordo'}</strong> verrà eliminato definitivamente. Questa azione
          non può essere annullata.
        </p>
        <div className="dialog-actions">
          <button type="button" className="secondary" autoFocus onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="danger" onClick={onConfirm}>
            Elimina definitivamente
          </button>
        </div>
      </section>
    </div>,
    document.body,
  )
}
