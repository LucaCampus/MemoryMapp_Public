import { useEffect, useState } from 'react'
import { clearDiagnostics, interpretDiagnostic, readDiagnostics, subscribeDiagnostics } from '../utils/diagnostics'

export function DiagnosticsPanel({ tile = false }: { tile?: boolean }) {
  const [open, setOpen] = useState(false)
  const [entries, setEntries] = useState(readDiagnostics)

  useEffect(() => subscribeDiagnostics(() => setEntries(readDiagnostics())), [])

  return (
    <>
      <button type="button" className={tile ? 'cloud-action' : 'secondary'} onClick={() => setOpen(true)} aria-label={`Registri dell’app${entries.length ? `, ${entries.length} voci` : ''}`}>
        {tile && <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l4 4v14H6zM15 3v5h4M9 12h7M9 16h7" /></svg>}
        <span>Registri</span>
      </button>
      {open && <div className="diagnostics-backdrop" role="presentation" onClick={() => setOpen(false)}>
        <section className="diagnostics-panel" role="dialog" aria-modal="true" aria-label="Registri dell’app" onClick={(event) => event.stopPropagation()}>
          <header><h2>Registri dell’app</h2><button type="button" onClick={() => setOpen(false)} aria-label="Chiudi i registri">Chiudi</button></header>
          <p>Attività e problemi recenti su questo dispositivo. I registri restano nel browser e puoi cancellarli qui.</p>
          <button type="button" className="secondary" onClick={clearDiagnostics} disabled={!entries.length}>Cancella registri</button>
          {entries.length === 0 ? <p>Nessun problema registrato.</p> : <ol className="diagnostics-list">
            {entries.map((entry) => <li key={entry.id}>
              <strong>{entry.level === 'error' ? 'Error' : entry.level === 'warning' ? 'Warning' : 'Info'}</strong>
              <time dateTime={entry.at}>{new Date(entry.at).toLocaleString('it-IT')}</time>
              <p>{entry.level === 'info' ? entry.message.split('\n')[0] : interpretDiagnostic(entry.message)}</p>
              <details><summary>Dettagli tecnici</summary><pre>{entry.message}</pre></details>
            </li>)}
          </ol>}
        </section>
      </div>}
    </>
  )
}
