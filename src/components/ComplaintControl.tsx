import { useEffect, useRef, useState } from 'react'
import { COMPLAINT_TITLE, KISS_BODY_MAX_LENGTH, type KissEvent, type KissMessage } from '../../shared/kiss'

type ComplaintControlProps = {
  complaints: KissEvent[]
  onDeleteComplaint: (id: string) => Promise<boolean>
  onSend: (message: KissMessage) => Promise<boolean>
  sending: boolean
  userId: string
}

export function ComplaintControl({ complaints, onDeleteComplaint, onSend, sending, userId }: ComplaintControlProps) {
  const [open, setOpen] = useState(false)
  const [inboxOpen, setInboxOpen] = useState(false)
  const [complaint, setComplaint] = useState('')
  const complaintRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (open) complaintRef.current?.focus()
  }, [open])

  return (
    <div className="header-complaint-control">
      <button type="button" className="kiss-send-button complaint-button"
        disabled={sending} aria-label="Descrivi qualcosa che vorresti cambiare"
        aria-expanded={open} title="Chiedi una modifica"
        onClick={() => { setInboxOpen(false); setOpen((current) => !current) }}>
        <span className="kiss-lips" aria-hidden="true">⚠️</span>
      </button>
      {open && (
        <form className="kiss-message-editor complaint-editor" aria-label="Richiedi una modifica"
          onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); setOpen(false) } }}
          onSubmit={async (event) => {
            event.preventDefault()
            if (sending || !complaint.trim()) return
            if (await onSend({ title: COMPLAINT_TITLE, body: complaint.trim() })) {
              setComplaint('')
              setOpen(false)
            }
          }}>
          <strong>Che cosa vorresti cambiare?</strong>
          {(userId === 'andrea' || userId === 'sofia') && <>
            <button type="button" className="complaint-inbox-button" onClick={() => setInboxOpen((current) => !current)}
              aria-label={`Richieste di modifica di Andrea e Sofia, ${complaints.length} salvate`} aria-expanded={inboxOpen}>
              Richieste{complaints.length > 0 ? ` (${complaints.length})` : ''}
            </button>
            {inboxOpen && <section className="complaint-inbox" aria-label="Richieste di modifica salvate">
              <div className="complaint-inbox-heading"><strong>Richieste di modifica</strong><button type="button" onClick={() => setInboxOpen(false)} aria-label="Chiudi le richieste">×</button></div>
              {complaints.length === 0 ? <p>Ancora nessuna richiesta.</p> : complaints.map((item) =>
                <article key={item.id}>
                  <small>{item.senderLabel} · {new Date(item.createdAt).toLocaleString('it-IT')}</small>
                  <p>{item.message?.body}</p>
                  <button type="button" onClick={() => void onDeleteComplaint(item.id)}>Rimuovi</button>
                </article>)}
            </section>}
          </>}
          <label htmlFor="complaint-message">Descrivi la modifica</label>
          <textarea ref={complaintRef} id="complaint-message" value={complaint} required
            maxLength={KISS_BODY_MAX_LENGTH} rows={4} disabled={sending}
            onChange={(event) => setComplaint(event.target.value)} />
          <small>{complaint.length} / {KISS_BODY_MAX_LENGTH}</small>
          <div className="kiss-message-actions">
            <button type="button" onClick={() => setOpen(false)}>Annulla</button>
            <button type="submit" disabled={sending || !complaint.trim()}>{sending ? 'Invio…' : 'Invia richiesta'}</button>
          </div>
        </form>
      )}
    </div>
  )
}
