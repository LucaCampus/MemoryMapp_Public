import { useEffect, useRef, useState, type FormEvent } from 'react'

type Place = { place_id: number; display_name: string; lat: string; lon: string }

const cache = new Map<string, Place[]>()
let lastSearchAt = 0

export function PlacementPlaceSearch({ onSelect }: { onSelect: (lat: number, lng: number) => void }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Place[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [searched, setSearched] = useState(false)
  const requestRef = useRef<AbortController | null>(null)

  useEffect(() => () => requestRef.current?.abort(), [])

  const search = async (event: FormEvent) => {
    event.preventDefault()
    const term = query.trim()
    if (term.length < 2 || busy) return
    requestRef.current?.abort()
    const controller = new AbortController()
    requestRef.current = controller
    setBusy(true)
    setError('')
    setResults([])
    setSearched(false)
    try {
      const key = term.toLocaleLowerCase()
      let places = cache.get(key)
      if (!places) {
        const delay = Math.max(0, 1100 - (Date.now() - lastSearchAt))
        if (delay) await new Promise<void>((resolve) => window.setTimeout(resolve, delay))
        if (controller.signal.aborted) return
        lastSearchAt = Date.now()
        const params = new URLSearchParams({ q: term, format: 'jsonv2', limit: '5', 'accept-language': 'it' })
        const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, { signal: controller.signal })
        if (response.status === 429) throw new Error('Troppe ricerche. Riprova tra poco.')
        if (!response.ok) throw new Error('Ricerca non disponibile. Riprova tra poco.')
        const data = await response.json() as Place[]
        places = data.filter((place) => Number.isFinite(Number(place.lat)) && Number.isFinite(Number(place.lon)))
        cache.set(key, places)
      }
      if (!controller.signal.aborted) { setResults(places); setSearched(true) }
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof TypeError
        ? 'Impossibile contattare il servizio di ricerca. Controlla la connessione e riprova.'
        : cause instanceof Error ? cause.message : 'Ricerca non disponibile.')
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return <div className="placement-place-search">
    <form onSubmit={(event) => void search(event)} role="search">
      <span aria-hidden="true" className="placement-search-icon">⌕</span>
      <input value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Cerca un luogo sulla mappa" placeholder="Cerca una città, un indirizzo o un luogo" autoComplete="off" />
      <button type="submit" disabled={busy || query.trim().length < 2}>{busy ? 'Cerco…' : 'Cerca'}</button>
    </form>
    {(results.length > 0 || searched || error) && <div className="placement-search-results" role="status">
      {error && <p>{error}</p>}
      {searched && results.length === 0 && <p>Nessun luogo trovato. Prova un nome più preciso.</p>}
      {results.map((place) => <button key={place.place_id} type="button" onClick={() => { onSelect(Number(place.lat), Number(place.lon)); setResults([]); setSearched(false) }}>
        <span aria-hidden="true">⌖</span>{place.display_name}
      </button>)}
      <small>Risultati © OpenStreetMap contributors</small>
    </div>}
  </div>
}
