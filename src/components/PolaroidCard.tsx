import { useState } from 'react'
import { motion } from 'framer-motion'
import type { Photo } from '../types/photo'
import { SPRING_CONFIG, DURATIONS, HOVER_SCALES, SHADOW_ELEVATIONS } from '../utils/animationConfig'
import type { BackupStatus } from '../utils/photoStorage'
import { PhotoSyncBadge } from './PhotoSyncBadge'
import { MemoryMedia } from './MemoryMedia'
import { MapPhotoThumbnail } from './MapPhotoThumbnail'

type PolaroidCardProps = {
  photo: Photo
  showMeta: boolean
  muted: boolean
  syncStatus: BackupStatus | undefined
}

export function PolaroidCard({ photo, showMeta, muted, syncStatus }: PolaroidCardProps) {
  const [isHovered, setIsHovered] = useState(false)

  return (
    <motion.article
      className={`polaroid-card ${muted ? 'is-muted' : ''}`}
      initial={{ opacity: 0, scale: 0.92 }}
      animate={{ opacity: 1, scale: 1 }}
      onMouseEnter={() => !muted && setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      whileHover={
        !muted
          ? {
              scale: HOVER_SCALES.subtle,
              y: -2,
              boxShadow: SHADOW_ELEVATIONS.medium,
            }
          : undefined
      }
      style={{
        boxShadow: isHovered && !muted ? SHADOW_ELEVATIONS.medium : SHADOW_ELEVATIONS.subtle,
      }}
      transition={{
        default: SPRING_CONFIG.snappy,
        boxShadow: { duration: DURATIONS.hoverState / 1000 },
      }}
    >
      <div className="photo-frame" style={{ backgroundColor: photo.tone }}>
        {photo.mediaType === 'video' ? <MemoryMedia
          src={photo.src}
          mediaType={photo.mediaType}
          alt={photo.title || 'Ricordo'}
        /> : <MapPhotoThumbnail id={photo.id} src={photo.src} alt={photo.title || 'Ricordo'} />}
        {photo.mediaType === 'video' && <span className="video-badge">▶ Video</span>}
        <PhotoSyncBadge status={syncStatus} />
      </div>
      {photo.title && (
        <motion.div
          className="photo-caption"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.08, duration: DURATIONS.instant / 1000 }}
        >
          <strong>{photo.title}</strong>
        </motion.div>
      )}
      {showMeta && (
        <motion.div
          className="photo-meta"
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.12, duration: DURATIONS.instant / 1000 }}
        >
          <strong>{photo.place}</strong>
          <span>{new Date(photo.takenAt).toLocaleDateString('it-IT')}</span>
        </motion.div>
      )}
    </motion.article>
  )
}
