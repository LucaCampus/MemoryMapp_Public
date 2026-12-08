import type { Photo } from '../types/photo'
import { lazy, Suspense, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import type { PhotoPile } from '../utils/groupPhotos'
import { getFanPosition } from '../utils/fanGeometry'
import { SPRING_CONFIG, DURATIONS, HOVER_SCALES } from '../utils/animationConfig'
import { PolaroidCard } from './PolaroidCard'
import type { BackupStatus } from '../utils/photoStorage'
import { PhotoGalleryModal } from './PhotoGalleryModal.tsx'

const PhotoLightbox = lazy(() => import('./PhotoLightbox.tsx').then((module) => ({
  default: module.PhotoLightbox,
})))

type PolaroidStackProps = {
  pile: PhotoPile
  zoom: number
  mobileMode: boolean
  onNavigate: (pile: PhotoPile) => void
  activePileId: string | null
  onActivePileChange: (pileId: string | null) => void
  onFocusPile: (pile: PhotoPile) => void
  deletablePhotoIds: Set<string>
  onDeletePhoto: (photoId: string) => void
  onChangePhotoLocation: (photoId: string) => void
  onUpdatePhotoDetails: (photoId: string, title: string, description: string) => void
  onUsePhotoLocation?: (photo: Photo) => void
  photoBackupStatuses: Record<string, BackupStatus>
}

const HOVER_PREVIEW_COUNT = 4
const MOBILE_PREVIEW_COUNT = 1

export function PolaroidStack({
  pile,
  zoom,
  mobileMode,
  onNavigate,
  activePileId,
  onActivePileChange,
  onFocusPile,
  deletablePhotoIds,
  onDeletePhoto,
  onChangePhotoLocation,
  onUpdatePhotoDetails,
  photoBackupStatuses,
  onUsePhotoLocation,
}: PolaroidStackProps) {
  const [hovered, setHovered] = useState(false)
  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(null)
  const isWorldView = zoom < 4
  const isDetailView = zoom > 7
  const sortedPhotos = useMemo(
    () =>
      [...pile.photos].sort(
        (a, b) => new Date(b.takenAt).getTime() - new Date(a.takenAt).getTime(),
      ),
    [pile.photos],
  )
  const pinnedOpen = activePileId === pile.id
  const open = mobileMode ? pinnedOpen : hovered || pinnedOpen
  const galleryOpen = pinnedOpen && sortedPhotos.length > 1
  const visiblePhotos = sortedPhotos.slice(
    0,
    mobileMode ? MOBILE_PREVIEW_COUNT : HOVER_PREVIEW_COUNT,
  )
  const hasGrid = sortedPhotos.length > 1
  const selectedPhoto = selectedPhotoId
    ? sortedPhotos.find((photo) => photo.id === selectedPhotoId) ?? null
    : null

  // Get responsive timing based on mobile mode
  const getTransitionTiming = () => {
    return mobileMode
      ? { ...SPRING_CONFIG.gentle, duration: 0.2 }
      : SPRING_CONFIG.smooth
  }

  const selectPhoto = (photoId: string) => {
    const photo = sortedPhotos.find((candidate) => candidate.id === photoId)
    if (onUsePhotoLocation && photo) {
      onUsePhotoLocation(photo)
      return
    }
    setSelectedPhotoId(photoId)
  }

  const openPile = () => {
    if (onUsePhotoLocation && !hasGrid) {
      onUsePhotoLocation(sortedPhotos[0])
      return
    }
    onFocusPile(pile)

    if (!hasGrid) {
      setSelectedPhotoId(sortedPhotos[0].id)
      return
    }

    onActivePileChange(pile.id)
  }

  const hasFavorites = (pile.favoritePlaces?.length ?? 0) > 0

  if (sortedPhotos.length === 0) {
    const label =
      pile.favoritePlaces?.length === 1
        ? pile.favoritePlaces[0].name
        : `${pile.favoritePlaces?.length ?? 0} favorite places`

    return (
      <motion.button
        type="button"
        aria-label={`${label}. Click to zoom in.`}
        className={`favorite-place-card ${hasFavorites && (pile.favoritePlaces?.length ?? 0) > 1 ? 'is-grouped' : ''}`}
        whileHover={{ scale: HOVER_SCALES.mild, y: -2 }}
        whileTap={{ scale: 0.98 }}
        transition={{ duration: DURATIONS.hoverState / 1000 }}
        onClick={(event) => {
          event.stopPropagation()
          onNavigate(pile)
        }}
      >
        <span className="favorite-place-symbols" aria-hidden="true">
          {(pile.favoritePlaces ?? []).slice(0, 4).map((fp) => (
            <span key={fp.id}>{fp.emoji}</span>
          ))}
        </span>
      </motion.button>
    )
  }

  if (pile.kind === 'collision') {
    return (
      <motion.button
        className="city-pile collision-pile"
        type="button"
        aria-label={`${pile.photos.length} pictures. Zoom in to split this pile.`}
        whileHover={{ scale: HOVER_SCALES.mild, y: -2 }}
        whileTap={{ scale: 0.98 }}
        transition={{ duration: DURATIONS.hoverState / 1000 }}
        onClick={(event) => {
          event.stopPropagation()
          onNavigate(pile)
        }}
      >
        <span>{pile.photos.length} pics<span aria-hidden="true">📷</span></span>
      </motion.button>
    )
  }

  if (isWorldView) {
    return (
      <motion.button
        className="cluster-bubble"
        type="button"
        whileHover={{ scale: HOVER_SCALES.moderate }}
        whileTap={{ scale: 0.92 }}
        transition={{ duration: DURATIONS.hoverState / 1000 }}
        onClick={(event) => {
          event.stopPropagation()
          if (onUsePhotoLocation && hasGrid) onNavigate(pile)
          else openPile()
        }}
      >
        {pile.photos.length}
      </motion.button>
    )
  }

  return (
    <>
      <div
        className={`stack-hit-area ${pinnedOpen ? 'is-pinned' : ''}`}
        onClick={(event) => {
          event.stopPropagation()
          if (!pinnedOpen) {
            openPile()
            return
          }

          onActivePileChange(null)
        }}
        onMouseEnter={
          mobileMode
            ? undefined
            : () => {
                if (activePileId && activePileId !== pile.id) {
                  onActivePileChange(null)
                }

                setHovered(true)
              }
        }
        onMouseLeave={mobileMode ? undefined : () => setHovered(false)}
      >
        {visiblePhotos.map((photo, index) => {
          const position = getFanPosition(index, visiblePhotos.length)
          const isSelected = selectedPhotoId === photo.id
          const isDimmed = selectedPhoto && !isSelected

          return (
            <motion.button
              type="button"
              className="polaroid-button"
              aria-label={onUsePhotoLocation ? `Usa la posizione del ${photo.title || 'this memory'}` : undefined}
              title={onUsePhotoLocation ? 'Posiziona il nuovo ricordo in questo punto esatto' : undefined}
              key={photo.id}
              animate={
                open
                  ? {
                      x: position.x,
                      y: position.y,
                      rotate: position.rotate,
                      scale: isSelected ? 1.15 : 1,
                      zIndex: isSelected ? 20 : index + 1,
                    }
                  : {
                      x: index * 4,
                      y: -index * 4,
                      rotate: (index - 1) * 4,
                      scale: 1,
                      zIndex: index + 1,
                    }
              }
              transition={{
                ...getTransitionTiming(),
                opacity: { duration: 0.15 },
              }}
              onClick={(event) => {
                event.stopPropagation()
                if (onUsePhotoLocation) onUsePhotoLocation(photo)
                else openPile()
              }}
              style={{
                opacity: isDimmed ? 0.4 : 1,
              }}
              whileHover={
                !isDimmed ? { scale: isSelected ? 1.18 : 1.06, y: -4 } : undefined
              }
            >
              <PolaroidCard
                photo={photo}
                showMeta={isDetailView}
                muted={!open && zoom < 5.5}
                syncStatus={photoBackupStatuses[photo.id]}
              />
            </motion.button>
          )
        })}

        {!open && sortedPhotos.length > 1 && (
          <motion.span
            className="count-badge"
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: DURATIONS.stackExpand / 1000, ...SPRING_CONFIG.snappy }}
          >
            {sortedPhotos.length} kept here
          </motion.span>
        )}

        {open && !pinnedOpen && sortedPhotos.length > visiblePhotos.length && (
          <motion.button
            type="button"
            className="more-card"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            whileHover={{ scale: 1.05, y: -2 }}
            transition={{ duration: DURATIONS.hoverState / 1000 }}
            onClick={(event) => {
              event.stopPropagation()
              openPile()
            }}
          >
            +{sortedPhotos.length - visiblePhotos.length} more
          </motion.button>
        )}

        {hasFavorites && (
          <motion.div
            className="stack-emoji-badge"
            aria-hidden="true"
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: DURATIONS.stackExpand / 1000, ...SPRING_CONFIG.snappy }}
          >
            {(pile.favoritePlaces ?? []).slice(0, 4).map((fp) => (
              <span key={fp.id}>{fp.emoji}</span>
            ))}
            {(pile.favoritePlaces?.length ?? 0) > 4 && (
              <span className="emoji-overflow">+{pile.favoritePlaces!.length - 4}</span>
            )}
          </motion.div>
        )}
      </div>

      <PhotoGalleryModal
        lightboxOpen={Boolean(selectedPhoto)}
        onClose={() => onActivePileChange(null)}
        onSelectPhoto={selectPhoto}
        open={galleryOpen}
        photos={sortedPhotos}
        selectLocation={Boolean(onUsePhotoLocation)}
        title={onUsePhotoLocation ? 'Scegli un ricordo da cui copiare la posizione' : pile.place}
      />
      {selectedPhoto && !onUsePhotoLocation && (
        <Suspense fallback={null}>
          <PhotoLightbox
            key={selectedPhoto.id}
            canDelete={deletablePhotoIds.has(selectedPhoto.id)}
            onChangePhotoLocation={onChangePhotoLocation}
            onClose={() => setSelectedPhotoId(null)}
            onCloseGallery={() => onActivePileChange(null)}
            onDeletePhoto={onDeletePhoto}
            onSelectPhoto={selectPhoto}
            onUpdatePhotoDetails={onUpdatePhotoDetails}
            photo={selectedPhoto}
            photos={sortedPhotos}
          />
        </Suspense>
      )}
    </>
  )
}
