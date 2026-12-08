import type { MediaType } from '../types/media'
import { isVideoMedia } from '../types/media'
import { videoPreviewSrc } from '../utils/videoPreview'

type MemoryMediaProps = {
  alt: string
  className?: string
  controls?: boolean
  mediaType?: MediaType
  onViewed?: () => void
  onMetadata?: (duration: number) => void
  src: string
}

export function MemoryMedia({
  alt,
  className,
  controls = false,
  mediaType,
  src,
  onViewed,
  onMetadata,
}: MemoryMediaProps) {
  if (isVideoMedia(mediaType)) {
    return (
      <video
        aria-label={alt}
        className={className}
        controls={controls}
        muted={!controls}
        playsInline
        preload="metadata"
        src={controls ? src : videoPreviewSrc(src)}
        onLoadedData={onViewed}
        onLoadedMetadata={(event) => onMetadata?.(event.currentTarget.duration)}
      />
    )
  }

  return <img onLoad={onViewed} className={className} src={src} alt={alt} loading="lazy" decoding="async" />
}
