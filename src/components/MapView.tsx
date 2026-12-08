import { useSeenPhotos } from '../hooks/useSeenPhotos'
import { readCloudAccessKey } from '../utils/cloudCredentials'
import { memoryTrayItems } from '../utils/memoryTray'
import { visibleMapPiles } from '../utils/visibleMapPiles'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type maplibregl from 'maplibre-gl'
import type { FavoritePlace } from '../data/favoritePlaces'
import {
  type FavoritePlaceDraft,
  useFavoritePlaces,
} from '../hooks/useFavoritePlaces'
import { useFavoritePlacesLayer, useMapInstance } from '../hooks/useMapInstance'
import { useMobileMode } from '../hooks/useMobileMode'
import { usePhotoStorage, type ImportBatchItem } from '../hooks/usePhotoStorage'
import { groupPhotosForZoom, type PhotoPile } from '../utils/groupPhotos'
import { mergeCollidingPiles } from '../utils/mergeCollidingPiles.ts'
import { pileExpansionZoom } from '../utils/mapNavigation'
import {
  FavoritePlaceDialog,
  type FavoritePlaceDialogState,
} from './FavoritePlaceDialog'
import { MemoryControls } from './MemoryControls'
import { PhotoMarker } from './PhotoMarker'
import { PlacementBanner, type PlacementMode } from './PlacementBanner'
import { UnplacedTray } from './UnplacedTray'
import { PresenceMarker } from './PresenceMarker'
import { usePresence } from '../hooks/usePresence'
import { useKisses } from '../hooks/useKisses'
import { LocationPermissionDialog } from './LocationPermissionDialog'
import { configuredUserById, USERS, type ConfiguredUser } from '../data/mapConfig'
import { KissAnimation } from './KissAnimation'
import { EmojiNotification } from './EmojiNotification'
import { isAnimatedKiss } from '../utils/kissQueue'
import { AnimatePresence } from 'framer-motion'
import { KissControl } from './KissControl'
import { ComplaintControl } from './ComplaintControl'
import { PlacementPlaceSearch } from './PlacementPlaceSearch'
import { UserAvatar } from './UserAvatar'
import { AllMemoriesGallery } from './AllMemoriesGallery'
import { EventsPanel } from './EventsPanel'
import { DATE_PLANNER_ENABLED, PORTFOLIO_MODE } from '../../shared/features'
import { usePhotoFavorites } from '../hooks/usePhotoFavorites'
import { canManagePhoto, photoOwnerId } from '../../shared/photoOwner'

const MAX_COLLISION_PILES = 160

type MapViewProps = {
  activeUser: ConfiguredUser | null
  mapName: string
  onReady: () => void
  onSwitchUser: () => void
  onOpenDates: () => void
  datesOpen: boolean
  onCloseDates: () => void
  children?: ReactNode
}

