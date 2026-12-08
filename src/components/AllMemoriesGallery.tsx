import { useSeenPhotos } from '../hooks/useSeenPhotos'
import { lazy, Suspense, useMemo, useState } from 'react'
import type { GalleryPhoto, Photo } from '../types/photo'
import type { UnplacedPhoto } from '../utils/importPhotos'
import { PhotoGalleryModal, type GalleryFilter } from './PhotoGalleryModal'
import { usePhotoFavorites } from '../hooks/usePhotoFavorites'
import { usePhotoSocial } from '../hooks/usePhotoSocial'
import { photoOwnerId } from '../../shared/photoOwner'
import { compareMemoryTimes } from '../utils/memoryTime'

const PhotoLightbox = lazy(() => import('./PhotoLightbox').then((module) => ({ default: module.PhotoLightbox })))

type AllMemoriesGalleryProps = {
  placedPhotos: Photo[]
  unplacedPhotos: UnplacedPhoto[]
  onClose: () => void
  onChangePhotoLocation: (id: string) => void
  onDeletePhoto: (id: string) => void
  onUpdatePhotoDetails: (id: string, title: string, description: string) => void
}

export function AllMemoriesGallery({
  placedPhotos, unplacedPhotos, onClose, onChangePhotoLocation, onDeletePhoto, onUpdatePhotoDetails,
}: AllMemoriesGalleryProps) {
  const { seenIds } = useSeenPhotos()
  const { favoriteId } = usePhotoFavorites()
  const { summaries, userId } = usePhotoSocial()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [filter, setFilter] = useState<GalleryFilter>('all')
  const photos = useMemo<GalleryPhoto[]>(() => {
    const byId = new Map<string, GalleryPhoto>(placedPhotos.map((photo) => [photo.id, photo]))
    for (const photo of unplacedPhotos) byId.set(photo.id, photo)
    return [...byId.values()].sort((a, b) =>
      compareMemoryTimes(a.takenAt, b.takenAt) || a.id.localeCompare(b.id))
  }, [placedPhotos, unplacedPhotos])
  const selectedPhoto = photos.find((photo) => photo.id === selectedId)
  const unseenIds = new Set(photos.filter((photo) =>
    photoOwnerId(photo.postedBy) !== userId && !seenIds.has(photo.id)).map((photo) => photo.id))
  const visiblePhotos = photos.filter((photo) => {
    if (filter === 'favorite') return photo.id === favoriteId
    if (filter === 'liked') return Boolean(userId && summaries.get(photo.id)?.likes.includes(userId))
    if (filter === 'all') return true
    return photo.postedBy?.trim().toLocaleLowerCase('it-IT').startsWith(filter) ?? false
  })

  return (
    <>
      <PhotoGalleryModal
        allPhotos={photos}
        open
        title="Tutti i ricordi"
        photos={visiblePhotos}
        unseenIds={unseenIds}
        activeFilter={filter}
        onFilterChange={setFilter}
        lightboxOpen={Boolean(selectedPhoto)}
        onClose={onClose}
        onSelectPhoto={setSelectedId}
      />
      {selectedPhoto && (
        <Suspense fallback={<p className="gallery-loading" role="status">Apertura del ricordo...</p>}>
          <PhotoLightbox
            key={selectedPhoto.id}
            backLabel="Torna a tutti i ricordi"
            canDelete
            photo={selectedPhoto}
            photos={photos}
            onSelectPhoto={setSelectedId}
            onClose={() => setSelectedId(null)}
            onCloseGallery={onClose}
            onChangePhotoLocation={onChangePhotoLocation}
            onDeletePhoto={onDeletePhoto}
            onUpdatePhotoDetails={onUpdatePhotoDetails}
          />
        </Suspense>
      )}
    </>
  )
}
