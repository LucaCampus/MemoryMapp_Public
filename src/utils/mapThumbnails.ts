import { loadPhotoThumbnail } from './photoStorage.ts'

// Decode one camera image at a time, yielding between jobs. Aborted marker jobs
// are skipped before decoding so a fast pan does not process invisible photos.
let pending: Promise<unknown> = Promise.resolve()

export function mapThumbnail(photoId: string, src: string, signal: AbortSignal): Promise<Blob> {
  const job = pending.then(async () => {
    signal.throwIfAborted()
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0))
    signal.throwIfAborted()
    return loadPhotoThumbnail(photoId, src, signal)
  })
  pending = job.catch(() => undefined)
  return job
}
