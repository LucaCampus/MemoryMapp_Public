import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { emptyDates, type DateActivity, type DateProposal, type DatesAction, type DatesDocument } from '../../shared/dates'
import { USERS, type ConfiguredUser } from '../data/mapConfig'
import { datesRequest, dateTimeLabel, durationLabel, localSlot, prepareDateImage } from '../utils/datePlanner'
import './DatePlanner.css'
import { useKisses } from '../hooks/useKisses'
import { readDeviceId } from '../hooks/usePresence'
import { datePlaceSearchUrl } from '../../shared/dateLocation'
import { searchDateImages, type OnlineDateImage } from '../utils/dateImageSearch'
import { DismissibleMessage } from './DismissibleMessage'
import { calendarFile, googleCalendarUrl } from '../utils/dateCalendar'

type Props = { user: ConfiguredUser; onClose: () => void }
type Tab = 'inbox' | 'library' | 'sent'
const tabs: Tab[] = ['inbox', 'library', 'sent']
const message = (error: unknown) => error instanceof Error ? error.message : 'Si è verificato un problema. Riprova.'
const proposalFromHash = () => {
  try { return decodeURIComponent(window.location.hash.split('/')[1] || '') } catch { return '' }
}

export default function DatePlanner({ user, onClose }: Props) {
  const partner = USERS.find((p) => p.id !== user.id)!
  const [deviceId] = useState(readDeviceId)
  const alerts = useKisses({ activeUser: user, receiver: partner, deviceId, pollKisses: false })
  const [document, setDocument] = useState<DatesDocument>(emptyDates)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [tab, setTab] = useState<Tab>('inbox')
  const [editor, setEditor] = useState<DateActivity | 'new' | null>(null)
  const [selection, setSelection] = useState<string[]>([])
  const [compose, setCompose] = useState(false)
  const [composeId, setComposeId] = useState('')
  const [openedId, setOpenedId] = useState(proposalFromHash)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [flipped, setFlipped] = useState<string[]>([])
  const [counter, setCounter] = useState(false)
  const [deleteProposal, setDeleteProposal] = useState<DateProposal | null>(null)
  const [slot, setSlot] = useState('')
  const reducedMotion = useReducedMotion()
  const inFlight = useRef(false)
  const generation = useRef(0)
  const mounted = useRef(true)
  const revealRef = useRef<HTMLElement>(null)
  const sectionSwipe = useRef<{ x: number; y: number; fromSentCard: boolean } | null>(null)
  const suppressSectionClick = useRef(false)
  const refresh = useCallback(async (quiet = false) => {
    if (inFlight.current) return
    const requestGeneration = ++generation.current
    try {
      const result = await datesRequest(user.id)
      if (!mounted.current || requestGeneration !== generation.current || inFlight.current) return
      setDocument(result.document)
      setError('')
    } catch (e) {
      if (mounted.current && !quiet) setError(message(e))
    } finally { if (mounted.current) setLoading(false) }
  }, [user.id])

  useEffect(() => {
    mounted.current = true
    const initial = window.setTimeout(() => void refresh(), 0)
    const visible = () => { if (window.document.visibilityState === 'visible') void refresh(true) }
    const push = (event: MessageEvent) => { if (event.data?.type === 'date-updated') visible() }
    const hash = () => {
      setOpenedId(proposalFromHash())
      setExpandedId(null); setCounter(false); setFlipped([])
    }
    const timer = window.setInterval(visible, 20_000)
    window.addEventListener('online', visible)
    window.addEventListener('hashchange', hash)
    window.document.addEventListener('visibilitychange', visible)
    navigator.serviceWorker?.addEventListener('message', push)
    return () => {
      mounted.current = false
      window.clearTimeout(initial); window.clearInterval(timer)
      window.removeEventListener('online', visible); window.removeEventListener('hashchange', hash)
      window.document.removeEventListener('visibilitychange', visible)
      navigator.serviceWorker?.removeEventListener('message', push)
    }
  }, [refresh])

  async function act(action: DatesAction): Promise<boolean> {
    if (inFlight.current) return false
    inFlight.current = true; generation.current += 1
    setBusy(true); setError(''); setNotice('')
    try {
      const result = await datesRequest(user.id, action)
      if (!mounted.current) return false
      setDocument(result.document)
      setNotice(['propose', 'choose', 'counter', 'accept', 'complete'].includes(action.type)
        ? result.notificationSent ? 'Salvato; notifica inviata' : 'Salvato; notifica non inviata'
        : 'Salvato')
      return true
    } catch (e) {
      if (mounted.current) setError(message(e))
      return false
    } finally {
      inFlight.current = false
      if (mounted.current) setBusy(false)
    }
  }

  const opened = document.proposals.find((p) => p.id === openedId)
  const visibleProposalId = opened?.id
  useEffect(() => { if (visibleProposalId) revealRef.current?.focus() }, [visibleProposalId])
  const expanded = opened?.activities.find((a) => a.id === (opened.selectedId || expandedId))
  const received = document.proposals.filter((p) => p.receiverId === user.id)
  const sent = document.proposals.filter((p) => p.senderId === user.id)
  const visibleProposals = tab === 'inbox' ? received : sent
  const pendingProposals = visibleProposals.filter((p) => p.status === 'choosing' || p.status === 'scheduling')
  const confirmedProposals = visibleProposals.filter((p) => p.status === 'confirmed')
  const completedProposals = visibleProposals.filter((p) => p.status === 'completed')
  const mine = document.activities.filter((a) => a.ownerId === user.id)
  const awaiting = (p: DateProposal) => p.status === 'choosing' ? p.receiverId === user.id
    : p.status === 'scheduling' && p.offeredBy !== user.id
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone

  function openProposal(p: DateProposal) {
    setOpenedId(p.id); setExpandedId(null); setFlipped([]); setCounter(false)
    window.history.replaceState(null, '', `#dates/${p.id}`)
  }
  function closeProposal() {
    setOpenedId(''); setExpandedId(null); setCounter(false)
    window.history.replaceState(null, '', '#dates')
  }
  function validSlot(): string | null {
    const parsed = new Date(slot)
    if (!slot || !Number.isFinite(parsed.getTime()) || parsed.getTime() <= Date.now()) {
      setError('Scegli una data e un orario futuri.'); return null
    }
    return parsed.toISOString()
  }
  function downloadCalendar(activity: DateActivity, proposal: DateProposal) {
    const file = new Blob([calendarFile(activity, proposal, window.location.origin + window.location.pathname)], { type: 'text/calendar;charset=utf-8' })
    const href = URL.createObjectURL(file)
    const link = window.document.createElement('a')
    link.href = href; link.download = `appuntamento-${proposal.id}.ics`
    window.document.body.append(link); link.click(); link.remove()
    window.setTimeout(() => URL.revokeObjectURL(href), 60_000)
  }
  function proposalRows(proposals: DateProposal[]) {
    return <div className="dates-proposals">{proposals.map((p) => <SentProposalRow key={p.id} sent={tab === 'sent'} onOpen={() => openProposal(p)} onDelete={() => setDeleteProposal(p)} onSwipeRight={() => setTab('library')}>
      <div className="dates-mini-cards" aria-hidden="true"><img src="/icon-192.png" alt="" /></div>
      <div><span className={`dates-status ${p.status === 'confirmed' || p.status === 'completed' ? 'is-confirmed' : ''}`}>{p.status === 'completed' ? 'Completato' : p.status === 'confirmed' ? 'Confermato' : awaiting(p) ? 'Tocca a te' : 'In attesa'}</span>
        <h3>{p.selectedId ? p.activities.find((a) => a.id === p.selectedId)?.title : `${p.activities.length} ${p.activities.length === 1 ? 'idea' : 'idee'} per te`}</h3>
        <p>{p.status === 'confirmed' || p.status === 'completed' ? dateTimeLabel(p.slot, p.timeZone) : p.receiverId === user.id ? `Da ${partner.label}` : `Per ${partner.label}`}</p>
      </div><span className="dates-arrow">↗</span>
    </SentProposalRow>)}</div>
  }

  return <main className="date-planner" aria-label="Appuntamenti">
    <header className="dates-header">
      <button className="dates-back" onClick={onClose} disabled={busy} aria-label="Torna alla mappa">← <span>Mappa</span></button>
      <div className="dates-header-title"><strong>MemoryMapp</strong><span>Appuntamenti</span></div>
      <span className="dates-person">{user.label}</span>
    </header>
      <nav className="dates-tabs" aria-label="Sezioni degli appuntamenti">
        <button disabled={busy} aria-current={tab === 'inbox' ? 'page' : undefined} onClick={() => { closeProposal(); setTab('inbox') }}>Ricevuti <span>{received.filter(awaiting).length || ''}</span></button>
        <button disabled={busy} aria-current={tab === 'library' ? 'page' : undefined} onClick={() => { closeProposal(); setTab('library') }}>Idee</button>
        <button disabled={busy} aria-current={tab === 'sent' ? 'page' : undefined} onClick={() => { closeProposal(); setTab('sent') }}>Inviati</button>
      </nav>
    <div className="dates-body" hidden={!!opened} inert={!!opened} aria-hidden={!!opened}
      onTouchStart={(event) => { if (event.touches.length !== 1) return; const touch = event.touches[0]; sectionSwipe.current = { x: touch.clientX, y: touch.clientY, fromSentCard: tab === 'sent' && !!(event.target as Element).closest('.dates-proposal-row') } }}
      onTouchEnd={(event) => { const start = sectionSwipe.current; sectionSwipe.current = null; if (!start || busy || opened || event.changedTouches.length !== 1) return; const touch = event.changedTouches[0]; const dx = touch.clientX - start.x; const dy = touch.clientY - start.y; if (start.fromSentCard || Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return; suppressSectionClick.current = true; window.setTimeout(() => { suppressSectionClick.current = false }, 350); setTab((current) => tabs[Math.max(0, Math.min(tabs.length - 1, tabs.indexOf(current) + (dx < 0 ? 1 : -1)))]) }}
      onTouchCancel={() => { sectionSwipe.current = null }}
      onClickCapture={(event) => { if (suppressSectionClick.current) { event.preventDefault(); event.stopPropagation(); suppressSectionClick.current = false } }}>
      <details className="dates-alert-settings">
        <summary>Notifiche{alerts.alertStatus === 'enabled' ? ' / Attive' : ''}</summary>
        {alerts.alertStatus === 'enabled' ? null
          : alerts.alertStatus === 'install-required' ? <p>Aggiungi MemoryMapp alla schermata Home per attivare le notifiche.</p>
          : alerts.alertStatus === 'unsupported' ? <p>Le notifiche non sono disponibili in questo browser.</p>
          : <>{alerts.alertStatus === 'denied' && <p>Consenti le notifiche nelle impostazioni del dispositivo, poi riprova.</p>}<button className="dates-text-button" disabled={alerts.alertStatus === 'checking'} onClick={() => void alerts.enableAlerts()}>{alerts.alertStatus === 'checking' ? 'Verifica...' : 'Attiva notifiche'}</button></>}
        {alerts.toast?.kind === 'error' && <DismissibleMessage key={alerts.toast.message} role="alert">Impossibile attivare le notifiche. Riprova.</DismissibleMessage>}
      </details>
      {error && <DismissibleMessage key={error} className="dates-alert" role="alert" onDismiss={() => setError('')}>{error} <button onClick={() => void refresh()} disabled={busy}>Aggiorna</button></DismissibleMessage>}
      {notice && <DismissibleMessage key={notice} className="dates-notice" onDismiss={() => setNotice('')}>{notice}</DismissibleMessage>}
      {!loading && openedId && !opened && <DismissibleMessage key={openedId} className="dates-alert">Invito non disponibile per questo profilo.</DismissibleMessage>}
      {loading ? <p className="dates-empty" role="status">Caricamento...</p> : <>
        {tab === 'library' ? <>
          <div className="dates-section-heading"><p className="dates-muted">Seleziona fino a 6 idee</p>
            <button className="dates-primary" onClick={() => setEditor('new')}>+ Aggiungi idea</button></div>
          {mine.length === 0 && <div className="dates-empty"><h3>Ancora nessuna idea</h3><p>Aggiungi un’attività per iniziare.</p></div>}
          <div className="dates-library-grid">{mine.map((a) => <article key={a.id} className={`dates-library-card ${selection.includes(a.id) ? 'is-selected' : ''}`}>
            <button className="dates-select-card" aria-pressed={selection.includes(a.id)} onClick={() => setSelection((list) => list.includes(a.id) ? list.filter((id) => id !== a.id) : list.length < 6 ? [...list, a.id] : list)}>
              <img src={a.image} alt="" /><span className="dates-checkbox">{selection.includes(a.id) ? '✓' : '+'}</span><h3>{a.title}</h3>
            </button>
            <p><ActivityLocation activity={a} /> · {durationLabel(a.durationMinutes)}</p>
            <ImageCredit activity={a} />
            <button className="dates-text-button" onClick={() => setEditor(a)}>Modifica</button>
          </article>)}</div>
          {selection.length > 0 && <div className="dates-compose-bar"><span>{selection.length} selezionate</span><button className="dates-primary" onClick={() => { setCompose(true); setComposeId(crypto.randomUUID()); setSlot('') }}>Invita {partner.label} →</button></div>}
        </> : <>
          {visibleProposals.length === 0 && <div className="dates-empty"><h3>{tab === 'inbox' ? 'Ancora nessun invito' : 'Nessun invito inviato'}</h3><button className="dates-secondary" onClick={() => setTab('library')}>Organizza un appuntamento</button></div>}
          {pendingProposals.length > 0 && <section className="dates-proposal-group"><h2>Da organizzare</h2>{proposalRows(pendingProposals)}</section>}
          {visibleProposals.length > 0 && <section className="dates-proposal-group"><h2>Appuntamenti confermati da fare</h2>{confirmedProposals.length ? proposalRows(confirmedProposals) : <p className="dates-muted">Nessun appuntamento confermato da fare.</p>}</section>}
          {completedProposals.length > 0 && <details className="dates-completed-group"><summary>Appuntamenti completati <span>{completedProposals.length}</span></summary>{proposalRows(completedProposals)}</details>}
        </>}
      </>}
    </div>

    <AnimatePresence>{opened && <motion.section ref={revealRef} tabIndex={-1} className="dates-reveal" key={opened.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} aria-label="Invito" onKeyDown={(event) => { if (event.key === 'Escape' && !busy) closeProposal() }}>
      <header className="dates-reveal-header"><button className="dates-back" onClick={closeProposal} disabled={busy}>← Indietro</button></header>
      {error && <DismissibleMessage key={error} className="dates-alert" role="alert" onDismiss={() => setError('')}>{error}<button disabled={busy} onClick={() => void refresh()}>Aggiorna</button></DismissibleMessage>}
      {notice && <DismissibleMessage key={notice} className="dates-notice" onDismiss={() => setNotice('')}>{notice}</DismissibleMessage>}
      {!expanded ? <>
        <div className="dates-reveal-intro"><p className="dates-eyebrow">Da {USERS.find((u) => u.id === opened.senderId)?.label}</p><h2>Scegli un appuntamento</h2><p>{opened.receiverId === user.id ? 'Tocca una carta per scoprirla.' : 'In attesa della sua scelta.'}</p></div>
        <div className="dates-deck">{opened.activities.map((a, index) => {
          const revealed = flipped.includes(a.id) || opened.senderId === user.id
          return <motion.article className="dates-flashcard" layoutId={`date-${opened.id}-${a.id}`} key={a.id}>
            <div className={`dates-flip ${revealed ? 'is-flipped' : ''}`}>
              <button className="dates-card-back" aria-label={`Scopri l’attività ${index + 1}`} tabIndex={revealed ? -1 : 0} aria-hidden={revealed} onClick={() => setFlipped((list) => [...list, a.id])}>
                <img src="/icon-512.png" alt="MemoryMapp" />
              </button>
              <div className="dates-card-front" inert={!revealed} aria-hidden={!revealed}><img src={a.image} alt="" /><div><h3>{a.title}</h3><button className="dates-secondary" onClick={() => setExpandedId(a.id)}>Vedi idea</button></div></div>
            </div>
          </motion.article>
        })}</div>
      </> : <motion.article className="dates-expanded" layoutId={`date-${opened.id}-${expanded.id}`} transition={{ duration: reducedMotion ? 0 : 0.75, ease: [0.22, 1, 0.36, 1] }}>
        <div className="dates-expanded-photo"><img src={expanded.image} alt="" /><div><h2>{expanded.title}</h2></div></div>
        <div className="dates-expanded-content"><div className="dates-facts"><span><ActivityLocation activity={expanded} /></span><span>◷ Circa {durationLabel(expanded.durationMinutes)}</span></div><ImageCredit activity={expanded} /><h3>Programma</h3><p className="dates-itinerary">{expanded.itinerary}</p>
          {opened.status === 'choosing' ? <div className="dates-actions"><button className="dates-secondary" onClick={() => setExpandedId(null)}>← Altre idee</button>{opened.receiverId === user.id && <button className="dates-primary" disabled={busy} onClick={() => void act({ type: 'choose', id: opened.id, activityId: expanded.id, version: opened.version })}>{busy ? 'Salvataggio...' : 'Scegli questa'}</button>}</div>
            : <motion.div className="dates-schedule" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: reducedMotion ? 0 : 0.35 }}>
              <p className="dates-eyebrow">{opened.status === 'completed' ? 'COMPLETATO' : opened.status === 'confirmed' ? 'CONFERMATO' : 'ORARIO PROPOSTO'}</p><h3>{dateTimeLabel(opened.slot, opened.timeZone)}</h3><p>{opened.timeZone} · Termina verso le {new Intl.DateTimeFormat('it-IT', { timeStyle: 'short', timeZone: opened.timeZone }).format(new Date(Date.parse(opened.slot) + expanded.durationMinutes * 60_000))}</p>
              {opened.status === 'confirmed' || opened.status === 'completed' ? <div className="dates-confirmed"><strong>{opened.status === 'completed' ? 'Completato' : 'Confermato'}</strong>{opened.status === 'confirmed' && <button className="dates-primary dates-complete-button" type="button" disabled={busy} onClick={() => void act({ type: 'complete', id: opened.id, version: opened.version })}>Segna come completato</button>}<div className="dates-calendar-actions"><a className="dates-secondary" href={googleCalendarUrl(expanded, opened, window.location.origin + window.location.pathname)} target="_blank" rel="noopener noreferrer">Aggiungi a Google Calendar ↗</a><button className="dates-secondary" type="button" onClick={() => downloadCalendar(expanded, opened)}>Scarica per Apple / Outlook</button></div></div> : opened.offeredBy === user.id ? <p>In attesa di {partner.label}.</p> : <>
                <div className="dates-actions"><button className="dates-primary" disabled={busy} onClick={() => void act({ type: 'accept', id: opened.id, version: opened.version })}>Accetta</button><button className="dates-secondary" disabled={busy} onClick={() => { setCounter(true); setSlot(localSlot(opened.slot)) }}>Cambia orario</button></div>
                {counter && <form className="dates-time-form" onSubmit={(e) => { e.preventDefault(); const iso = validSlot(); if (iso) void act({ type: 'counter', id: opened.id, slot: iso, timeZone: zone, version: opened.version }).then((ok) => { if (ok) setCounter(false) }) }}><SlotInput value={slot} onChange={setSlot} /><p>Fuso orario: {zone}</p><div className="dates-actions"><button className="dates-primary" disabled={busy}>Invia orario</button><button type="button" className="dates-text-button" onClick={() => setCounter(false)}>Annulla</button></div></form>}
              </>}
            </motion.div>}
        </div>
      </motion.article>}
    </motion.section>}</AnimatePresence>

    {compose && <PlannerDialog title={`Invita ${partner.label}`} onClose={() => setCompose(false)} busy={busy}>
      <p>L’orario sarà visibile dopo che avrà scelto un’attività.</p>
      {error && <DismissibleMessage key={error} className="dates-alert" role="alert" onDismiss={() => setError('')}>{error}</DismissibleMessage>}
      <form onSubmit={(e) => { e.preventDefault(); const iso = validSlot(); if (iso) void act({ type: 'propose', id: composeId, activityIds: selection, slot: iso, timeZone: zone }).then((ok) => { if (ok) { setCompose(false); setSelection([]); setTab('sent') } }) }}>
        <SlotInput value={slot} onChange={setSlot} /><p className="dates-muted">Fuso orario: {zone}</p><button className="dates-primary" disabled={busy}>{busy ? 'Invio...' : 'Invia invito'}</button>
      </form>
    </PlannerDialog>}
    {editor && <ActivityEditor key={typeof editor === 'string' ? 'new' : editor.id} activity={editor === 'new' ? undefined : editor} userId={user.id} busy={busy} error={error} onDismissError={() => setError('')} onClose={() => setEditor(null)} onSave={async (activity) => { if (await act({ type: 'save-activity', activity })) setEditor(null) }} onDelete={async (activity) => { if (await act({ type: 'delete-activity', id: activity.id, version: activity.version })) { setEditor(null); setSelection((ids) => ids.filter((id) => id !== activity.id)) } }} />}
    {deleteProposal && <PlannerDialog title="Eliminare l’invito?" onClose={() => setDeleteProposal(null)} busy={busy}>
      <p>L’invito verrà rimosso per entrambe le persone.</p>
      {error && <DismissibleMessage key={error} className="dates-alert" role="alert" onDismiss={() => setError('')}>{error}</DismissibleMessage>}
      <div className="dates-actions"><button className="dates-delete-button" disabled={busy} onClick={() => void act({ type: 'delete-proposal', id: deleteProposal.id, version: deleteProposal.version }).then((ok) => { if (ok) setDeleteProposal(null) })}>{busy ? 'Eliminazione...' : 'Elimina invito'}</button><button className="dates-secondary" disabled={busy} onClick={() => setDeleteProposal(null)}>Annulla</button></div>
    </PlannerDialog>}
  </main>
}

