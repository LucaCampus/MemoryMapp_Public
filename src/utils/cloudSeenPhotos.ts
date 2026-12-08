import { cloudRequest } from './cloudRequest.ts'

export async function loadCloudSeenPhotos(accessKey: string, profileId: string): Promise<Set<string>> {
  const response = await cloudRequest(`/api/seen-photos?profileId=${encodeURIComponent(profileId)}`, {
    cache: 'no-store', credentials: 'omit', headers: { Authorization: `Bearer ${accessKey}` },
  })
  if (!response.ok) throw new Error(`Could not load viewed photos (${response.status}).`)
  const payload = await response.json() as { ids?: unknown }
  if (!Array.isArray(payload.ids) || !payload.ids.every((id) => typeof id === 'string')) throw new Error('Risposta delle foto visualizzate non valida.')
  return new Set(payload.ids)
}

export async function saveCloudSeenPhoto(accessKey: string, profileId: string, id: string): Promise<void> {
  const response = await cloudRequest('/api/seen-photos', {
    method: 'PUT', credentials: 'omit',
    headers: { Authorization: `Bearer ${accessKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ profileId, id }),
  })
  if (!response.ok) throw new Error(`Could not save viewed photo (${response.status}).`)
}
