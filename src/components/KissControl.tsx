import type { ConfiguredUser } from '../data/mapConfig'
import { useEffect, useRef, useState } from 'react'
import { DEFAULT_KISS_BODY, DEFAULT_KISS_TITLE, DEFAULT_TONGUE_TITLE, KISS_BODY_MAX_LENGTH, type KissMessage } from '../../shared/kiss'
import type { KissToast } from '../hooks/useKisses'
import { UserAvatar } from './UserAvatar'
import { DismissibleMessage } from './DismissibleMessage'

type KissControlProps = {
  user: ConfiguredUser
  onSend: (message?: KissMessage) => Promise<boolean>
  receiver: ConfiguredUser
  sending: boolean
  toast: KissToast | null
}

const affectionButtons = [
  { kind: 'kiss', emoji: '\u{1F48B}', title: DEFAULT_KISS_TITLE },
  { kind: 'tongue', emoji: '\u{1F445}', title: DEFAULT_TONGUE_TITLE },
  { kind: 'angry', emoji: '\u{1F621}', title: '\u{1F621}\u{1F621}\u{1F621}' },
  { kind: 'sad', emoji: '\u{1F62D}', title: '\u{1F62D}\u{1F62D}\u{1F62D}' },
  { kind: 'pleading', emoji: '\u{1F97A}', title: '\u{1F97A}\u{1F97A}\u{1F97A}' },
] as const
type AffectionKind = typeof affectionButtons[number]['kind']

