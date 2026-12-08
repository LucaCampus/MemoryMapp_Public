import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { readCloudAccessKey } from '../utils/cloudCredentials.ts'
import { changePhotoFavorite, loadPhotoFavorites, type FavoriteAction, type FavoriteProposal, type FavoriteState } from '../utils/cloudPhotoFavorites.ts'

type PhotoFavorites = {
  userId: string | null
  favoriteId: string | null
  proposal: FavoriteProposal | null
  pending: boolean
  error: string | null
  change: (action: FavoriteAction) => Promise<boolean>
}
export const PhotoFavoritesContext = createContext<PhotoFavorites>({
  userId: null, favoriteId: null, proposal: null, pending: false, error: null, change: async () => false,
})
export const usePhotoFavorites = () => useContext(PhotoFavoritesContext)

export function useSharedPhotoFavorites(userId: string | null): PhotoFavorites {
  const [state, setState] = useState<FavoriteState>({ favoriteId: null, proposal: null })
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const busy = useRef(false)
  const version = useRef(0)

  const refresh = useCallback(async () => {
    const key = readCloudAccessKey()
    if (!key || busy.current || document.visibilityState !== 'visible') return
    const started = ++version.current
    try {
      const next = await loadPhotoFavorites(key)
      if (started === version.current && key === readCloudAccessKey()) setState(next)
    } catch (cause) {
      console.error('Could not refresh shared photo favorite', cause)
    }
  }, [])

  useEffect(() => {
    const scheduleRefresh = () => { void refresh() }
    const initial = window.setTimeout(scheduleRefresh, 0)
    const timer = window.setInterval(scheduleRefresh, 15_000)
    window.addEventListener('focus', scheduleRefresh)
    window.addEventListener('online', scheduleRefresh)
    document.addEventListener('visibilitychange', scheduleRefresh)
    return () => {
      window.clearTimeout(initial)
      window.clearInterval(timer)
      window.removeEventListener('focus', scheduleRefresh)
      window.removeEventListener('online', scheduleRefresh)
      document.removeEventListener('visibilitychange', scheduleRefresh)
      version.current += 1
    }
  }, [refresh])

  const change = useCallback(async (action: FavoriteAction): Promise<boolean> => {
    if (busy.current) return false
    const key = readCloudAccessKey()
    if (!key) { setError('Connettiti al cloud nelle Impostazioni per scegliere il ricordo preferito.'); return false }
    busy.current = true
    version.current += 1
    setPending(true)
    setError(null)
    try {
      setState(await changePhotoFavorite(key, action))
      return true
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Impossibile aggiornare il ricordo preferito. Riprova.')
      return false
    } finally {
      busy.current = false
      setPending(false)
    }
  }, [])
  return { ...state, userId, pending, error, change }
}
