import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import type { MemoryEvent, EventAction, EventUserId } from '../../shared/events'
import type { Photo } from '../types/photo'
import type { UnplacedPhoto } from '../utils/importPhotos'
import { USERS } from '../data/mapConfig'
import { readCloudAccessKey } from '../utils/cloudCredentials'
import { PhotoImportDialog } from './PhotoImportDialog'
import { ZoomableImage } from './ZoomableImage'
import type { PhotoImportInput } from '../utils/importPhotos'
import { compareMemoryTimes } from '../utils/memoryTime'
import { videoPreviewSrc } from '../utils/videoPreview'
import './EventsPanel.css'

type Memory = Photo | UnplacedPhoto

export function EventsPanel({ userId, photos, onClose, onImportMemories }: {
  userId: string | null
  photos: Memory[]
  onClose: () => void
  onImportMemories: (files: PhotoImportInput[]) => Promise<string[]>
}) {
  const [events, setEvents] = useState<MemoryEvent[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [editing, setEditing] = useState<MemoryEvent | 'new' | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const actor = userId === 'andrea' || userId === 'sofia' ? userId : null

  const refresh = useCallback(async () => {
    const key = readCloudAccessKey()
    if (!key) { setError('Connettiti al cloud nelle impostazioni per usare gli eventi.'); return }
    try {
      const response = await fetch('/api/events', { headers: { Authorization: `Bearer ${key}` }, cache: 'no-store' })
      if (!response.ok) throw new Error('Impossibile caricare gli eventi.')
      const payload = await response.json() as { events: MemoryEvent[] }
      setEvents(payload.events)
      setError(null)
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Impossibile caricare gli eventi.') }
  }, [])

  useEffect(() => {
    const initial = window.setTimeout(() => { void refresh() }, 0)
    const interval = window.setInterval(() => { if (document.visibilityState === 'visible') void refresh() }, 15_000)
    return () => { clearTimeout(initial); clearInterval(interval) }
  }, [refresh])

  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = previousOverflow }
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape' && !editing) onClose() }
    window.addEventListener('keydown', onKeyDown)
    return () => { window.removeEventListener('keydown', onKeyDown) }
  }, [editing, onClose])

  useEffect(() => {
    const list = listRef.current
    if (!list || !events.length) return
    const update = () => {
      const center = list.getBoundingClientRect().top + list.clientHeight / 2
      const cards = Array.from(list.querySelectorAll<HTMLElement>('[data-event-id]'))
      const nearest = cards.reduce<{ id: string; distance: number } | null>((best, card) => {
        const rect = card.getBoundingClientRect()
        const distance = Math.abs(rect.top + rect.height / 2 - center)
        return !best || distance < best.distance ? { id: card.dataset.eventId!, distance } : best
      }, null)
      setActiveId(nearest?.id ?? null)
    }
    update()
    list.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => { list.removeEventListener('scroll', update); window.removeEventListener('resize', update) }
  }, [events])

  const change = async (action: EventAction) => {
    const key = readCloudAccessKey()
    if (!key) { setError('Connettiti al cloud nelle impostazioni per usare gli eventi.'); return false }
    setBusy(true)
    setError(null)
    try {
      const response = await fetch('/api/events', {
        method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(action),
      })
      const payload = await response.json() as { event?: MemoryEvent; error?: string }
      if (!response.ok || !payload.event) throw new Error(payload.error || 'Impossibile salvare l’evento.')
      setEvents((current) => [payload.event!, ...current.filter((event) => event.id !== payload.event!.id)]
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)))
      return true
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Impossibile salvare l’evento.')
      return false
    } finally { setBusy(false) }
  }

  const photoById = new Map(photos.map((photo) => [photo.id, photo]))
  return createPortal(<div className="events-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !editing) onClose() }}><section className="events-panel" role="dialog" aria-modal="true" aria-label="Eventi">
    <header className="events-header">
      <h2>Eventi</h2>
      <button type="button" className="events-close" onClick={onClose} aria-label="Chiudi eventi">×</button>
    </header>
    <div className="events-toolbar"><button type="button" onClick={() => setEditing('new')} disabled={!actor}>+ Nuovo evento</button></div>
    {error && <p className="events-error" role="alert">{error}</p>}
    <div className="events-list" ref={listRef}>
      {events.length === 0 && <div className="events-empty">Nessun evento</div>}
      {events.map((event) => {
        const memories = event.photoIds.map((id) => photoById.get(id)).filter((photo): photo is Memory => Boolean(photo))
        return <EventCard key={event.id} event={event} memories={memories} active={activeId === event.id}
          actor={actor} busy={busy} onChange={change} onEdit={() => setEditing(event)} />
      })}
    </div>
    {editing && actor && <EventEditor event={editing === 'new' ? null : editing} photos={photos} busy={busy} onImportMemories={onImportMemories}
      onClose={() => setEditing(null)} onSave={async (values) => {
        const action: EventAction = { action: editing === 'new' ? 'create' : 'update', id: editing === 'new' ? `event_${crypto.randomUUID()}` : editing.id, userId: actor, ...values }
        if (await change(action)) setEditing(null)
      }} />}
  </section></div>, document.body)
}

