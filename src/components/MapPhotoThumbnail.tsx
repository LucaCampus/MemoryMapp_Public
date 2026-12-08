import { useEffect, useState } from 'react'
import { mapThumbnail } from '../utils/mapThumbnails'

export function MapPhotoThumbnail({ id, src, alt }: { id: string; src: string; alt: string }) {
  const [preview, setPreview] = useState<{ source: string; url: string } | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    let objectUrl: string | undefined
    void mapThumbnail(id, src, controller.signal).then((blob) => {
      if (controller.signal.aborted) return
      objectUrl = URL.createObjectURL(blob)
      setPreview({ source: src, url: objectUrl })
    }).catch(() => {
      if (!controller.signal.aborted) setPreview({ source: src, url: src })
    })
    return () => {
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [id, src])

  return preview?.source === src
    ? <img src={preview.url} alt={alt} decoding="async" loading="lazy" />
    : <span className="map-thumbnail-placeholder" role="img" aria-label={alt} />
}
