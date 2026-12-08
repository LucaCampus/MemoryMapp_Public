import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { FavoritePlace } from '../data/favoritePlaces'
import { mediaTypeForFile } from '../types/media'
import {
  photoHasGps,
  type PhotoImportInput,
  type PhotoLocationFallback,
} from '../utils/importPhotos'
import { MemoryMedia } from './MemoryMedia'

type PhotoImportDialogProps = {
  cameraCapture?: boolean
  favoritePlaces: FavoritePlace[]
  files: File[]
  onCancel: () => void
  onImport: (photos: PhotoImportInput[]) => void
}

type ImportDraft = PhotoImportInput & {
  gpsStatus: 'checking' | 'found' | 'missing'
  key: string
}

export function PhotoImportDialog({
  cameraCapture = false,
  favoritePlaces,
  files,
  onCancel,
  onImport,
}: PhotoImportDialogProps) {
  const [drafts, setDrafts] = useState<ImportDraft[]>(() =>
    files.map((file, index) => ({
      description: '',
      file,
      gpsStatus: 'checking',
      key: importDraftKey(file, index),
      locationFallback: { kind: 'unplaced' },
      title: '',
    })),
  )
  const [previewUrls, setPreviewUrls] = useState<string[]>([])
  const [currentLocation, setCurrentLocation] = useState<PhotoLocationFallback | null>(null)
  const [locationLookup, setLocationLookup] = useState<'checking' | 'ready' | 'unavailable'>(cameraCapture ? 'checking' : 'unavailable')
  const isCheckingGps = drafts.some((draft) => draft.gpsStatus === 'checking')

  useEffect(() => {
    if (!cameraCapture) return
    if (!window.isSecureContext || !navigator.geolocation) {
      const timeout = window.setTimeout(() => setLocationLookup('unavailable'), 0)
      return () => window.clearTimeout(timeout)
    }
    let cancelled = false
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (cancelled) return
        const { latitude: lat, longitude: lng } = position.coords
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
          setLocationLookup('unavailable')
          return
        }
        const fallback: PhotoLocationFallback = {
          city: 'Posizione attuale', color: '#66877d', kind: 'coordinates',
          lat, lng, place: 'Foto scattata qui',
        }
        setCurrentLocation(fallback)
        setDrafts((current) => current.map((draft) =>
          draft.locationFallback.kind === 'unplaced' ? { ...draft, locationFallback: fallback } : draft,
        ))
        setLocationLookup('ready')
      },
      () => { if (!cancelled) setLocationLookup('unavailable') },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
    )
    return () => { cancelled = true }
  }, [cameraCapture])

  useEffect(() => {
    const urls = files.map((file) => URL.createObjectURL(file))
    const updatePreviews = window.setTimeout(() => setPreviewUrls(urls), 0)

    return () => {
      window.clearTimeout(updatePreviews)
      urls.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [files])

  useEffect(() => {
    let cancelled = false

    const inspectGps = async () => {
      // Process sequentially to avoid loading several full-size mobile files at once.
      for (const [index, file] of files.entries()) {
        const gpsStatus = await photoHasGps(file) ? 'found' : 'missing'
        const key = importDraftKey(file, index)

        if (cancelled) return

        setDrafts((current) => current.map((candidate) =>
          candidate.key === key ? { ...candidate, gpsStatus } : candidate,
        ))
      }
    }

    void inspectGps()

    return () => {
      cancelled = true
    }
  }, [files])

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel()
    }

    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [onCancel])

  const updateDraft = (
    key: string,
    field: 'description' | 'title',
    value: string,
  ) => {
    setDrafts((current) =>
      current.map((draft) => draft.key === key ? { ...draft, [field]: value } : draft),
    )
  }

  const updateLocationFallback = (key: string, value: string) => {
    let locationFallback: PhotoLocationFallback = { kind: 'unplaced' }

    if (value === 'current' && currentLocation) {
      locationFallback = currentLocation
    } else if (value === 'map') {
      locationFallback = { kind: 'map' }
    } else if (value.startsWith('favorite:')) {
      const favoritePlace = favoritePlaces.find((place) => `favorite:${place.id}` === value)

      if (favoritePlace) {
        locationFallback = {
          city: 'Luoghi preferiti',
          color: favoritePlace.color,
          kind: 'coordinates',
          lat: favoritePlace.lat,
          lng: favoritePlace.lng,
          place: favoritePlace.name,
        }
      }
    }

    setDrafts((current) =>
      current.map((draft) => draft.key === key ? { ...draft, locationFallback } : draft),
    )
  }

  return createPortal(
    <div className="dialog-backdrop import-dialog-backdrop" role="presentation" onMouseDown={onCancel}>
      <form
        aria-label="Prepara i ricordi per l’importazione"
        aria-modal="true"
        className="photo-import-dialog"
        role="dialog"
        onMouseDown={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault()
          onImport(
            drafts.map(({ description, file, gpsStatus, locationFallback, title }) => ({
              description,
              file,
              locationFallback,
              useCurrentLocation: cameraCapture && gpsStatus === 'missing' && locationFallback.kind === 'coordinates' && locationFallback.place === 'Foto scattata qui',
              title,
            })),
          )
        }}
      >
        <button type="button" className="dialog-close" aria-label="Chiudi messaggio" onClick={onCancel}>×</button>
        <header>
          <p className="eyebrow">Nuovi ricordi</p>
          <h2>Prepara i ricordi</h2>
          <p>Aggiungi dettagli facoltativi. Le opzioni per la posizione compaiono solo per i file senza GPS.</p>
        </header>

        <div className="photo-import-list">
          {drafts.map((draft, index) => (
            <article className="photo-import-item" key={draft.key}>
              {previewUrls[index] ? (
                <MemoryMedia
                  alt={`Preview of ${draft.file.name}`}
                  controls={mediaTypeForFile(draft.file) === 'video'}
                  mediaType={mediaTypeForFile(draft.file) ?? 'image'}
                  src={previewUrls[index]}
                />
              ) : (
                <div className="photo-import-preview-loading" aria-hidden="true" />
              )}
              <div className="photo-import-fields">
                <span className="photo-import-name" title={draft.file.name}>{draft.file.name}</span>
                <label>
                  <span>Titolo <small>facoltativo</small></span>
                  <input
                    autoFocus={index === 0}
                    maxLength={160}
                    onChange={(event) => updateDraft(draft.key, 'title', event.target.value)}
                    placeholder="Aggiungi un titolo"
                    type="text"
                    value={draft.title}
                  />
                </label>
                <label>
                  <span>Descrizione <small>facoltativa</small></span>
                  <textarea
                    maxLength={500}
                    onChange={(event) => updateDraft(draft.key, 'description', event.target.value)}
                    placeholder="Scrivi una breve descrizione"
                    rows={3}
                    value={draft.description}
                  />
                </label>
                {draft.gpsStatus === 'checking' && (
                  <div className="photo-import-location-status is-checking" role="status">
                    Checking GPS location…
                  </div>
                )}
                {draft.gpsStatus === 'found' && (
                  <div className="photo-import-location-status is-found">
                    GPS location detected
                  </div>
                )}
                {draft.gpsStatus === 'missing' && (
                  <label>
                    <span>Posizione <small>GPS non rilevato</small></span>
                    <select
                      aria-label={`Posizione per ${draft.file.name}`}
                      onChange={(event) => updateLocationFallback(draft.key, event.target.value)}
                      value={locationFallbackValue(draft.locationFallback, favoritePlaces)}
                    >
                      <option value="unplaced">Lascia nel vassoio dei ricordi</option>
                      {currentLocation && <option value="current">Posizione attuale</option>}
                      <option value="map">Scegli sulla mappa dopo l’importazione</option>
                      {favoritePlaces.map((place) => (
                        <option key={place.id} value={`favorite:${place.id}`}>
                          {place.emoji} {place.name}
                        </option>
                      ))}
                    </select>
                    {cameraCapture && locationLookup === 'unavailable' && (
                      <small>Posizione attuale non disponibile. Puoi scegliere un altro luogo.</small>
                    )}
                  </label>
                )}
              </div>
            </article>
          ))}
        </div>

        <div className="dialog-actions">
          <button type="button" className="secondary" onClick={onCancel}>Annulla</button>
          <button type="submit" disabled={isCheckingGps || locationLookup === 'checking'}>
            {isCheckingGps || locationLookup === 'checking'
              ? 'Checking locations…'
              : `Importa ${drafts.length} ${drafts.length === 1 ? 'ricordo' : 'ricordi'}`}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  )
}

function locationFallbackValue(
  fallback: PhotoLocationFallback,
  favoritePlaces: FavoritePlace[],
) {
  if (fallback.kind !== 'coordinates') return fallback.kind

  if (fallback.place === 'Foto scattata qui') return 'current'

  const favoritePlace = favoritePlaces.find(
    (place) =>
      place.lat === fallback.lat &&
      place.lng === fallback.lng &&
      place.name === fallback.place,
  )

  return favoritePlace ? `favorite:${favoritePlace.id}` : 'unplaced'
}

function importDraftKey(file: File, index: number) {
  return `${file.name}-${file.lastModified}-${file.size}-${index}`
}
