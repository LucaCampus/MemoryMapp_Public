import { cloudRequest } from './cloudRequest.ts'

export type PhotoUserId = 'andrea' | 'sofia'
export type PhotoComment = { id: string; userId: PhotoUserId; body: string; createdAt: string }
export type PhotoSocial = { id: string; likes: PhotoUserId[]; comments: PhotoComment[] }
export type PhotoSocialSummary = { id: string; likes: PhotoUserId[]; commentCount: number }
export type PhotoSocialAction =
  | { action: 'like' | 'unlike'; id: string; userId: PhotoUserId }
  | { action: 'comment'; id: string; userId: PhotoUserId; body: string }
  | { action: 'delete-comment'; id: string; userId: PhotoUserId; commentId: string }

async function requestSocial(key: string, path: string, action?: PhotoSocialAction) {
  const response = await cloudRequest(path, {
    cache: 'no-store', credentials: 'omit', method: action ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${key}`, ...(action ? { 'Content-Type': 'application/json' } : {}) },
    ...(action ? { body: JSON.stringify(action) } : {}),
  })
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { error?: string } | null
    throw new Error(payload?.error || 'Impossibile aggiornare like e commenti.')
  }
  return response.json()
}

export async function loadPhotoSocialSummaries(key: string): Promise<PhotoSocialSummary[]> {
  const payload = await requestSocial(key, '/api/photo-social') as { photos?: PhotoSocialSummary[] }
  if (!Array.isArray(payload.photos)) throw new Error('Risposta dei like non valida.')
  return payload.photos
}

export async function loadPhotoSocial(key: string, id: string): Promise<PhotoSocial> {
  const payload = await requestSocial(key, `/api/photo-social?id=${encodeURIComponent(id)}`) as { photo?: PhotoSocial }
  if (!payload.photo || !Array.isArray(payload.photo.comments) || !Array.isArray(payload.photo.likes)) throw new Error('Risposta dei commenti non valida.')
  return payload.photo
}

export async function changePhotoSocial(key: string, action: PhotoSocialAction): Promise<PhotoSocial> {
  const payload = await requestSocial(key, '/api/photo-social', action) as { photo?: PhotoSocial }
  if (!payload.photo || !Array.isArray(payload.photo.comments) || !Array.isArray(payload.photo.likes)) throw new Error('Risposta dei commenti non valida.')
  return payload.photo
}
