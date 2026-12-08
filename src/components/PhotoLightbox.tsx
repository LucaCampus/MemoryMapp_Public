import { PhotoFavoriteButton } from './PhotoFavoriteButton'
import { usePhotoFavorites } from '../hooks/usePhotoFavorites'
import { useSeenPhotos } from '../hooks/useSeenPhotos'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import type { GalleryPhoto } from '../types/photo.ts'
import { DURATIONS, SPRING_CONFIG } from '../utils/animationConfig.ts'
import { MemoryMedia } from './MemoryMedia.tsx'
import { ZoomableImage } from './ZoomableImage.tsx'
import { DeleteMemoryDialog } from './DeleteMemoryDialog.tsx'
import { DismissibleMessage } from './DismissibleMessage'
import { usePhotoSocial } from '../hooks/usePhotoSocial'
import { canManagePhoto } from '../../shared/photoOwner.ts'
import { StarAnimation } from './StarAnimation.tsx'

type PhotoLightboxProps = {
  backLabel?: string
  canDelete: boolean
  onChangePhotoLocation: (photoId: string) => void
  onClose: () => void
  onCloseGallery: () => void
  onDeletePhoto: (photoId: string) => void
  onSelectPhoto: (photoId: string) => void
  onUpdatePhotoDetails: (photoId: string, title: string, description: string) => void
  photo: GalleryPhoto
  photos: GalleryPhoto[]
}

