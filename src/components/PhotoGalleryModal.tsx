import { PhotoFavoriteButton } from './PhotoFavoriteButton'
import { usePhotoFavorites } from '../hooks/usePhotoFavorites'
import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import type { GalleryPhoto } from '../types/photo.ts'
import { formatMemoryTime } from '../utils/memoryTime.ts'
import { DURATIONS, SPRING_CONFIG } from '../utils/animationConfig.ts'
import { MemoryMedia } from './MemoryMedia.tsx'
import { DismissibleMessage } from './DismissibleMessage'
import { USERS } from '../data/mapConfig.ts'
import { UserAvatar } from './UserAvatar.tsx'

export type GalleryFilter = 'all' | 'andrea' | 'sofia' | 'favorite' | 'liked'

type PhotoGalleryModalProps = {
  allPhotos?: GalleryPhoto[]
  lightboxOpen: boolean
  onClose: () => void
  onSelectPhoto: (photoId: string) => void
  open: boolean
  photos: GalleryPhoto[]
  unseenIds?: ReadonlySet<string>
  activeFilter?: GalleryFilter
  onFilterChange?: (filter: GalleryFilter) => void
  selectLocation?: boolean
  title: string
}

export function PhotoGalleryModal({
  allPhotos,
  lightboxOpen,
  onClose,
  onSelectPhoto,
  open,
  photos,
  title,
  unseenIds,
  activeFilter = 'all',
  onFilterChange,
  selectLocation = false,
}: PhotoGalleryModalProps) {
  const { error: favoriteError, proposal, userId, pending, change } = usePhotoFavorites()
  const proposalPhotos = proposal ? {
    old: (allPhotos ?? photos).find((photo) => photo.id === proposal.oldId),
    next: (allPhotos ?? photos).find((photo) => photo.id === proposal.newId),
  } : null
  const hasUnseenFrom = (person: 'andrea' | 'sofia') => (allPhotos ?? photos).some((photo) =>
    unseenIds?.has(photo.id) && photo.postedBy?.trim().toLocaleLowerCase('it-IT').startsWith(person))
  useEffect(() => {
    if (!open) return

    const previousOverflow = document.body.style.overflow
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !lightboxOpen) onClose()
    }

    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [lightboxOpen, onClose, open])

  const heading = activeFilter === 'liked' ? 'Like'
    : activeFilter === 'favorite' ? 'ricordo preferito'
    : activeFilter === 'andrea' ? 'ricordi di Andrea'
      : activeFilter === 'sofia' ? 'ricordi di Sofia' : 'ricordi qui'
  const description = activeFilter === 'liked' ? 'Le foto a cui hai messo Mi piace.'
    : activeFilter === 'favorite' ? 'Il ricordo scelto da entrambi.'
    : activeFilter === 'andrea' ? 'I ricordi pubblicati da Andrea.'
      : activeFilter === 'sofia' ? 'I ricordi pubblicati da Sofia.'
        : photos.length ? (selectLocation ? 'Scegli una foto per usare la sua posizione esatta' : 'I punti rosa indicano i ricordi non ancora visti. Le stelle indicano i preferiti condivisi.')
          : 'Aggiungi il tuo primo ricordo o collega il cloud nelle Impostazioni.'

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="pile-gallery-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: DURATIONS.lightboxEntrance / 1000 }}
          onClick={(event) => {
            event.stopPropagation()
            if (event.target === event.currentTarget && !lightboxOpen) onClose()
          }}
        >
          <motion.section
            aria-label={`${title}: ${photos.length} ricordi`}
            aria-modal="true"
            className="pile-gallery"
            role="dialog"
            initial={{ y: 48, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 48, opacity: 0 }}
            transition={{ ...SPRING_CONFIG.smooth, duration: 0.24 }}
            onClick={(event) => event.stopPropagation()}
          >
            <header className="pile-gallery-header">
              <div>
                <p className="eyebrow">{title}</p>
                <h2>{photos.length} {heading}</h2>
                <p>{description}</p>
                {favoriteError && <DismissibleMessage key={favoriteError} role="alert" className="favorite-error">{favoriteError}</DismissibleMessage>}
              </div>
              <button
                aria-label="Chiudi la galleria dei ricordi"
                className="pile-gallery-close"
                type="button"
                onClick={onClose}
              >
                <span aria-hidden="true">&times;</span>
              </button>
            </header>
            {onFilterChange && <div className="pile-gallery-filters" role="group" aria-label="Filtra i ricordi">
              {(['andrea', 'sofia', 'liked', 'favorite'] as const).map((filter) => (
                <button key={filter} type="button" className={`pile-gallery-filter-button${activeFilter === filter ? ' is-active' : ''}`}
                  aria-pressed={activeFilter === filter}
                  aria-label={filter === 'andrea' || filter === 'sofia'
                    ? `Ricordi di ${filter === 'andrea' ? 'Andrea' : 'Sofia'}${hasUnseenFrom(filter) ? ', nuovi ricordi non ancora visti' : ''}`
                    : filter === 'liked' ? 'Like' : 'Ricordo preferito'}
                  title={filter === 'andrea' ? 'Andrea' : filter === 'sofia' ? 'Sofia' : filter === 'liked' ? 'Like' : 'Preferita'}
                  onClick={() => onFilterChange(activeFilter === filter ? 'all' : filter)}>
                  {filter === 'andrea' || filter === 'sofia'
                    ? <UserAvatar animated={false} className="pile-gallery-filter-avatar" user={USERS.find((person) => person.id === filter)!} />
                    : <svg className="pile-gallery-filter-symbol" viewBox="0 0 24 24" aria-hidden="true"><path d={filter === 'liked'
                      ? 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z'
                      : 'm12 2.6 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9L12 2.6Z'} /></svg>}
                  {(filter === 'andrea' || filter === 'sofia') && hasUnseenFrom(filter) && <span className="memory-unseen-dot pile-gallery-avatar-unseen-dot" aria-hidden="true" />}
                  {filter === 'favorite' && proposal && proposal.requestedBy !== userId && <span className="pile-gallery-filter-badge" aria-label="Una proposta da leggere">1</span>}
                </button>
              ))}
            </div>}
            {proposal && !selectLocation && <section className="favorite-proposal" aria-label="Proposta per il ricordo preferito">
              <strong>{proposal.requestedBy === userId ? 'Proposta inviata: in attesa della risposta' : 'Nuova proposta per il ricordo preferito'}</strong>
              <div className="favorite-proposal-pictures">
                <div><span>Attuale</span>{proposalPhotos?.old && <MemoryMedia src={proposalPhotos.old.src} mediaType={proposalPhotos.old.mediaType} alt={proposalPhotos.old.title || 'Preferito attuale'} />}<small>{proposalPhotos?.old?.title || 'Ricordo attuale'}</small></div>
                <span aria-hidden="true">→</span>
                <div><span>Proposto</span>{proposalPhotos?.next && <MemoryMedia src={proposalPhotos.next.src} mediaType={proposalPhotos.next.mediaType} alt={proposalPhotos.next.title || 'Nuovo preferito'} />}<small>{proposalPhotos?.next?.title || 'Nuovo ricordo'}</small></div>
              </div>
              {userId && proposal.requestedBy !== userId && <div className="favorite-proposal-actions">
                <button type="button" disabled={pending} onClick={() => void change({ action: 'reject', proposalId: proposal.id, userId })}>Rifiuta</button>
                <button type="button" disabled={pending} onClick={() => void change({ action: 'approve', proposalId: proposal.id, userId })}>Approva il cambio</button>
              </div>}
            </section>}
            <div className="pile-gallery-grid">
              {activeFilter !== 'all' && photos.length === 0 && <p className="pile-gallery-empty">
                {activeFilter === 'liked' ? 'Non hai ancora messo Mi piace a nessun ricordo.' : activeFilter === 'favorite' ? 'Non avete ancora scelto un ricordo preferito.' : `Non ci sono ricordi pubblicati da ${activeFilter === 'andrea' ? 'Andrea' : 'Sofia'}.`}
              </p>}
              {photos.map((photo, index) => (
                <motion.div
                  className="pile-gallery-item"
                  key={photo.id}
                  style={{ rotate: index % 3 === 1 ? 1.1 : index % 3 === 2 ? -0.35 : -1 }}
                  whileHover={{ rotate: 0, y: -2 }}
                  whileTap={{ scale: 0.98 }}
                >
                  <button
                    className="gallery-photo-open"
                    aria-label={`${selectLocation ? 'Usa la posizione del' : 'Apri il'} ricordo ${index + 1} di ${photos.length}${photo.title ? `: ${photo.title}` : ''}${unseenIds?.has(photo.id) ? ', non ancora visto' : ''}`}
                    type="button"
                    onClick={() => onSelectPhoto(photo.id)}
                  >
                    <span className="pile-gallery-media">
                      <MemoryMedia
                        alt={photo.title || `Ricordo ${index + 1}`}
                        mediaType={photo.mediaType}
                        src={photo.src}
                      />
                      {unseenIds?.has(photo.id) && <span className="memory-unseen-dot" title="Non ancora visto" aria-label="Non ancora visto" />}
                      {photo.mediaType === 'video' && <span className="video-badge">Video</span>}
                    </span>
                    <span className="pile-gallery-caption">
                      {photo.title && <strong>{photo.title}</strong>}
                      <small>{formatMemoryTime(photo.takenAt)}</small>
                    </span>
                  </button>
                  {!selectLocation && <PhotoFavoriteButton photoId={photo.id} photoTitle={photo.title} />}
                </motion.div>
              ))}
            </div>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