function SentProposalRow({ children, sent, onOpen, onDelete, onSwipeRight }: { children: React.ReactNode; sent: boolean; onOpen: () => void; onDelete: () => void; onSwipeRight: () => void }) {
  const [open, setOpen] = useState(false)
  const gesture = useRef<{ x: number; y: number } | null>(null)
  const suppressClick = useRef(false)
  if (!sent) return <button className="dates-proposal" onClick={onOpen}>{children}</button>
  return <div className={`dates-proposal-row${open ? ' is-open' : ''}`}>
    <button className="dates-proposal-delete" type="button" aria-label="Elimina invito inviato" onFocus={() => setOpen(true)} onClick={onDelete}>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5" /></svg><span>Elimina</span>
    </button>
    <button className="dates-proposal dates-proposal-card" type="button"
      onPointerDown={(event) => { if (event.pointerType === 'mouse') return; gesture.current = { x: event.clientX, y: event.clientY } }}
      onPointerUp={(event) => { const start = gesture.current; gesture.current = null; if (!start) return; const dx = event.clientX - start.x; const dy = event.clientY - start.y; if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) { if (dx < 0) setOpen(true); else if (open) setOpen(false); else onSwipeRight(); suppressClick.current = true } }}
      onPointerCancel={() => { gesture.current = null }}
      onClick={() => { if (suppressClick.current) { suppressClick.current = false; return } if (open) setOpen(false); else onOpen() }}>
      {children}
    </button>
  </div>
}