export function MapView({ activeUser, mapName, onReady, onSwitchUser, onOpenDates, datesOpen, onCloseDates, children }: MapViewProps) {
  const { proposal: favoriteProposal } = usePhotoFavorites()
  const hasFavoriteRequest = Boolean(favoriteProposal && favoriteProposal.requestedBy !== activeUser?.id)
  const { seenIds } = useSeenPhotos()
  const mapContainerRef = useRef<HTMLDivElement | null>(null)
  const { map, mapCenter, maplibre, ready: mapReady, zoom } = useMapInstance(mapContainerRef)
  const mobileMode = useMobileMode()
  useEffect(() => {
    if (!datesOpen) map?.resize()
    else map?.stop()
  }, [datesOpen, map])
  const presence = usePresence(activeUser)
  const kissReceiver = useMemo(
    () => !PORTFOLIO_MODE && activeUser ? USERS.find((user) => user.id !== activeUser.id) ?? null : null,
    [activeUser],
  )
  const kisses = useKisses({
    activeUser,
    deviceId: presence.deviceId,
    receiver: kissReceiver,
  })
  const kissSender = kisses.activeKiss
    ? configuredUserById(kisses.activeKiss.senderId) ?? {
        avatar: 'purple' as const,
        color: '#8B5CF6',
        id: kisses.activeKiss.senderId,
        label: kisses.activeKiss.senderLabel,
      }
    : null
  const otherPosition = kissReceiver
    ? presence.people.find((person) => person.userId === kissReceiver.id) ?? null
    : null
  const {
    addFavoritePlace,
    deleteFavoritePlace,
    favoritePlaces,
    synchronizeFavoritePlaces,
    updateFavoritePlace,
  } = useFavoritePlaces(activeUser?.id ?? null)
  const {
    backupExportStatus,
    backupRestoreStatus,
    clearImportBatch,
    cloudSyncStatus,
    deletePhoto,
    disconnectCloud,
    exportBackup,
    importedPhotoIds,
    importedPhotos,
    importFiles,
    importStatus,
    importBatch,
    lastCloudSync,
    uploadProgress,
    placePhotoAtCoordinates,
    placePhotoAtFavorite,
    photoBackupStatuses,
    restoreBackup,
    recoverCloudPhoto,
    storageEstimate,
    storagePersistence,
    storageStatus,
    synchronizeCloud,
    unplacedPhotos,
    updatePhotoDetails,
    uploadLocalPhotosToCloud,
  } = usePhotoStorage(presence.userLabel, synchronizeFavoritePlaces)
  const syncedFavoriteProposalRef = useRef<string | null>(null)
  useEffect(() => {
    if (!favoriteProposal || favoriteProposal.requestedBy === activeUser?.id) return
    const ids = new Set([...importedPhotos, ...unplacedPhotos].map((photo) => photo.id))
    if (ids.has(favoriteProposal.oldId) && ids.has(favoriteProposal.newId)) return
    if (syncedFavoriteProposalRef.current === favoriteProposal.id) return
    syncedFavoriteProposalRef.current = favoriteProposal.id
    const key = readCloudAccessKey()
    if (key) void synchronizeCloud(key).catch((error) => console.error('Could not load favorite proposal photos', error))
  }, [activeUser?.id, favoriteProposal, importedPhotos, unplacedPhotos, synchronizeCloud])
  const hasUnseenPhotos = Boolean(activeUser) && [...importedPhotos, ...unplacedPhotos].some((photo) =>
    photoOwnerId(photo.postedBy) !== activeUser?.id && !seenIds.has(photo.id))
  const [mobilePanel, setMobilePanel] = useState<'add' | 'unplaced' | 'settings' | 'gallery' | 'events' | null>(() => window.location.hash === '#memories' ? 'gallery' : null)
  const [minimizedUploadId, setMinimizedUploadId] = useState<string | null>(null)
  const [dismissedUploadId, setDismissedUploadId] = useState<string | null>(null)
  useEffect(() => {
    const push = (event: MessageEvent) => {
      if (event.data?.type !== 'photo-updated' && event.data?.type !== 'open-memories') return
      if (event.data.type === 'open-memories') setMobilePanel('gallery')
      const key = readCloudAccessKey()
      if (key) void synchronizeCloud(key).catch((error) => console.error('Photo notification sync failed', error))
    }
    navigator.serviceWorker?.addEventListener('message', push)
    return () => navigator.serviceWorker?.removeEventListener('message', push)
  }, [synchronizeCloud])

  useEffect(() => {
    if (!mobilePanel || mobilePanel === 'gallery' || mobilePanel === 'events') return
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('[role="dialog"], .dialog-backdrop')) setMobilePanel(null)
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [mobilePanel])

  const [activePileId, setActivePileId] = useState<string | null>(null)
  const [placementMode, setPlacementMode] = useState<PlacementMode>(null)
  const [favoriteDialog, setFavoriteDialog] = useState<FavoritePlaceDialogState | null>(null)
  const placementInFlightRef = useRef(false)
  const queuedPhotoPlacementsRef = useRef<string[]>([])

  const finishPlacement = useCallback(() => {
    const nextPhotoId = queuedPhotoPlacementsRef.current.shift()
    setPlacementMode(nextPhotoId ? { kind: 'photo', photoId: nextPhotoId } : null)
  }, [])

  const placeAtLocation = useCallback(async (lat: number, lng: number) => {
    if (placementMode?.kind !== 'photo' || placementInFlightRef.current) return
    placementInFlightRef.current = true
    try {
      const saved = await placePhotoAtCoordinates(placementMode.photoId, lat, lng)
      if (saved) {
        setActivePileId(null)
        finishPlacement()
      }
    } finally {
      placementInFlightRef.current = false
    }
  }, [finishPlacement, placementMode, placePhotoAtCoordinates])

  const queuePhotoPlacements = useCallback((photoIds: string[]) => {
    if (photoIds.length === 0) return

    setPlacementMode((currentMode) => {
      if (currentMode) {
        queuedPhotoPlacementsRef.current.push(...photoIds)
        return currentMode
      }

      const [nextPhotoId, ...remainingPhotoIds] = photoIds
      queuedPhotoPlacementsRef.current.push(...remainingPhotoIds)
      return { kind: 'photo', photoId: nextPhotoId }
    })
  }, [])

  const startPhotoPlacement = useCallback((photoId: string) => {
    queuedPhotoPlacementsRef.current = []
    setActivePileId(null)
    setPlacementMode({ kind: 'photo', photoId })
    if (mobileMode) setMobilePanel(null)
  }, [mobileMode])

  useFavoritePlacesLayer(map, favoritePlaces)

  useEffect(() => {
    if (mapReady && storageStatus !== 'loading') onReady()
  }, [mapReady, onReady, storageStatus])

  const allPhotos = importedPhotos
  const piles = useMemo(
    () => groupPhotosForZoom(allPhotos, favoritePlaces, zoom),
    [allPhotos, favoritePlaces, zoom],
  )
  const visiblePiles = useMemo(() => {
    if (!map) return []
    const container = map.getContainer()
    return visibleMapPiles(piles, (coordinates) => map.project(coordinates),
      container.clientWidth, container.clientHeight, mapCenter.lng, activePileId,
      mobileMode ? 70 : Infinity)
  // A fresh mapCenter object also signals a resize or camera change.
  }, [activePileId, map, mapCenter, mobileMode, piles])
  const displayPiles = useMemo(() => {
    if (!map || visiblePiles.length > MAX_COLLISION_PILES) {
      return visiblePiles
    }

    return mergeCollidingPiles(visiblePiles, map, mobileMode)
  }, [map, mobileMode, visiblePiles])

  useEffect(() => {
    if (!map || !placementMode) return

    const handleMapClick = (event: maplibregl.MapMouseEvent) => {
      // Marker clicks select the photo's exact coordinates, never the map
      // coordinates under the offset thumbnail (or a cluster's center).
      const target = event.originalEvent.target
      if (target instanceof Element && target.closest('.photo-marker')) return
      const { lat, lng } = event.lngLat

      if (placementMode.kind === 'photo') {
        void placeAtLocation(lat, lng)
        return
      }

      addFavoritePlace(placementMode, lat, lng)
      finishPlacement()
    }

    map.getCanvas().style.cursor = 'crosshair'
    map.on('click', handleMapClick)

    return () => {
      map.off('click', handleMapClick)
      map.getCanvas().style.cursor = ''
    }
  }, [addFavoritePlace, finishPlacement, map, placementMode, placeAtLocation])

  const zoomIntoPile = (pile: PhotoPile) => {
    if (!map) return

    map.easeTo({
      center: [pile.lng, pile.lat],
      duration: 780,
      zoom: pileExpansionZoom({
        currentZoom: map.getZoom(),
        maxZoom: map.getMaxZoom(),
        pile,
      }),
    })
  }

  const focusPile = (pile: PhotoPile) => {
    if (!map) return
    const verticalOffset = mobileMode
      ? 0
      : pile.photos.length > 12
        ? 220
        : pile.photos.length > 4
          ? 120
          : 0

    map.easeTo({
      center: [pile.lng, pile.lat],
      duration: 420,
      offset: [0, verticalOffset],
    })
  }

  const focusFavoritePlace = (place: FavoritePlace) => {
    if (!map) return

    map.easeTo({
      center: [place.lng, place.lat],
      duration: 700,
      zoom: Math.max(map.getZoom(), 13.4),
    })
  }

  const handlePlacePhotoAtFavorite = (photoId: string, favoritePlaceId: string) => {
    const favoritePlace = favoritePlaces.find((place) => place.id === favoritePlaceId)

    if (!favoritePlace) return

    void placePhotoAtFavorite(photoId, favoritePlace)
  }

  const handleFavoriteDialogSubmit = (draft: FavoritePlaceDraft) => {
    if (favoriteDialog?.kind === 'edit') {
      updateFavoritePlace(favoriteDialog.place.id, draft)
    } else {
      setPlacementMode({ kind: 'favorite', ...draft })
    }

    setFavoriteDialog(null)
  }

  const trayItems = memoryTrayItems(importedPhotos, unplacedPhotos, photoBackupStatuses, activeUser?.id ?? null)
  const hiddenUnplacedIds = new Set(unplacedPhotos.filter((photo) => !canManagePhoto(photo.postedBy, activeUser?.id ?? null)).map((photo) => photo.id))
  const traySyncSummary = lastCloudSync && {
    ...lastCloudSync,
    issues: lastCloudSync.issues.filter((issue) => !hiddenUnplacedIds.has(issue.id)),
  }
  const trayCount = new Set([
    ...trayItems.map(({ photo }) => photo.id),
    ...(traySyncSummary?.issues ?? []).map((issue) => issue.id),
  ]).size
  const memoryCount = importedPhotos.length + unplacedPhotos.length

  return (
    <div className={`app-shell ${datesOpen ? 'has-planner' : ''}`} >
      <div className="map-content" hidden={datesOpen} inert={datesOpen}>
      <div ref={mapContainerRef} className="map-canvas" />
      <div className="map-glow" />
      {!PORTFOLIO_MODE && (presence.status === 'denied' || presence.status === 'insecure') && (
        <LocationPermissionDialog
          key={presence.status}
          insecure={presence.status === 'insecure'}
          onRetry={presence.retryLocation}
        />
      )}

      {activeUser && kissReceiver && mobilePanel === null && (
        <KissControl
          user={activeUser}
          onSend={kisses.sendKiss}
          receiver={kissReceiver}
          sending={kisses.sending}
          toast={kisses.toast}
        />
      )}

      {activeUser && kisses.activeKiss && kissSender && (
        isAnimatedKiss(kisses.activeKiss) ?
        <KissAnimation
          key={kisses.activeKiss.id}
          count={kisses.kissCount}
          messages={kisses.kissMessages}
          onComplete={(count) => void kisses.completeKiss(count)}
          receiver={activeUser}
          sender={kissSender}
        />
        : null
      )}

      {importBatch && <section className="import-batch" role="status" aria-label="Stato importazione ricordi">
        <div className="import-batch-heading">
          <strong>{importBatch.active ? 'Importazione in corso' : 'Risultato importazione'}</strong>
          {!importBatch.active && <button type="button" onClick={clearImportBatch} aria-label="Chiudi risultato importazione">×</button>}
        </div>
        <p>{importBatch.items.filter((item) => ['saved', 'uploading', 'backed-up', 'local-only', 'cloud-failed'].includes(item.stage)).length} salvati sul dispositivo · {importBatch.items.filter((item) => item.stage === 'failed').length} non salvati · {importBatch.items.length} file</p>
        <ol>
          {importBatch.items.map((item, index) => <li key={index}>
            <span title={item.name}>{index + 1}/{importBatch.items.length} {item.name}</span>
            <strong>
              {item.compression === 'running' && <span className="cloud-loading-spinner import-compression-spinner" role="img" aria-label="Compressione video in corso" />}
              {item.compression === 'done' && <span className="import-compression-check" role="img" aria-label="Elaborazione video completata">✓</span>}
              {importStageLabel(item.stage)}
            </strong>
            {item.note && <small>{item.note}</small>}
            {uploadProgress && uploadProgress.id === item.id && item.stage === 'uploading' && <small>{uploadProgress.chunked ? `${Math.floor(uploadProgress.uploadedBytes / uploadProgress.totalBytes * 100)}% inviato al cloud` : 'Invio al cloud…'}<progress value={uploadProgress.chunked ? uploadProgress.uploadedBytes : undefined} max={uploadProgress.totalBytes} /></small>}
          </li>)}
        </ol>
        {importBatch.items.some((item) => item.stage === 'cloud-failed') && <p>Il cloud non è aggiornato per alcuni ricordi. Puoi riprovare dal vassoio dei ricordi.</p>}
      </section>}

      {uploadProgress && !importBatch?.items.some((item) => item.id === uploadProgress.id) && uploadProgress.id !== dismissedUploadId && (
        <div className={`upload-progress ${minimizedUploadId === uploadProgress.id ? 'is-minimized' : ''}`} role="status">
          <div className="upload-progress-heading">
            <strong>Caricamento di {uploadProgress.title}</strong>
            <button type="button" onClick={() => setMinimizedUploadId(
              minimizedUploadId === uploadProgress.id ? null : uploadProgress.id,
            )} aria-label={minimizedUploadId === uploadProgress.id ? 'Espandi notifica di caricamento' : 'Riduci notifica di caricamento'}>
              {minimizedUploadId === uploadProgress.id ? 'Espandi' : 'Riduci'}
            </button>
            <button type="button" onClick={() => setDismissedUploadId(uploadProgress.id)} aria-label="Chiudi notifica di caricamento">×</button>
          </div>
          {minimizedUploadId === uploadProgress.id ? null : uploadProgress.chunked ? (
            <>
              <span>{uploadProgress.uploadedBytes === uploadProgress.totalBytes
                ? 'Finishing cloud save…'
                : `${Math.floor(uploadProgress.uploadedBytes / uploadProgress.totalBytes * 100)}% uploaded`}</span>
              <progress value={uploadProgress.uploadedBytes} max={uploadProgress.totalBytes} />
            </>
          ) : (
            <>
              <span>Invio del ricordo al cloud…</span>
              <progress />
            </>
          )}
        </div>
      )}

      <header className={`map-header ${placementMode?.kind === 'photo' ? 'is-placing-memory' : favoritePlaces.length > 0 ? 'has-favorites' : ''}`}>
        {placementMode?.kind === 'photo' ? <PlacementPlaceSearch onSelect={(lat, lng) => {
          if (!map) return
          const destination = { center: [lng, lat] as [number, number], zoom: Math.min(15, map.getMaxZoom()) }
          if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) map.jumpTo(destination)
          else map.flyTo({ ...destination, speed: 1.2, curve: 1.4 })
          setActivePileId(null)
        }} /> : <>
        <div className="map-header-topline">
          <div className="map-header-row">
            <h1>{mapName}</h1>
            {!mobileMode && (
              <button className="all-memories-button" type="button" onClick={() => {
                setActivePileId(null)
                setMobilePanel('gallery')
              }}>Tutte{hasFavoriteRequest && <span className="favorite-request-badge" aria-label="Una proposta per il ricordo preferito">1</span>}{hasUnseenPhotos && <span className="nav-unseen-dot" aria-label="Nuove foto" />}</button>
            )}
          </div>
          {DATE_PLANNER_ENABLED && !mobileMode && <button className="all-memories-button" type="button" onClick={onOpenDates}>♡ Appuntamenti</button>}
          {activeUser && kissReceiver && mobilePanel === null && <ComplaintControl
            complaints={kisses.complaints} onDeleteComplaint={kisses.deleteComplaint}
            onSend={kisses.sendKiss} sending={kisses.sending} userId={activeUser.id} />}
          {kissReceiver && <button type="button" className="header-person-shortcut"
            disabled={!map || !otherPosition}
            aria-label={otherPosition
              ? `Vai ${otherPosition.online ? 'alla posizione' : 'all’ultima posizione registrata'} di ${kissReceiver.label}${kisses.lastReceivedEmoji ? `, ultima emozione ${kisses.lastReceivedEmoji}` : ''}`
              : `Posizione di ${kissReceiver.label} non disponibile`}
            title={otherPosition ? `Vai ${otherPosition.online ? 'alla posizione' : 'all’ultima posizione registrata'} di ${kissReceiver.label}` : `Posizione di ${kissReceiver.label} non disponibile`}
            onClick={() => {
              if (!map || !otherPosition) return
              const destination = { center: [otherPosition.lng, otherPosition.lat] as [number, number], zoom: map.getMaxZoom() }
              if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) map.jumpTo(destination)
              else map.flyTo({ ...destination, speed: 1.2, curve: 1.4 })
              setActivePileId(null)
              setMobilePanel(null)
            }}>
            <UserAvatar className="header-person-avatar" user={kissReceiver} />
            {kisses.lastReceivedEmoji && <span className="header-person-emotion" aria-hidden="true">{kisses.lastReceivedEmoji}</span>}
          </button>}
        </div>
        {favoritePlaces.length > 0 && (
          <div className="favorite-place-strip" aria-label="Luoghi preferiti">
            {favoritePlaces.map((place) => (
              <button
                key={place.id}
                type="button"
                className="featured-place-chip"
                onClick={() => focusFavoritePlace(place)}
              >
                <span aria-hidden="true">{place.emoji}</span>
                {place.name}
              </button>
            ))}
          </div>
        )}
        <div className="emoji-notification-anchor">
          <AnimatePresence mode="wait">
            {activeUser && kisses.activeKiss && !isAnimatedKiss(kisses.activeKiss) && (
              <EmojiNotification key={kisses.activeKiss.id} event={kisses.activeKiss}
                unreadCount={kisses.unreadNotificationCount}
                onClose={() => void kisses.completeKiss(1)} />
            )}
          </AnimatePresence>
        </div>
        </>}
      </header>

      {map &&
        maplibre &&
        displayPiles.map((pile) => (
          <PhotoMarker
            key={pile.id}
            activePileId={activePileId}
            deletablePhotoIds={importedPhotoIds}
            map={map}
            maplibre={maplibre}
            mobileMode={mobileMode}
            onActivePileChange={setActivePileId}
            onDeletePhoto={deletePhoto}
            onChangePhotoLocation={startPhotoPlacement}
            onUpdatePhotoDetails={updatePhotoDetails}
            onUsePhotoLocation={placementMode?.kind === 'photo' ? (photo) => { void placeAtLocation(photo.lat, photo.lng) } : undefined}
            photoBackupStatuses={photoBackupStatuses}
            onFocusPile={focusPile}
            onNavigate={zoomIntoPile}
            pile={pile}
            zoom={zoom}
          />
        ))}

      {map && maplibre && presence.position && (
        <PresenceMarker
          map={map}
          maplibre={maplibre}
          online
          person={presence.position}
          self
        />
      )}
      {map && maplibre && presence.people
        .filter((person) => person.userId !== presence.userId)
        .map((person) => (
          <PresenceMarker
            key={person.userId}
            map={map}
            maplibre={maplibre}
            online={person.online}
            person={person}
            self={false}
          />
        ))}

      </div>
      {children}
      {!mobileMode && !datesOpen && (
        <nav className="desktop-dock" aria-label="Strumenti della mappa">
          <button type="button" className={mobilePanel === null ? 'is-active' : ''} onClick={() => setMobilePanel(null)} aria-label="Mostra la mappa" aria-current={mobilePanel === null ? 'page' : undefined}><NavIcon kind="map" /><span>Mappa</span></button>
          <button type="button" className={mobilePanel === 'gallery' ? 'is-active' : ''} onClick={() => { setActivePileId(null); setMobilePanel('gallery') }} aria-label={hasFavoriteRequest ? 'Mostra tutti i ricordi, una proposta per il preferito' : 'Mostra tutti i ricordi'}><NavIcon kind="gallery" /><span>Ricordi</span>{hasFavoriteRequest && <span className="favorite-request-badge" aria-hidden="true">1</span>}{hasUnseenPhotos && <span className="nav-unseen-dot" aria-hidden="true" />}</button>
          {!PORTFOLIO_MODE && <button type="button" className={mobilePanel === 'events' ? 'is-active' : ''} onClick={() => setMobilePanel('events')} aria-label="Mostra gli eventi"><NavIcon kind="events" /><span>Eventi</span></button>}
          <button type="button" className={`desktop-dock-add ${mobilePanel === 'add' ? 'is-active' : ''}`} onClick={() => setMobilePanel((panel) => panel === 'add' ? null : 'add')} aria-label="Aggiungi alla mappa"><NavIcon kind="add" /><span>Aggiungi</span></button>
          <button type="button" className={mobilePanel === 'unplaced' ? 'is-active' : ''} onClick={() => setMobilePanel((panel) => panel === 'unplaced' ? null : 'unplaced')} aria-label="Mostra il vassoio dei ricordi"><NavIcon kind="layers" /><span>Vassoio</span>{trayCount > 0 && <span className="nav-count">{trayCount}</span>}</button>
          <button type="button" className={mobilePanel === 'settings' ? 'is-active' : ''} onClick={() => setMobilePanel((panel) => panel === 'settings' ? null : 'settings')} aria-label="Apri le impostazioni"><NavIcon kind="settings" /><span>Impostazioni</span></button>
        </nav>
      )}
      {(mobileMode || datesOpen) && (
        <nav className={`mobile-panel-controls${DATE_PLANNER_ENABLED ? ' has-dates' : ''}${datesOpen ? ' planner-main-nav' : ''}`} aria-label="Navigazione principale">
          <button
            type="button"
            className={`mobile-toggle ${!datesOpen && mobilePanel === null ? 'is-active' : ''}`}
            onClick={() => { onCloseDates(); setMobilePanel(null) }}
            aria-label="Mostra la mappa"
          >
            <NavIcon kind="map" />
          </button>
          <button
            type="button"
            className={`mobile-toggle ${!datesOpen && mobilePanel === 'gallery' ? 'is-active' : ''}`}
            onClick={() => {
              onCloseDates()
              setActivePileId(null)
              setMobilePanel('gallery')
            }}
            aria-label={hasFavoriteRequest ? 'Mostra tutti i ricordi, una proposta per il preferito' : hasUnseenPhotos ? "Mostra tutti i ricordi, nuove foto" : "Mostra tutti i ricordi"}
          >
            <NavIcon kind="gallery" />
            {hasFavoriteRequest && <span className="favorite-request-badge" aria-hidden="true">1</span>}
            {hasUnseenPhotos && <span className="nav-unseen-dot" aria-hidden="true" />}
          </button>
          {!PORTFOLIO_MODE && <button type="button" className={`mobile-toggle ${!datesOpen && mobilePanel === 'events' ? 'is-active' : ''}`} onClick={() => { onCloseDates(); setMobilePanel('events') }} aria-label="Mostra gli eventi"><NavIcon kind="events" /></button>}
          <button
            type="button"
            className={`mobile-toggle mobile-add-toggle ${!datesOpen && mobilePanel === 'add' ? 'is-active' : ''}`}
            onClick={() => { onCloseDates(); setMobilePanel((panel) => !datesOpen && panel === 'add' ? null : 'add') }}
            aria-label="Aggiungi ricordi"
          >
            <NavIcon kind="add" />
          </button>
          <button
            type="button"
            className={`mobile-toggle ${!datesOpen && mobilePanel === 'unplaced' ? 'is-active' : ''}`}
            onClick={() => { onCloseDates(); setMobilePanel((panel) => !datesOpen && panel === 'unplaced' ? null : 'unplaced') }}
            aria-label="Mostra il vassoio dei ricordi"
          >
            <NavIcon kind="layers" />
            {trayCount > 0 && <span className="nav-count">{trayCount}</span>}
          </button>
          <button
            type="button"
            className={`mobile-toggle ${!datesOpen && mobilePanel === 'settings' ? 'is-active' : ''}`}
            onClick={() => { onCloseDates(); setMobilePanel((panel) => !datesOpen && panel === 'settings' ? null : 'settings') }}
            aria-label="Apri impostazioni"
          >
            <NavIcon kind="settings" />
          </button>
          {DATE_PLANNER_ENABLED && <button type="button" className={`mobile-toggle ${datesOpen ? 'is-active' : ''}`} aria-current={datesOpen ? 'page' : undefined} aria-label="Apri gli appuntamenti" title="Appuntamenti" onClick={onOpenDates}>
            <svg className="mobile-toggle-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z" /></svg>
          </button>}
        </nav>
      )}

      <div className="map-content" hidden={datesOpen} inert={datesOpen}>
      {mobileMode && mobilePanel && mobilePanel !== 'gallery' && mobilePanel !== 'events' && (
        <div className="menu-dismiss-backdrop" role="presentation" onClick={(event) => {
          event.stopPropagation()
          setMobilePanel(null)
        }} />
      )}

      <MemoryControls
        backupExportStatus={backupExportStatus}
        backupRestoreStatus={backupRestoreStatus}
        activeSection={mobilePanel === 'settings' ? 'settings' : 'add'}
        collapsed={mobilePanel !== 'add' && mobilePanel !== 'settings'}
        cloudSyncStatus={cloudSyncStatus}
        favoritePlaces={favoritePlaces}
        importStatus={importStatus}
        lastCloudSync={lastCloudSync}
        onConnectCloud={synchronizeCloud}
        onDisconnectCloud={disconnectCloud}
        onUploadLocalPhotos={uploadLocalPhotosToCloud}
        onDeleteFavoritePlace={deleteFavoritePlace}
        onEditFavoritePlace={(place) => setFavoriteDialog({ kind: 'edit', place })}
        onExportBackup={() => void exportBackup()}
        onFocusFavoritePlace={(place) => {
          focusFavoritePlace(place)
          if (mobileMode) setMobilePanel(null)
        }}
        onImportFiles={(files) => {
          if (mobileMode) setMobilePanel(null)
          void importFiles(files).then(({ placementIds }) => queuePhotoPlacements(placementIds))
        }}
        onOpenFavoriteDialog={() => {
          if (mobileMode) setMobilePanel(null)
          setFavoriteDialog({ kind: 'add' })
        }}
        onRestoreBackup={(file) => void restoreBackup(file)}
        storageEstimate={storageEstimate}
        storagePersistence={storagePersistence}
        activeUser={activeUser}
        alertStatus={kisses.alertStatus}
        onEnableAlerts={kisses.enableAlerts}
        locationSharing={presence.sharing}
        locationStatus={presence.status}
        locationUserLabel={presence.userLabel}
        onLocationSharingChange={presence.setSharing}
        onSwitchUser={onSwitchUser}
      />

      <PlacementBanner
        placementMode={placementMode}
        onCancel={() => {
          queuedPhotoPlacementsRef.current = []
          setPlacementMode(null)
        }}
      />

      <UnplacedTray
        collapsed={mobilePanel !== 'unplaced'}
        favoritePlaces={favoritePlaces}
        onDeletePhoto={deletePhoto}
        onPlaceAtFavorite={handlePlacePhotoAtFavorite}
        onStartMapPlacement={startPhotoPlacement}
        storageStatus={storageStatus}
        photoBackupStatuses={photoBackupStatuses}
        items={trayItems}
        totalMemories={memoryCount}
        cloudSyncStatus={cloudSyncStatus}
        lastCloudSync={traySyncSummary}
        onSynchronize={uploadLocalPhotosToCloud}
        onRecoverCloudPhoto={recoverCloudPhoto}
        onOpenSettings={() => setMobilePanel('settings')}
      />

      {mobilePanel === 'gallery' && (
        <AllMemoriesGallery
          placedPhotos={importedPhotos}
          unplacedPhotos={unplacedPhotos}
          onClose={() => setMobilePanel(null)}
          onChangePhotoLocation={startPhotoPlacement}
          onDeletePhoto={deletePhoto}
          onUpdatePhotoDetails={updatePhotoDetails}
        />
      )}

      {mobilePanel === 'events' && <EventsPanel userId={activeUser?.id ?? null} photos={[...importedPhotos, ...unplacedPhotos]} onClose={() => setMobilePanel(null)} onImportMemories={async (files) => {
        const result = await importFiles(files)
        queuePhotoPlacements(result.placementIds)
        return result.importedIds
      }} />}

      <FavoritePlaceDialog
        dialog={favoriteDialog}
        onClose={() => setFavoriteDialog(null)}
        onSubmit={handleFavoriteDialogSubmit}
      />
      </div>
    </div>
  )
}

