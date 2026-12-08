import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { markPhotoSeen, readSeenPhotos } from '../utils/seenPhotos.ts'
import { readCloudAccessKey } from '../utils/cloudCredentials.ts'
import { loadCloudSeenPhotos, saveCloudSeenPhoto } from '../utils/cloudSeenPhotos.ts'

const pending = new Map<string, Promise<void>>()

function uploadSeen(profileId: string, id: string) {
  const key = readCloudAccessKey()
  if (!key) return
  const token = `${profileId}/${id}`
  if (pending.has(token)) return
  const request = saveCloudSeenPhoto(key, profileId, id)
    .catch((error) => { console.error('Could not save viewed photo', error) })
    .finally(() => { pending.delete(token) })
  pending.set(token, request)
}

export const SeenPhotosUserContext = createContext<string | null>(null)

export function useSeenPhotos() {
  const userId = useContext(SeenPhotosUserContext)
  const [, refresh] = useState(0)
  useEffect(() => {
    const changed = () => refresh((value) => value + 1)
    window.addEventListener('memory-seen', changed)
    window.addEventListener('storage', changed)
    return () => {
      window.removeEventListener('memory-seen', changed)
      window.removeEventListener('storage', changed)
    }
  }, [])
  useEffect(() => {
    if (!userId) return
    let cancelled = false
    const synchronize = async () => {
      const key = readCloudAccessKey()
      if (!key || document.visibilityState !== 'visible') return
      try {
        const cloudIds = await loadCloudSeenPhotos(key, userId)
        if (cancelled || key !== readCloudAccessKey()) return
        const localIds = readSeenPhotos(userId)
        for (const id of cloudIds) if (!localIds.has(id)) markPhotoSeen(userId, id)
        for (const id of localIds) if (!cloudIds.has(id)) uploadSeen(userId, id)
      } catch (error) { console.error('Could not refresh viewed photos', error) }
    }
    const schedule = () => { void synchronize() }
    const initial = window.setTimeout(schedule, 0)
    const interval = window.setInterval(schedule, 15_000)
    window.addEventListener('focus', schedule)
    window.addEventListener('online', schedule)
    document.addEventListener('visibilitychange', schedule)
    return () => {
      cancelled = true
      window.clearTimeout(initial)
      window.clearInterval(interval)
      window.removeEventListener('focus', schedule)
      window.removeEventListener('online', schedule)
      document.removeEventListener('visibilitychange', schedule)
    }
  }, [userId])
  const markSeen = useCallback((id: string) => {
    if (userId) {
      markPhotoSeen(userId, id)
      uploadSeen(userId, id)
    }
  }, [userId])
  return { seenIds: userId ? readSeenPhotos(userId) : new Set<string>(), markSeen }
}
