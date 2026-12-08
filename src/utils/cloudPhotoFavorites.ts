import { cloudRequest } from './cloudRequest.ts'

export type FavoriteProposal = {
  id: string
  oldId: string
  newId: string
  requestedBy: 'andrea' | 'sofia'
  createdAt: string
}
export type FavoriteState = { favoriteId: string | null; proposal: FavoriteProposal | null }
export type FavoriteAction =
  | { action: 'select'; photoId: string; userId: string }
  | { action: 'approve' | 'reject'; proposalId: string; userId: string }

async function favoriteRequest(accessKey: string, action?: FavoriteAction): Promise<FavoriteState> {
  const response = await cloudRequest('/api/photo-favorites', {
    method: action ? 'POST' : 'GET', cache: 'no-store', credentials: 'omit',
    headers: { Authorization: `Bearer ${accessKey}`, ...(action ? { 'Content-Type': 'application/json' } : {}) },
    ...(action ? { body: JSON.stringify(action) } : {}),
  })
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { error?: string } | null
    throw new Error(payload?.error || 'Impossibile aggiornare il ricordo preferito. Riprova.')
  }
  const state = await response.json() as FavoriteState
  if ((state.favoriteId !== null && typeof state.favoriteId !== 'string') ||
    (state.proposal !== null && (!state.proposal || typeof state.proposal.id !== 'string'))) {
    throw new Error('Risposta del ricordo preferito non valida.')
  }
  return state
}

export const loadPhotoFavorites = (key: string) => favoriteRequest(key)
export const changePhotoFavorite = (key: string, action: FavoriteAction) => favoriteRequest(key, action)