function NavIcon({ kind }: { kind: 'add' | 'layers' | 'map' | 'settings' | 'gallery' | 'events' }) {
  if (kind === 'events') return <svg className="mobile-toggle-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4M17 3v4M3 10h18M7 15h3M14 15h3" /></svg>
  if (kind === 'gallery') {
    return (
      <svg className="mobile-toggle-icon" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </svg>
    )
  }
  if (kind === 'map') {
    return (
      <svg className="mobile-toggle-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path d="m3.5 5 5-2 7 2 5-2v16l-5 2-7-2-5 2V5Z" />
        <path d="M8.5 3v16M15.5 5v16" />
      </svg>
    )
  }

  if (kind === 'add') {
    return (
      <svg className="mobile-toggle-icon" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 8v8M8 12h8" />
      </svg>
    )
  }

  if (kind === 'layers') {
    return (
      <svg className="mobile-toggle-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path d="m12 3.5 8 6-8 6-8-6 8-6Z" />
        <path d="m5.5 13.5 6.5 5 6.5-5" />
      </svg>
    )
  }

  return (
    <svg className="mobile-toggle-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M9.7 3.5h4.6l.7 2.1 2 .9 2-.9 2.3 4-1.6 1.5.2 2.2 1.7 1.4-2.3 4-2.1-.6-1.8 1.3-.4 2.1h-4.6l-.7-2.1-2-.9-2 .9-2.3-4L5 13.2 4.8 11 3.2 9.6l2.3-4 2.1.6 1.8-1.3.3-1.4Z" />
      <circle cx="12" cy="12" r="3.2" />
    </svg>
  )
}

function importStageLabel(stage: ImportBatchItem['stage']) {
  const labels: Record<ImportBatchItem['stage'], string> = {
    waiting: 'In attesa', reading: 'Lettura', compressing: 'Compressione video', prepared: 'Pronto',
    saving: 'Salvataggio', saved: 'Salvato sul dispositivo',
    uploading: 'Caricamento cloud', 'backed-up': 'Nel cloud',
    'local-only': 'Solo sul dispositivo', 'cloud-failed': 'Cloud non riuscito',
    failed: 'Non salvato',
  }
  return labels[stage]
}