function ActivityLocation({ activity }: { activity: DateActivity }) {
  return <a href={datePlaceSearchUrl(activity.location)} target="_blank" rel="noopener noreferrer" aria-label={`Cerca ${activity.location} su Google Maps`}>{activity.location} ↗</a>
}

function ImageCredit({ activity }: { activity: DateActivity }) {
  if (!activity.imageCredit) return null
  return <p className="dates-image-credit">Foto: {activity.imageCredit.author} · {activity.imageCredit.license} · <a href={activity.imageCredit.sourceUrl} target="_blank" rel="noopener noreferrer">{imageSourceLabel(activity.imageCredit.sourceUrl)}</a></p>
}

function imageSourceLabel(sourceUrl: string) {
  try { return new URL(sourceUrl).hostname === 'commons.wikimedia.org' ? 'Wikimedia Commons' : new URL(sourceUrl).hostname }
  catch { return 'Fonte' }
}

function PhotoSourceIcon({ kind }: { kind: 'device' | 'internet' }) {
  if (kind === 'device') return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2" /><circle cx="12" cy="17" r="1" /><path d="M8 7h8v6H8z" /></svg>
  return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></svg>
}

function SlotInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <label className="dates-field">Data e ora<input autoFocus required type="datetime-local" value={value} min={localSlot(new Date().toISOString())} onChange={(e) => onChange(e.target.value)} /></label>
}

