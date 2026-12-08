import type { Photo } from '../types/photo'
import { useEffect, useMemo, useRef } from 'react'
import { createPortal } from 'react-dom'
import type maplibregl from 'maplibre-gl'
import type { PhotoPile } from '../utils/groupPhotos'
import { PolaroidStack } from './PolaroidStack'
import type { BackupStatus } from '../utils/photoStorage'

type PhotoMarkerProps = {
  map: maplibregl.Map
  pile: PhotoPile
  zoom: number
  mobileMode: boolean
  onNavigate: (pile: PhotoPile) => void
  activePileId: string | null
  onActivePileChange: (pileId: string | null) => void
  onFocusPile: (pile: PhotoPile) => void
  deletablePhotoIds: Set<string>
  maplibre: typeof maplibregl
  onDeletePhoto: (photoId: string) => void
  onChangePhotoLocation: (photoId: string) => void
  onUpdatePhotoDetails: (photoId: string, title: string, description: string) => void
  onUsePhotoLocation?: (photo: Photo) => void
  photoBackupStatuses: Record<string, BackupStatus>
}

export function PhotoMarker({
  map,
  pile,
  zoom,
  mobileMode,
  onNavigate,
  activePileId,
  onActivePileChange,
  onFocusPile,
  deletablePhotoIds,
  maplibre,
  onDeletePhoto,
  onChangePhotoLocation,
  onUpdatePhotoDetails,
  photoBackupStatuses,
  onUsePhotoLocation,
}: PhotoMarkerProps) {
  const element = useMemo(() => {
    const markerElement = document.createElement('div')
    markerElement.className = 'photo-marker'
    return markerElement
  }, [])
  const markerRef = useRef<maplibregl.Marker | null>(null)

  useEffect(() => {
    markerRef.current = new maplibre.Marker({
      element,
      anchor: 'bottom',
    })
      .setLngLat([pile.lng, pile.lat])
      .addTo(map)

    return () => {
      markerRef.current?.remove()
      markerRef.current = null
    }
  }, [element, map, maplibre, pile.lat, pile.lng])

  return createPortal(
    <PolaroidStack
      pile={pile}
      zoom={zoom}
      mobileMode={mobileMode}
      onNavigate={onNavigate}
      activePileId={activePileId}
      onActivePileChange={onActivePileChange}
      onFocusPile={onFocusPile}
      deletablePhotoIds={deletablePhotoIds}
      onDeletePhoto={onDeletePhoto}
      onChangePhotoLocation={onChangePhotoLocation}
      onUpdatePhotoDetails={onUpdatePhotoDetails}
      photoBackupStatuses={photoBackupStatuses}
      onUsePhotoLocation={onUsePhotoLocation}
    />,
    element,
  )
}