export function KissControl({
  user,
  onSend,
  receiver,
  sending,
  toast,
}: KissControlProps) {
  const [editing, setEditing] = useState<AffectionKind | null>(null)
  const [ringOpen, setRingOpen] = useState(false)
  const [body, setBody] = useState(DEFAULT_KISS_BODY)
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const suppressClick = useRef(false)
  const pointerStart = useRef<{ x: number; y: number } | null>(null)
  const buttonRefs = useRef<Partial<Record<AffectionKind, HTMLButtonElement | null>>>({})
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  const cancelHold = () => {
    if (holdTimer.current !== null) clearTimeout(holdTimer.current)
    holdTimer.current = null
  }
  const closeEditor = () => {
    setEditing(null)
    if (editing) buttonRefs.current[editing]?.focus()
  }
  const openEditor = (kind: AffectionKind) => {
    setBody(kind === 'kiss' || kind === 'tongue' ? DEFAULT_KISS_BODY : '')
    setEditing(kind)
  }
  useEffect(() => {
    if (editing) bodyRef.current?.focus()
  }, [editing])
  useEffect(() => () => {
    if (holdTimer.current !== null) clearTimeout(holdTimer.current)
  }, [])

  return (
    <div className={`kiss-control${editing ? ' is-editing' : ''}`}>
      {toast && (
        <DismissibleMessage key={`${toast.kind}:${toast.message}`} className={`kiss-toast is-${toast.kind}`}
          role={toast.kind === 'error' ? 'alert' : 'status'}>{toast.message}</DismissibleMessage>
      )}

      <div className="kiss-control-buttons">
        <button type="button" className="emotion-avatar-button"
          aria-label={ringOpen ? 'Chiudi le emozioni' : 'Apri le emozioni'}
          aria-expanded={ringOpen} aria-controls="emotion-ring"
          onClick={() => { setRingOpen((open) => !open); setEditing(null) }}>
          <UserAvatar user={user} />
        </button>
        {editing && (
          <form className="kiss-message-editor" aria-label="Scrivi una notifica"
            onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); closeEditor() } }}
            onSubmit={async (event) => {
              event.preventDefault()
              if (sending) return
              const emotion = affectionButtons.find((button) => button.kind === editing)
              if (!emotion) return
              if (await onSend({ title: emotion.title, body: body.trim() })) {
                closeEditor()
                setRingOpen(false)
              }
            }}>
            <strong>{editing === 'tongue' ? 'Una linguaccia' : editing === 'kiss' ? 'Un bacio' : editing === 'angry' ? 'Un messaggio arrabbiato' : editing === 'sad' ? 'Un messaggio triste' : 'Un messaggio tenero'} per {receiver.label}</strong>
            <span>Titolo della notifica</span>
            <strong className="kiss-emoji-title">{affectionButtons.find((button) => button.kind === editing)?.title}</strong>
            <label htmlFor="kiss-message-body">Descrizione (facoltativa)</label>
            <textarea ref={bodyRef} id="kiss-message-body" value={body} maxLength={KISS_BODY_MAX_LENGTH} rows={3}
              disabled={sending} onChange={(event) => setBody(event.target.value)} />
            <small>{body.length} / {KISS_BODY_MAX_LENGTH}</small>
            <div className="kiss-message-actions">
              <button type="button" onClick={closeEditor}>Annulla</button>
              <button type="submit" disabled={sending}>{sending ? 'Invio…' : 'Invia messaggio'}</button>
            </div>
          </form>
        )}
        <div id="emotion-ring" className={`emotion-ring${ringOpen ? ' is-open' : ''}`} role="group"
          aria-label="Scegli un’emozione" aria-hidden={!ringOpen} inert={!ringOpen}>
        {affectionButtons.map((affection) => <button
          key={affection.kind}
          ref={(element) => { buttonRefs.current[affection.kind] = element }}
          type="button"
          className="kiss-send-button"
          disabled={sending}
          onPointerDown={(event) => {
            if (!event.isPrimary || event.button !== 0) return
            cancelHold()
            suppressClick.current = false
            pointerStart.current = { x: event.clientX, y: event.clientY }
            event.currentTarget.setPointerCapture(event.pointerId)
            holdTimer.current = setTimeout(() => {
              suppressClick.current = true
              openEditor(affection.kind)
            }, 500)
          }}
          onPointerMove={(event) => {
            const start = pointerStart.current
            if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 12) {
              cancelHold()
              suppressClick.current = true
            }
          }}
          onPointerUp={() => { cancelHold(); pointerStart.current = null }}
          onPointerCancel={() => { cancelHold(); pointerStart.current = null; suppressClick.current = true }}
          onLostPointerCapture={cancelHold}
          onContextMenu={(event) => event.preventDefault()}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') suppressClick.current = false
          }}
          onClick={() => {
            if (suppressClick.current) { suppressClick.current = false; return }
            if (affection.kind === 'angry' || affection.kind === 'sad' || affection.kind === 'pleading') openEditor(affection.kind)
            else {
              setRingOpen(false)
              void onSend({ title: affection.title, body: DEFAULT_KISS_BODY })
            }
          }}
          aria-label={affection.kind === 'angry' || affection.kind === 'sad' || affection.kind === 'pleading' ? `Scrivi un messaggio ${affection.kind === 'angry' ? 'arrabbiato' : affection.kind === 'sad' ? 'triste' : 'tenero'} a ${receiver.label}` : `Invia ${affection.kind === 'tongue' ? 'una linguaccia' : 'un bacio'} a ${receiver.label}. Tieni premuto per modificare il messaggio.`}
          aria-expanded={editing === affection.kind}
          title={affection.kind === 'angry' || affection.kind === 'sad' || affection.kind === 'pleading' ? 'Scrivi titolo e messaggio' : `Tocca per inviare ${affection.kind === 'tongue' ? 'una linguaccia' : 'un bacio'}. Tieni premuto per modificare il messaggio.`}
        >
          <span className="kiss-lips" aria-hidden="true">{affection.emoji}</span>
          <span className="kiss-send-copy">
            <small>{sending ? 'Invio…' : 'Invia a'}</small>
            <strong>{receiver.label}</strong>
          </span>
        </button>)}
        </div>

      </div>
    </div>
  )
}

