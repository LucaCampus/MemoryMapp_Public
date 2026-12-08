import type {
  CloudErrorResponse,
  CloudPhoto,
  CloudPhotoListResponse,
  CloudPhotoUploadResponse,
} from '../../shared/cloudPhoto.ts'
import { cloudRequest } from './cloudRequest.ts'

const PHOTOS_PATH = '/api/photos'
const UPLOAD_PATH = '/api/photos/upload'
const DETAILS_PATH = '/api/photos/details'
const IMAGE_PATH = '/api/photos/image'
const DELETE_PATH = '/api/photos/delete'
const MAX_CLOUD_MEDIA_BYTES = 250_000_000
const MAX_DIRECT_UPLOAD_BYTES = 4_200_000
const UPLOAD_CHUNK_BYTES = 4_000_000

export type UploadProgress = { uploadedBytes: number; totalBytes: number; chunked: boolean }

export class CloudPhotoStorageError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'CloudPhotoStorageError'
    this.status = status
  }

  get isUnauthorized() {
    return this.status === 401
  }
}

function accessHeaders(accessKey: string): Headers {
  const key = accessKey.trim()
  if (!key) throw new CloudPhotoStorageError('Inserisci la chiave di accesso a MapMemory.', 401)

  return new Headers({ Authorization: `Bearer ${key}` })
}

async function errorFromResponse(response: Response): Promise<CloudPhotoStorageError> {
  let message = `Cloud request failed (${response.status}).`

  try {
    const payload = (await response.json()) as Partial<CloudErrorResponse>
    if (typeof payload.error === 'string' && payload.error.trim()) message = payload.error
  } catch {
    // The server may return an empty or non-JSON error response.
  }

  const path = response.url ? new URL(response.url).pathname : ''
  const requestId = response.headers.get('X-Upload-Request-Id')
  const context = `${path ? `${path}: ` : ''}${message}${requestId ? ` (request ${requestId})` : ''}`
  return new CloudPhotoStorageError(context, response.status)
}

async function requireOk(response: Response): Promise<Response> {
  if (!response.ok) throw await errorFromResponse(response)
  return response
}

export async function listCloudPhotos(accessKey: string): Promise<CloudPhoto[]> {
  return (await listCloudPhotoInventory(accessKey)).photos
}

export async function listCloudPhotoInventory(accessKey: string): Promise<CloudPhotoListResponse> {
  const response = await requireOk(
    await cloudRequest(PHOTOS_PATH, {
      cache: 'no-store',
      credentials: 'omit',
      headers: accessHeaders(accessKey),
    }),
  )
  const payload = (await response.json()) as CloudPhotoListResponse
  if (!Array.isArray(payload?.photos)) {
    throw new Error('La risposta dell’elenco foto nel cloud non contiene le foto.')
  }
  return payload
}

export async function verifyCloudAccess(accessKey: string): Promise<void> {
  const response = await requireOk(await cloudRequest('/api/cloud-access', {
    cache: 'no-store',
    credentials: 'omit',
    headers: accessHeaders(accessKey),
  }))
  const payload = await response.json() as { authorized?: boolean } | null
  if (payload?.authorized !== true) {
    throw new CloudPhotoStorageError('Cloud access could not be verified. Reload the app and retry.', 502)
  }
}