function EventCard({ event, memories, active, actor, busy, onChange, onEdit }: {
  event: MemoryEvent; memories: Memory[]; active: boolean; actor: EventUserId | null; busy: boolean
  onChange: (action: EventAction) => Promise<boolean>; onEdit: () => void
}) {
  const [comment, setComment] = useState('')
  const [selectedPhotoIndex, setSelectedPhotoIndex] = useState<number | null>(null)
  const selectedPhoto = selectedPhotoIndex === null ? null : memories[selectedPhotoIndex]
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!actor || !comment.trim()) return
    if (await onChange({ action: 'comment', id: event.id, userId: actor, body: comment.trim() })) setComment('')
  }
  return <article className={`event-card ${active ? 'is-in-scope' : ''}`} data-event-id={event.id} tabIndex={0}>
    <div className="event-card-top"><div><time dateTime={event.date}>{new Date(`${event.date}T12:00:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })}</time><h3>{event.title}</h3>{event.cancelledAt && <span className="event-cancelled-badge">Evento annullato</span>}{event.description && <p>{event.description}</p>}</div><div className="event-card-actions">{!event.cancelledAt && <button type="button" className="secondary" disabled={!actor || busy} onClick={onEdit}>Modifica</button>}<button type="button" className="secondary" disabled={!actor || busy} onClick={() => {
      if (event.cancelledAt) void onChange({ action: 'restore', id: event.id, userId: actor! })
      else if (window.confirm(`Annullare l’evento “${event.title}”? Potrai ripristinarlo.`)) void onChange({ action: 'cancel', id: event.id, userId: actor! })
    }}>{event.cancelledAt ? 'Ripristina' : 'Annulla evento'}</button></div></div>
    <div className="event-photo-pile" aria-label={`${memories.length} ricordi`}>
      {memories.length ? memories.map((photo, index) => <button type="button" className="event-photo" key={photo.id} style={{ '--index': index, '--count': memories.length } as CSSProperties} aria-label={`Apri ${photo.title || `ricordo ${index + 1}`}`} onClick={() => setSelectedPhotoIndex(index)}>
        {photo.mediaType === 'video' ? <video src={videoPreviewSrc(photo.src)} muted playsInline preload="metadata" /> : <img src={photo.src} alt={photo.title || `Ricordo ${index + 1}`} loading="lazy" />}
      </button>) : <div className="event-no-photos">{event.photoIds.length ? 'Sincronizzazione dei ricordi in corso…' : 'Aggiungi ricordi a questo evento'}</div>}
    </div>
    <div className="event-reviews">
      {USERS.map((user) => { const rating = event.ratings[user.id as EventUserId]; return <div className="event-review" key={user.id}><div className="event-review-heading"><strong>{user.label}</strong><span className="event-score">{rating ?? '—'}<small>/10</small></span></div><div className="event-score-steps" aria-label={`Valutazione di ${user.label}: ${rating ?? 'nessun voto'} su 10`}>
        {Array.from({ length: 10 }, (_, index) => index + 1).map((value) => <button key={value} type="button" disabled={busy || !!event.cancelledAt || actor !== user.id} className={value <= (rating ?? 0) ? 'selected' : ''} aria-label={`${value} su 10 per ${user.label}`} aria-pressed={value === rating} onClick={() => actor && void onChange({ action: 'rate', id: event.id, userId: actor, rating: value })}>{value}</button>)}
      </div></div> })}
    </div>
    <div className="event-comments"><strong>Commenti</strong>{event.comments.map((item) => <p key={item.id}><b>{USERS.find((user) => user.id === item.userId)?.label ?? item.userId}</b> {item.body}</p>)}
      {!event.cancelledAt && <form onSubmit={submit}><input aria-label={`Commenta ${event.title}`} placeholder="Scrivi un commento" maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} /><button type="submit" disabled={busy || !comment.trim() || !actor}>Invia</button></form>}
    </div>
    {selectedPhoto && createPortal(<div className="event-memory-backdrop" role="presentation" onMouseDown={() => setSelectedPhotoIndex(null)}><div className="event-memory-viewer" role="dialog" aria-modal="true" aria-label={selectedPhoto.title || 'Ricordo dell’evento'} onMouseDown={(e) => e.stopPropagation()}>
      <button type="button" className="event-memory-close" onClick={() => setSelectedPhotoIndex(null)} aria-label="Chiudi ricordo">×</button>
      {selectedPhoto.mediaType === 'video' ? <video src={selectedPhoto.src} controls autoPlay playsInline /> : <ZoomableImage key={selectedPhoto.id} src={selectedPhoto.src} alt={selectedPhoto.title || 'Ricordo dell’evento'} />}
      <div className="event-memory-caption"><button type="button" disabled={selectedPhotoIndex === 0} onClick={() => setSelectedPhotoIndex((index) => index === null ? null : index - 1)} aria-label="Ricordo precedente">‹</button>{(selectedPhoto.title || selectedPhoto.description) && <span>{selectedPhoto.title && <strong>{selectedPhoto.title}</strong>}{selectedPhoto.description && <small>{selectedPhoto.description}</small>}</span>}<button type="button" disabled={selectedPhotoIndex === memories.length - 1} onClick={() => setSelectedPhotoIndex((index) => index === null ? null : index + 1)} aria-label="Ricordo successivo">›</button></div>
    </div></div>, document.body)}
  </article>
}

function EventEditor({ event, photos, busy, onClose, onSave, onImportMemories }: {
  event: MemoryEvent | null; photos: Memory[]; busy: boolean; onClose: () => void
  onImportMemories: (files: PhotoImportInput[]) => Promise<string[]>
  onSave: (values: Pick<MemoryEvent, 'title' | 'date' | 'description' | 'photoIds'>) => Promise<void>
}) {
  const [title, setTitle] = useState(event?.title ?? '')
  const [date, setDate] = useState(event?.date ?? new Date().toISOString().slice(0, 10))
  const [description, setDescription] = useState(event?.description ?? '')
  const [selected, setSelected] = useState(() => new Set(event?.photoIds ?? []))
  const [pendingFiles, setPendingFiles] = useState<File[] | null>(null)
  const [cameraCapture, setCameraCapture] = useState(false)
  const [importing, setImporting] = useState(false)
  return createPortal(<div className="event-editor-backdrop" role="presentation" onMouseDown={importing ? undefined : onClose}><form className="event-editor" role="dialog" aria-modal="true" aria-label={event ? 'Modifica evento' : 'Nuovo evento'} onMouseDown={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); void onSave({ title, date, description, photoIds: [...selected] }) }}>
    <h3>{event ? 'Modifica evento' : 'Nuovo evento'}</h3><label>Titolo<input required maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} /></label><label>Data<input required type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label><label>Descrizione<textarea maxLength={1000} rows={3} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
    <div className="event-memories-heading"><strong>Ricordi dell’evento</strong><div className="event-upload-actions"><label className="event-upload-button">Scatta foto<input type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const file = e.target.files?.[0]; if (file) { setCameraCapture(true); setPendingFiles([file]) } e.target.value = '' }} /></label><label className="event-upload-button">+ Aggiungi foto o video<input type="file" accept="image/*,video/*" multiple hidden onChange={(e) => { const files = Array.from(e.target.files ?? []); if (files.length) { setCameraCapture(false); setPendingFiles(files) } e.target.value = '' }} /></label></div></div>
    <div className="event-photo-picker">{[...photos].sort((a, b) => compareMemoryTimes(a.takenAt, b.takenAt) || a.id.localeCompare(b.id)).map((photo) => <label key={photo.id}><input type="checkbox" aria-label={photo.title || `Seleziona ricordo ${photo.id}`} checked={selected.has(photo.id)} onChange={(e) => setSelected((current) => { const next = new Set(current); if (e.target.checked) next.add(photo.id); else next.delete(photo.id); return next })} />{photo.mediaType === 'video' ? <video src={videoPreviewSrc(photo.src)} muted playsInline preload="metadata" /> : <img src={photo.src} alt="" loading="lazy" />}{photo.title && <span>{photo.title}</span>}</label>)}</div>
    {importing && <p role="status">Aggiunta dei ricordi in corso…</p>}
    <div className="event-editor-actions"><button type="button" className="secondary" onClick={onClose} disabled={importing}>Annulla</button><button disabled={busy || importing || selected.size > 200} type="submit">{busy ? 'Salvataggio…' : 'Salva evento'}</button></div>
  </form>{pendingFiles && <PhotoImportDialog files={pendingFiles} cameraCapture={cameraCapture} favoritePlaces={[]} onCancel={() => setPendingFiles(null)} onImport={(imports) => {
    setPendingFiles(null)
    setImporting(true)
    void onImportMemories(imports).then((ids) => setSelected((current) => new Set([...current, ...ids]))).finally(() => setImporting(false))
  }} />}</div>, document.body)
}