export function PhotoLightbox({
  backLabel = 'Torna alla mappa',
  canDelete,
  onChangePhotoLocation,
  onClose,
  onCloseGallery,
  onDeletePhoto,
  onSelectPhoto,
  onUpdatePhotoDetails,
  photo,
  photos,
}: PhotoLightboxProps) {
  const { error: favoriteError } = usePhotoFavorites()
  const { userId, summaries, details, pendingIds, error: socialError, refreshDetail, change: changeSocial } = usePhotoSocial()
  const { markSeen } = useSeenPhotos()
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null)
  const [editingDetails, setEditingDetails] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [comment, setComment] = useState('')
  const [starAnimationKey, setStarAnimationKey] = useState(0)
  const photoIndex = photos.findIndex((candidate) => candidate.id === photo.id)
  const canManage = canManagePhoto(photo.postedBy, userId)
  const social = details.get(photo.id)
  const summary = summaries.get(photo.id)
  const likes = social?.likes ?? summary?.likes ?? []
  const liked = Boolean(userId && likes.includes(userId))

  useEffect(() => {
    void refreshDetail(photo.id)
    const poll = window.setInterval(() => void refreshDetail(photo.id), 15_000)
    return () => window.clearInterval(poll)
  }, [photo.id, refreshDetail])

  useEffect(() => {
    const navigate = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return

      const nextPhoto = photos[photoIndex + (event.key === 'ArrowRight' ? 1 : -1)]
      if (!nextPhoto) return
      event.preventDefault()
      onSelectPhoto(nextPhoto.id)
    }

    window.addEventListener('keydown', navigate)
    return () => window.removeEventListener('keydown', navigate)
  }, [onClose, onSelectPhoto, photoIndex, photos])

  const finishSwipe = (clientX: number, clientY: number) => {
    const start = swipeStartRef.current
    swipeStartRef.current = null
    if (!start) return

    const deltaX = clientX - start.x
    const deltaY = clientY - start.y
    if (deltaY > 72 && deltaY > Math.abs(deltaX) * 1.2) {
      onClose()
      return
    }
    if (photoIndex < 0) return
    if (Math.abs(deltaX) < 48 || Math.abs(deltaX) <= Math.abs(deltaY)) return

    const nextPhoto = photos[photoIndex + (deltaX < 0 ? 1 : -1)]
    if (nextPhoto) onSelectPhoto(nextPhoto.id)
  }

  return createPortal(
    <AnimatePresence>
      <motion.div
        className="lightbox"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: DURATIONS.lightboxEntrance / 1000 }}
        onClick={onClose}
      >
        <motion.article
          className="lightbox-card"
          initial={{ y: 24, scale: 0.96 }}
          animate={{ y: 0, scale: 1 }}
          exit={{ y: 24, scale: 0.96 }}
          transition={{ duration: DURATIONS.lightboxEntrance / 1000, ...SPRING_CONFIG.smooth }}
          onClick={(event) => event.stopPropagation()}
        >
          <div
            className="lightbox-media"
            onTouchStart={(event) => {
              if (event.touches.length !== 1) {
                swipeStartRef.current = null
                return
              }
              const touch = event.changedTouches[0]
              swipeStartRef.current = touch ? { x: touch.clientX, y: touch.clientY } : null
            }}
            onTouchEnd={(event) => {
              const touch = event.changedTouches[0]
              if (!touch || event.touches.length > 0) return
              finishSwipe(touch.clientX, touch.clientY)
            }}
            onTouchCancel={() => { swipeStartRef.current = null }}
          >
            {photo.mediaType === 'video'
              ? <MemoryMedia src={photo.src} onViewed={() => markSeen(photo.id)} mediaType="video"
                  alt={photo.title || 'Ricordo'} controls />
              : <ZoomableImage key={photo.id} src={photo.src} alt={photo.title || 'Ricordo'}
                  onLoad={() => markSeen(photo.id)} />}
            {starAnimationKey > 0 && <StarAnimation key={starAnimationKey} onComplete={() => setStarAnimationKey(0)} />}
            {photos.length > 1 && (
              <span className="lightbox-position" aria-live="polite">
                {photoIndex + 1} / {photos.length}
              </span>
            )}
          </div>
          {editingDetails ? (
            <PhotoDetailsEditor
              key={photo.id}
              photo={photo}
              onCancel={() => setEditingDetails(false)}
              onSave={(title, description) => {
                onUpdatePhotoDetails(photo.id, title, description)
                setEditingDetails(false)
              }}
            />
          ) : (
            <div className="lightbox-details">
              <p className="eyebrow">{photo.place || 'Posizione non impostata'}</p>
              <p className="lightbox-posted-by">
                Pubblicato da <strong>{photo.postedBy ?? 'Utente sconosciuto'}</strong>
              </p>
              {photo.title && <h2>{photo.title}</h2>}
              {photo.description && <p className="lightbox-description">{photo.description}</p>}
            </div>
          )}
          <section className="lightbox-social" aria-label="Mi piace, commenti e preferito">
            <div className="lightbox-social-header">
              <button type="button" className={liked ? 'is-liked' : ''} aria-pressed={liked}
                aria-label={liked ? 'Rimuovi il tuo like' : 'Metti like'}
                title={liked ? 'Rimuovi il tuo like' : 'Metti like'}
                disabled={!userId || pendingIds.has(photo.id)}
                onClick={() => {
                  if (!userId) return
                  void changeSocial({ action: liked ? 'unlike' : 'like', id: photo.id, userId })
                }}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z" /></svg>
              </button>
              <PhotoFavoriteButton photoId={photo.id} photoTitle={photo.title} compact
                onSelected={() => setStarAnimationKey((key) => key + 1)} />
            </div>
            {favoriteError && <DismissibleMessage key={favoriteError} role="alert" className="favorite-error">{favoriteError}</DismissibleMessage>}
            {socialError && <DismissibleMessage key={socialError} role="alert">{socialError}</DismissibleMessage>}
            <strong className="lightbox-comments-title">Commenti</strong>
            <div className="lightbox-comments" aria-label="Commenti">
              {social?.comments.map((item) => <article key={item.id}>
                <strong>{item.userId === 'andrea' ? 'Andrea' : 'Sofia'}</strong>
                <span>{item.body}</span>
                {item.userId === userId && <button type="button" disabled={pendingIds.has(photo.id)}
                  aria-label="Rimuovi il tuo commento"
                  onClick={() => userId && void changeSocial({ action: 'delete-comment', id: photo.id, userId, commentId: item.id })}>×</button>}
              </article>)}
              {social?.comments.length === 0 && <p>Ancora nessun commento.</p>}
            </div>
            <form onSubmit={async (event) => {
              event.preventDefault()
              if (!userId || !comment.trim()) return
              if (await changeSocial({ action: 'comment', id: photo.id, userId, body: comment.trim() })) setComment('')
            }}>
              <input aria-label="Scrivi un commento" placeholder="Scrivi un commento..." maxLength={500}
                value={comment} onChange={(event) => setComment(event.target.value)} />
              <button type="submit" disabled={!comment.trim() || !userId || pendingIds.has(photo.id)}>Invia</button>
            </form>
          </section>
          <div className="lightbox-actions">
            <motion.button type="button" whileHover={{ scale: 1.05 }} onClick={onClose}>
              {backLabel}
            </motion.button>
            {!editingDetails && canDelete && canManage && (
              <motion.button
                type="button"
                className="secondary"
                whileHover={{ scale: 1.05 }}
                onClick={() => {
                  onChangePhotoLocation(photo.id)
                  onClose()
                  onCloseGallery()
                }}
              >
                Cambia posizione
              </motion.button>
            )}
            {!editingDetails && canDelete && canManage && (
              <motion.button
                type="button"
                className="secondary"
                whileHover={{ scale: 1.05 }}
                onClick={() => setEditingDetails(true)}
              >
                Modifica dettagli
              </motion.button>
            )}
            {canDelete && canManage && (
              <motion.button
                type="button"
                className="danger"
                whileHover={{ scale: 1.05 }}
                onClick={() => setConfirmingDelete(true)}
              >
                Elimina ricordo
              </motion.button>
            )}
          </div>
        </motion.article>
        {confirmingDelete && (
          <DeleteMemoryDialog
            memoryTitle={photo.title || 'Ricordo senza titolo'}
            onCancel={() => setConfirmingDelete(false)}
            onConfirm={() => {
              setConfirmingDelete(false)
              onDeletePhoto(photo.id)
              onClose()
            }}
          />
        )}
      </motion.div>
    </AnimatePresence>,
    document.body,
  )
}

function PhotoDetailsEditor({
  photo,
  onCancel,
  onSave,
}: {
  photo: GalleryPhoto
  onCancel: () => void
  onSave: (title: string, description: string) => void
}) {
  const [title, setTitle] = useState(photo.title)
  const [description, setDescription] = useState(photo.description)

  return (
    <form
      className="photo-details-editor"
      aria-label="Modifica i dettagli del ricordo"
      onSubmit={(event) => {
        event.preventDefault()
        onSave(title, description)
      }}
    >
      <p className="eyebrow">{photo.place}</p>
      <label>
        <span>Titolo <small>facoltativo</small></span>
        <input
          autoFocus
          maxLength={160}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Aggiungi un titolo"
          type="text"
          value={title}
        />
      </label>
      <label>
        <span>Descrizione <small>facoltativa</small></span>
        <textarea
          maxLength={500}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="Scrivi una breve descrizione"
          rows={3}
          value={description}
        />
      </label>
      <div className="photo-details-editor-actions">
        <button type="button" className="secondary" onClick={onCancel}>Annulla</button>
        <button type="submit">Salva dettagli</button>
      </div>
    </form>
  )
}
