export const CLOUD_IMAGE_MAX_EDGE = 2048
export const CLOUD_IMAGE_MAX_BYTES = 4_000_000

const OUTPUT_TYPE = 'image/webp'
const OUTPUT_QUALITIES = [0.84, 0.76, 0.68]
const MAX_RESIZE_ATTEMPTS = 4

export async function createPhotoThumbnail(image: Blob): Promise<Blob> {
  const decoded = await decodeImage(new File([image], 'thumbnail-source', { type: image.type }))
  let canvas: HTMLCanvasElement | undefined
  try {
    const { width, height } = fitWithinEdge(decoded.width, decoded.height, 320)
    canvas = renderToCanvas(decoded.source, width, height)
    return await encodeCanvas(canvas, OUTPUT_TYPE, 0.72)
  } finally {
    decoded.close()
    if (canvas) { canvas.width = 0; canvas.height = 0 }
  }
}

export type CloudImage = {
  blob: Blob
  height: number
  originalSize: number
  width: number
}

/**
 * Produces a display-quality cloud copy. The source File is never modified and
 * should remain in IndexedDB as the local original. EXIF must be extracted
 * before calling this function because canvas encoding intentionally removes it.
 */
export async function createCloudImage(file: File): Promise<CloudImage> {
  const decoded = await decodeImage(file)

  try {
    let dimensions = fitWithinEdge(decoded.width, decoded.height, CLOUD_IMAGE_MAX_EDGE)
    let lastBlob: Blob | null = null

    for (let resizeAttempt = 0; resizeAttempt < MAX_RESIZE_ATTEMPTS; resizeAttempt += 1) {
      const canvas = renderToCanvas(decoded.source, dimensions.width, dimensions.height)

      try {
        for (const quality of OUTPUT_QUALITIES) {
          const blob = await encodeCanvas(canvas, OUTPUT_TYPE, quality)
          lastBlob = blob

          if (blob.size <= CLOUD_IMAGE_MAX_BYTES) {
            return {
              blob,
              height: dimensions.height,
              originalSize: file.size,
              width: dimensions.width,
            }
          }
        }
      } finally {
        canvas.width = 0
        canvas.height = 0
      }

      dimensions = fitWithinEdge(
        dimensions.width,
        dimensions.height,
        Math.max(640, Math.floor(Math.max(dimensions.width, dimensions.height) * 0.8)),
      )
    }

    throw new Error(
      `Could not compress this photo below ${formatMegabytes(CLOUD_IMAGE_MAX_BYTES)} MB` +
        (lastBlob ? ` (smallest result: ${formatMegabytes(lastBlob.size)} MB)` : ''),
    )
  } finally {
    decoded.close()
  }
}

export function fitWithinEdge(width: number, height: number, maxEdge: number) {
  if (width <= 0 || height <= 0 || maxEdge <= 0) {
    throw new Error('Le dimensioni dell’immagine devono essere positive')
  }

  const scale = Math.min(1, maxEdge / Math.max(width, height))

  return {
    height: Math.max(1, Math.round(height * scale)),
    width: Math.max(1, Math.round(width * scale)),
  }
}

type DecodedImage = {
  close: () => void
  height: number
  source: CanvasImageSource
  width: number
}

async function decodeImage(file: File): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })

      return {
        close: () => bitmap.close(),
        height: bitmap.height,
        source: bitmap,
        width: bitmap.width,
      }
    } catch {
      // Availability does not guarantee that this particular camera photo can
      // be decoded. Try the browser's image-element decoder before failing.
    }
  }

  return decodeWithImageElement(file)
}

function decodeWithImageElement(file: File): Promise<DecodedImage> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const image = new Image()

    image.onload = () => {
      resolve({
        close: () => {
          image.onload = null
          image.onerror = null
          image.removeAttribute('src')
          URL.revokeObjectURL(url)
        },
        height: image.naturalHeight,
        source: image,
        width: image.naturalWidth,
      })
    }
    image.onerror = () => {
      image.onload = null
      image.onerror = null
      URL.revokeObjectURL(url)
      reject(new Error(`Could not read ${file.name} on this device. If it is already shared, use Restore from cloud. Otherwise, import a JPEG copy.`))
    }
    image.src = url
  })
}

function renderToCanvas(source: CanvasImageSource, width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height

  const context = canvas.getContext('2d', { alpha: false })
  if (!context) throw new Error('L’elaborazione delle immagini non è disponibile')

  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, 0, 0, width, height)

  return canvas
}

async function encodeCanvas(canvas: HTMLCanvasElement, type: string, quality: number) {
  let blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality))

  // Unsupported canvas formats silently become PNG, where quality has no effect.
  // Use JPEG for photos when the browser cannot encode WebP (including iOS).
  if (type === OUTPUT_TYPE && blob && blob.type !== type) {
    blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
  }

  if (!blob) throw new Error('Impossibile preparare la foto per il caricamento nel cloud')
  return blob
}

function formatMegabytes(bytes: number) {
  return (bytes / 1024 / 1024).toFixed(1)
}