export async function uploadCloudPhoto(
  accessKey: string,
  photo: CloudPhoto,
  cloudMedia: Blob,
  onProgress?: (progress: UploadProgress) => void,
  userId?: string | null,
): Promise<CloudPhoto> {
  if (
    (!cloudMedia.type.startsWith('image/') && !cloudMedia.type.startsWith('video/'))
    || cloudMedia.size === 0
  ) {
    throw new CloudPhotoStorageError('The cloud copy must be a non-empty image or video.', 400)
  }
  if (cloudMedia.size > MAX_CLOUD_MEDIA_BYTES) {
    throw new CloudPhotoStorageError('Cloud media must be 250 MB or smaller.', 413)
  }

  const metadata: CloudPhoto = {
    ...photo,
    imageSize: cloudMedia.size,
    mimeType: cloudMedia.type,
  }
  if (cloudMedia.size > MAX_DIRECT_UPLOAD_BYTES) {
    const session = crypto.randomUUID()
    const chunkCount = Math.ceil(cloudMedia.size / UPLOAD_CHUNK_BYTES)
    onProgress?.({ uploadedBytes: 0, totalBytes: cloudMedia.size, chunked: true })
    try {
      for (let index = 0; index < chunkCount; index += 1) {
        const chunk = cloudMedia.slice(index * UPLOAD_CHUNK_BYTES, (index + 1) * UPLOAD_CHUNK_BYTES)
        await requireOk(await cloudRequest(
          `${UPLOAD_PATH}?action=chunk&id=${encodeURIComponent(photo.id)}&session=${session}&index=${index}`,
          { body: chunk, credentials: 'omit', headers: accessHeaders(accessKey), method: 'POST' },
          120_000,
        ))
        onProgress?.({ uploadedBytes: Math.min((index + 1) * UPLOAD_CHUNK_BYTES, cloudMedia.size), totalBytes: cloudMedia.size, chunked: true })
      }
      const headers = accessHeaders(accessKey)
      headers.set('Content-Type', 'application/json')
      if (userId) headers.set('X-Mapmemory-User', userId)
      const response = await requireOk(await cloudRequest(`${UPLOAD_PATH}?action=complete`, {
        body: JSON.stringify({ ...metadata, chunkCount, chunkSession: session }),
        credentials: 'omit',
        headers,
        method: 'POST',
      }, 120_000))
      return ((await response.json()) as CloudPhotoUploadResponse).photo
    } catch (error) {
      await cloudRequest(`${UPLOAD_PATH}?action=abort&id=${encodeURIComponent(photo.id)}&session=${session}`, {
        credentials: 'omit', headers: accessHeaders(accessKey), method: 'POST',
      }).catch(() => undefined)
      throw error
    }
  }
  const form = new FormData()
  onProgress?.({ uploadedBytes: 0, totalBytes: cloudMedia.size, chunked: false })
  form.set('image', cloudMedia, metadata.originalName)
  form.set('metadata', JSON.stringify(metadata))

  const uploadHeaders = accessHeaders(accessKey)
  if (userId) uploadHeaders.set('X-Mapmemory-User', userId)
  const response = await requireOk(
    await cloudRequest(UPLOAD_PATH, {
      body: form,
      credentials: 'omit',
      headers: uploadHeaders,
      method: 'POST',
    }, 120_000),
  )
  const payload = (await response.json()) as CloudPhotoUploadResponse
  onProgress?.({ uploadedBytes: cloudMedia.size, totalBytes: cloudMedia.size, chunked: false })
  return payload.photo
}

export async function updateCloudPhotoDetails(
  accessKey: string,
  id: string,
  title: string,
  description: string,
  userId?: string | null,
): Promise<CloudPhoto> {
  const headers = accessHeaders(accessKey)
  headers.set('Content-Type', 'application/json')
  const response = await requireOk(await cloudRequest(DETAILS_PATH, {
    body: JSON.stringify({ id, title, description, userId }),
    credentials: 'omit',
    headers,
    method: 'PATCH',
  }))
  return ((await response.json()) as CloudPhotoUploadResponse).photo
}

export async function updateCloudPhotoMetadata(
  accessKey: string,
  photo: CloudPhoto,
  userId?: string | null,
): Promise<CloudPhoto> {
  const headers = accessHeaders(accessKey)
  headers.set('Content-Type', 'application/json')
  const { id, title, description, kind, lat, lng, city, place, reason, takenAt, tone } = photo
  const response = await requireOk(await cloudRequest(DETAILS_PATH, {
    body: JSON.stringify({ action: 'update-metadata', id, title, description, kind, lat, lng, city, place, reason, takenAt, tone, userId }),
    credentials: 'omit', headers, method: 'PATCH',
  }))
  return ((await response.json()) as CloudPhotoUploadResponse).photo
}

export async function setCloudPhotoPublisher(
  accessKey: string,
  id: string,
  userId: 'andrea' | 'sofia',
  ownerId: 'andrea' | 'sofia',
): Promise<CloudPhoto> {
  const headers = accessHeaders(accessKey)
  headers.set('Content-Type', 'application/json')
  const response = await requireOk(await cloudRequest(DETAILS_PATH, {
    body: JSON.stringify({ action: 'set-owner', id, userId, ownerId }),
    credentials: 'omit',
    headers,
    method: 'PATCH',
  }))
  return ((await response.json()) as { photo: CloudPhoto }).photo
}

export async function downloadCloudImage(accessKey: string, id: string, photo?: CloudPhoto): Promise<Blob> {
  if (photo?.chunkCount) {
    const chunks: Blob[] = []
    for (let index = 0; index < photo.chunkCount; index += 1) {
      const response = await requireOk(await cloudRequest(`${IMAGE_PATH}?id=${encodeURIComponent(id)}&chunk=${index}`, {
        cache: 'no-store', credentials: 'omit', headers: accessHeaders(accessKey),
      }, 120_000))
      chunks.push(await response.blob())
    }
    const media = new Blob(chunks, { type: photo.mimeType })
    if (media.size !== photo.imageSize) throw new Error('Il file nel cloud è incompleto. La copia locale è stata conservata.')
    return media
  }
  const response = await requireOk(
    await cloudRequest(`${IMAGE_PATH}?id=${encodeURIComponent(id)}`, {
      cache: 'no-store',
      credentials: 'omit',
      headers: accessHeaders(accessKey),
    }),
  )
  return response.blob()
}

export async function deleteCloudPhoto(accessKey: string, id: string): Promise<void> {
  await requireOk(
    await cloudRequest(`${DELETE_PATH}?id=${encodeURIComponent(id)}`, {
      credentials: 'omit',
      headers: accessHeaders(accessKey),
      method: 'DELETE',
    }),
  )
}
