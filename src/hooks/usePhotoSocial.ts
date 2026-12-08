import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { readCloudAccessKey } from '../utils/cloudCredentials.ts'
import {
  changePhotoSocial, loadPhotoSocial, loadPhotoSocialSummaries,
  type PhotoSocial, type PhotoSocialAction, type PhotoSocialSummary, type PhotoUserId,
} from '../utils/cloudPhotoSocial.ts'

type PhotoSocialContextValue = {
  userId: PhotoUserId | null
  summaries: ReadonlyMap<string, PhotoSocialSummary>
  details: ReadonlyMap<string, PhotoSocial>
  pendingIds: ReadonlySet<string>
  error: string | null
  refreshDetail: (id: string) => Promise<void>
  change: (action: PhotoSocialAction) => Promise<boolean>
}

export const PhotoSocialContext = createContext<PhotoSocialContextValue>({
  userId: null, summaries: new Map(), details: new Map(), pendingIds: new Set(), error: null,
  refreshDetail: async () => {}, change: async () => false,
})
export const usePhotoSocial = () => useContext(PhotoSocialContext)

export function useSharedPhotoSocial(userId: string | null): PhotoSocialContextValue {
  const [summaries, setSummaries] = useState<Map<string, PhotoSocialSummary>>(new Map())
  const [details, setDetails] = useState<Map<string, PhotoSocial>>(new Map())
  const [pendingIds, setPendingIds] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const pendingRef = useRef(new Set<string>())
  const version = useRef(0)
  const detailVersions = useRef(new Map<string, number>())

  const refreshSummaries = useCallback(async () => {
    const key = readCloudAccessKey()
    if (!key || pendingRef.current.size || document.visibilityState !== 'visible') return
    const started = ++version.current
    try {
      const records = await loadPhotoSocialSummaries(key)
      if (started === version.current && key === readCloudAccessKey()) {
        setSummaries(new Map(records.map((record) => [record.id, record])))
      }
    } catch (cause) {
      console.error('Could not refresh photo likes', cause)
    }
  }, [])

  useEffect(() => {
    const refresh = () => { void refreshSummaries() }
    const initial = window.setTimeout(refresh, 0)
    const poll = window.setInterval(refresh, 15_000)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearTimeout(initial)
      clearInterval(poll)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
      version.current += 1
    }
  }, [refreshSummaries])

  const refreshDetail = useCallback(async (id: string) => {
    const key = readCloudAccessKey()
    if (!key || pendingRef.current.has(id)) return
    const started = detailVersions.current.get(id) ?? 0
    try {
      const photo = await loadPhotoSocial(key, id)
      if (key === readCloudAccessKey() && started === (detailVersions.current.get(id) ?? 0)) {
        setDetails((current) => new Map(current).set(id, photo))
      }
    } catch (cause) {
      console.error('Could not refresh photo comments', cause)
    }
  }, [])

  const change = useCallback(async (action: PhotoSocialAction): Promise<boolean> => {
    if (pendingRef.current.has(action.id)) return false
    const key = readCloudAccessKey()
    if (!key) { setError('Connettiti al cloud per aggiungere like e commenti.'); return false }
    pendingRef.current.add(action.id)
    detailVersions.current.set(action.id, (detailVersions.current.get(action.id) ?? 0) + 1)
    setPendingIds(new Set(pendingRef.current))
    setError(null)
    version.current += 1
    try {
      const photo = await changePhotoSocial(key, action)
      setDetails((current) => new Map(current).set(action.id, photo))
      setSummaries((current) => new Map(current).set(action.id, {
        id: action.id, likes: photo.likes, commentCount: photo.comments.length,
      }))
      return true
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Impossibile aggiornare like e commenti.')
      return false
    } finally {
      pendingRef.current.delete(action.id)
      setPendingIds(new Set(pendingRef.current))
    }
  }, [])

  return { userId: userId === 'andrea' || userId === 'sofia' ? userId : null,
    summaries, details, pendingIds, error, refreshDetail, change }
}