function PlannerDialog({ title, children, busy, onClose }: { title: string; children: React.ReactNode; busy: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return <dialog ref={ref} className="dates-dialog" aria-label={title} onCancel={(e) => { if (e.target !== e.currentTarget) return; e.preventDefault(); if (!busy) onClose() }}><header><h2>{title}</h2><button type="button" className="dates-back" aria-label="Chiudi" disabled={busy} onClick={onClose}>×</button></header>{children}</dialog>
}

function ActivityEditor({ activity, userId, onSave, onDelete, onClose, onDismissError, busy, error }: {
  activity?: DateActivity; userId: string; onSave: (a: DateActivity) => Promise<void>; onDelete: (a: DateActivity) => Promise<void>; onClose: () => void; onDismissError: () => void; busy: boolean; error: string
}) {
  const [draft, setDraft] = useState<DateActivity>(() => activity ?? { id: crypto.randomUUID(), ownerId: userId, title: '', image: '', location: '', itinerary: '', durationMinutes: 120, version: 0 })
  const [photoBusy, setPhotoBusy] = useState(false)
  const [photoError, setPhotoError] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [imageUrl, setImageUrl] = useState('')
  const [imageQuery, setImageQuery] = useState(activity?.title ?? '')
  const [imageResults, setImageResults] = useState<OnlineDateImage[]>([])
  const [searching, setSearching] = useState(false)
  const [searched, setSearched] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const photoInputRef = useRef<HTMLInputElement>(null)
  async function searchImages(query = imageQuery) {
    if (!query.trim()) { setPhotoError('Inserisci qualcosa da cercare.'); return }
    setSearching(true); setSearched(false); setPhotoError(''); setImageResults([])
    try { setImageResults(await searchDateImages(query)); setSearched(true) }
    catch (err) { setPhotoError(message(err)) }
    finally { setSearching(false) }
  }
  async function chooseOnlineImage(result: OnlineDateImage) {
    setPhotoBusy(true); setPhotoError('')
    try {
      const response = await fetch(result.thumbnail, { signal: AbortSignal.timeout(15000) })
      if (!response.ok) throw new Error('Impossibile caricare questa foto. Provane un’altra.')
      const blob = await response.blob()
      const image = await prepareDateImage(new File([blob], 'commons-photo', { type: blob.type }))
      setDraft((current) => ({ ...current, image, imageCredit: result.credit }))
      setSearchOpen(false)
    } catch (err) { setPhotoError(message(err)) }
    finally { setPhotoBusy(false) }
  }
  async function importImageUrl() {
    let url: URL
    try { url = new URL(imageUrl.trim()) }
    catch { setPhotoError('Inserisci un URL immagine valido.'); return }
    if (url.protocol !== 'https:' || url.username || url.password) { setPhotoError('Usa un URL HTTPS pubblico.'); return }
    setPhotoBusy(true); setPhotoError('')
    try {
      const response = await fetch(url.href, { signal: AbortSignal.timeout(15000) })
      if (!response.ok) throw new Error('Impossibile scaricare questa immagine.')
      const blob = await response.blob()
      const image = await prepareDateImage(new File([blob], 'internet-photo', { type: blob.type }))
      setDraft((current) => ({ ...current, image, imageCredit: {
        author: 'Fonte online', license: 'Diritti da verificare', sourceUrl: url.href,
      } }))
      setSearchOpen(false)
    } catch (err) {
      setPhotoError(err instanceof TypeError
        ? 'Questo sito blocca l’importazione diretta. Prova la ricerca su Wikimedia Commons o carica il file dal dispositivo.'
        : message(err))
    } finally { setPhotoBusy(false) }
  }
  return <PlannerDialog title={activity ? 'Modifica idea' : 'Nuova idea'} onClose={onClose} busy={busy || photoBusy}>
    <form onSubmit={(e) => { e.preventDefault(); if (!draft.image) { setPhotoError('Aggiungi una foto.'); return } void onSave(draft) }}>
      {(error || photoError) && <DismissibleMessage key={photoError || error} className="dates-alert" role="alert" onDismiss={() => { setPhotoError(''); onDismissError() }}>{photoError || error}</DismissibleMessage>}
      <div className="dates-photo-upload">
        <div className="dates-photo-preview">{draft.image ? <img src={draft.image} alt="Anteprima dell’attività" /> : <span aria-hidden="true">✦</span>}</div>
        <div className="dates-photo-upload-content">
          <strong>Foto dell’idea</strong>
          <div className="dates-photo-options">
            <button className="dates-photo-source" type="button" disabled={photoBusy || busy} onClick={() => photoInputRef.current?.click()}><PhotoSourceIcon kind="device" /><span>{draft.image ? 'Cambia foto' : 'Dal dispositivo'}</span></button>
            <button className="dates-photo-source" type="button" disabled={photoBusy || busy} aria-expanded={searchOpen} onClick={() => { const next = !searchOpen; const query = imageQuery || draft.title || draft.location; setSearchOpen(next); setImageQuery(query); if (next && query.trim()) void searchImages(query) }}><PhotoSourceIcon kind="internet" /><span>Importa da internet</span></button>
          </div>
          {draft.imageCredit && <small>Foto: {draft.imageCredit.author} · {draft.imageCredit.license} · <a href={draft.imageCredit.sourceUrl} target="_blank" rel="noopener noreferrer">{imageSourceLabel(draft.imageCredit.sourceUrl)}</a></small>}
        </div>
        <input ref={photoInputRef} className="dates-photo-input" type="file" accept="image/*" aria-label="Scegli la foto dell’idea" disabled={photoBusy || busy} onChange={async (e) => { const file = e.target.files?.[0]; if (!file) return; setPhotoBusy(true); setPhotoError(''); try { const image = await prepareDateImage(file); setDraft((d) => ({ ...d, image, imageCredit: undefined })) } catch (err) { setPhotoError(message(err)) } finally { setPhotoBusy(false); e.target.value = '' } }} />
      </div>
      {searchOpen && <div className="dates-image-search">
        <div className="dates-image-url-import">
          <label className="dates-field">URL dell’immagine<input type="url" inputMode="url" value={imageUrl} maxLength={2000} placeholder="https://esempio.it/foto.jpg" onChange={(event) => setImageUrl(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void importImageUrl() } }} /></label>
          <button className="dates-secondary" type="button" disabled={photoBusy || busy || !imageUrl.trim()} onClick={() => void importImageUrl()}>{photoBusy ? 'Importazione…' : 'Importa URL'}</button>
        </div>
        <div className="dates-image-search-divider">oppure cerca un’immagine</div>
        <label className="dates-field">Cerca su Wikimedia Commons<input value={imageQuery} maxLength={100} placeholder="Picnic al tramonto" onChange={(event) => setImageQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void searchImages() } }} /></label>
        <button className="dates-secondary" type="button" disabled={searching || photoBusy} onClick={() => void searchImages()}>{searching ? 'Ricerca...' : 'Cerca foto'}</button>
        {!searching && imageResults.length === 0 && <p className="dates-muted">{searched ? 'Nessuna foto trovata. Prova un’altra ricerca.' : 'Cerca le foto che puoi usare per questa idea.'}</p>}
        <div className="dates-image-results">{imageResults.map((result) => <div className="dates-image-result" key={result.credit.sourceUrl}><button type="button" disabled={photoBusy || busy} onClick={() => void chooseOnlineImage(result)} aria-label={`Usa ${result.title}`}><img src={result.thumbnail} alt={result.title} loading="lazy" /></button><a href={result.credit.sourceUrl} target="_blank" rel="noopener noreferrer">{result.title} · {result.credit.license}</a></div>)}</div>
      </div>}
      <label className="dates-field">Attività<input required maxLength={80} placeholder="Picnic al tramonto" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></label>
      <label className="dates-field">Posizione<input required maxLength={160} placeholder="Nome del luogo o indirizzo" value={draft.location} onChange={(e) => setDraft({ ...draft, location: e.target.value })} /></label>
      {draft.location.trim() && <a className="dates-text-button" href={datePlaceSearchUrl(draft.location)} target="_blank" rel="noopener noreferrer" aria-label={`Search ${draft.location} su Google Maps`}>Apri su Google Maps ↗</a>}
      <label className="dates-field">Durata (minuti)<input required type="number" min={15} max={2880} step={1} value={draft.durationMinutes} onChange={(e) => setDraft({ ...draft, durationMinutes: Number(e.target.value) })} /></label>
      <label className="dates-field">Programma<textarea required maxLength={2000} rows={5} placeholder={'Cosa farete?'} value={draft.itinerary} onChange={(e) => setDraft({ ...draft, itinerary: e.target.value })} /></label>
      <div className="dates-actions"><button className="dates-primary" disabled={busy || photoBusy}>{busy ? 'Salvataggio...' : 'Salva'}</button>{activity && <button className="dates-text-button" type="button" disabled={busy} onClick={() => setConfirmDelete(true)}>Elimina</button>}</div>
      {confirmDelete && activity && <div className="dates-delete-confirm"><p>Eliminare questa idea? Gli inviti inviati resteranno.</p><button type="button" className="dates-secondary" disabled={busy} onClick={() => void onDelete(activity)}>Elimina</button><button type="button" className="dates-text-button" onClick={() => setConfirmDelete(false)}>Annulla</button></div>}
    </form>
  </PlannerDialog>
}
