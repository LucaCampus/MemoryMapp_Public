import { useCallback, useEffect, useRef, useState } from 'react'
import {
  CLOUD_REFRESH_INTERVAL_MS,
  CLOUD_REFRESH_MAX_BACKOFF_MS,
} from '../config/timing.ts'
import { restoreCloudPhoto, synchronizePhotos, type CloudSyncSummary, type MemoryUploadProgress } from '../utils/cloudSync.ts'
import { readCloudAccessKey } from '../utils/cloudCredentials.ts'
import { describeDiagnosticError, recordDiagnostic } from '../utils/diagnostics.ts'
import { APP_VERSION } from '../config/version.ts'

export type CloudSyncStatus = 'disconnected' | 'idle' | 'syncing' | 'error'

type UseCloudSyncOptions = {
  replaceWithStoredPhotos: () => Promise<void>
  synchronizeAdditionalData?: (accessKey: string) => Promise<void>
  userId?: 'andrea' | 'sofia' | null
}

export function useCloudSync({
  replaceWithStoredPhotos,
  synchronizeAdditionalData,
  userId,
}: UseCloudSyncOptions) {
  const cloudAccessKeyRef = useRef<string | null>(null)
  const syncInFlightRef = useRef<Promise<CloudSyncSummary> | null>(null)
  const syncKeyRef = useRef<string | null>(null)
  const syncSessionRef = useRef(0)
  const sessionRef = useRef(0)
  const syncQueuedRef = useRef(false)
  const syncQueuedInteractiveRef = useRef(false)
  const attemptedAutoConnectRef = useRef(false)
  const [cloudSyncStatus, setCloudSyncStatus] = useState<CloudSyncStatus>('disconnected')
  const [lastCloudSync, setLastCloudSync] = useState<CloudSyncSummary | null>(null)
  const [uploadProgress, setUploadProgress] = useState<MemoryUploadProgress | null>(null)

  const synchronizeCloud = useCallback(async (accessKey: string, background = false): Promise<CloudSyncSummary> => {
    const key = accessKey.trim()
    if (!key) throw new Error('Inserisci la chiave di accesso a MapMemory.')
    if (cloudAccessKeyRef.current !== key) sessionRef.current += 1
    cloudAccessKeyRef.current = key
    const session = sessionRef.current
    const syncId = crypto.randomUUID().slice(0, 8)
    let stage = 'waiting for sync lock'
    setCloudSyncStatus('syncing')

    while (syncInFlightRef.current) {
      if (syncKeyRef.current === key && syncSessionRef.current === session) {
        syncQueuedRef.current = true
        if (!background) syncQueuedInteractiveRef.current = true
        return syncInFlightRef.current
      }
      // A newly entered key must get its own request, never the old key's result.
      await syncInFlightRef.current.catch(() => undefined)
      if (cloudAccessKeyRef.current !== key || sessionRef.current !== session) {
        throw new Error('La connessione al cloud è cambiata. Riprova.')
      }
    }

    const runQueuedSyncs = async () => {
      let combinedSummary = emptyCloudSyncSummary()

      do {
        syncQueuedRef.current = false
        const retryFailedUploads = !background || syncQueuedInteractiveRef.current
        syncQueuedInteractiveRef.current = false
        stage = 'reading photos and favorite places'
        const [photoResult, additionalResult] = await Promise.allSettled([
          synchronizePhotos(key, (progress) => {
            if (cloudAccessKeyRef.current === key && sessionRef.current === session) setUploadProgress(progress)
          }, userId, retryFailedUploads),
          synchronizeAdditionalData?.(key) ?? Promise.resolve(),
        ])
        if (photoResult.status === 'rejected' || additionalResult.status === 'rejected') {
          recordDiagnostic('error', `Sync ${syncId}: photos ${photoResult.status}, favorite places ${additionalResult.status}. Photo error: ${photoResult.status === 'rejected' ? describeDiagnosticError(photoResult.reason) : 'none'}. Favorite places error: ${additionalResult.status === 'rejected' ? describeDiagnosticError(additionalResult.reason) : 'none'}.`)
        }
        if (photoResult.status === 'rejected') {
          throw syncStageError('Photo synchronization', photoResult.reason)
        }
        combinedSummary = mergeCloudSyncSummaries(
          combinedSummary,
          photoResult.value,
        )
        if (cloudAccessKeyRef.current === key && sessionRef.current === session) setLastCloudSync(combinedSummary)
        if (additionalResult.status === 'rejected') {
          throw syncStageError('Favorite places synchronization', additionalResult.reason)
        }
      } while (syncQueuedRef.current && cloudAccessKeyRef.current === key && sessionRef.current === session)

      return combinedSummary
    }

    const syncPromise = (async () => {
      try {
        stage = 'synchronizing cloud data'
        const summary = await runQueuedSyncs()
        if (summary.failed > 0) recordDiagnostic('warning', `Cloud sync had ${summary.failed} failed operation(s): ${summary.issues.map((issue) => `${issue.operation} ${issue.title}: ${issue.message}`).join('; ')}`)
        else if (summary.uploaded || summary.metadataUpdated || summary.downloaded || summary.deleted) recordDiagnostic('info', `Sincronizzazione ${syncId} (${background ? 'automatica' : 'manuale'}) completata: ${summary.uploaded} file inviati, ${summary.metadataUpdated} metadati aggiornati, ${summary.downloaded} scaricati, ${summary.deleted} eliminati. I dettagli delle singole memorie sono nelle voci vicine.`)
        stage = 'refreshing local memories'
        if (summary.uploaded || summary.metadataUpdated || summary.downloaded || summary.deleted || summary.localChanged) {
          await replaceWithStoredPhotos()
        }
        if (cloudAccessKeyRef.current === key && sessionRef.current === session) {
          setLastCloudSync(summary)
          setCloudSyncStatus(summary.failed > 0 ? 'error' : 'idle')
        }
        return summary
      } catch (error) {
        recordDiagnostic('error', `Sync ${syncId} (app ${APP_VERSION}) failed while ${stage}; online: ${navigator.onLine}; visible: ${document.visibilityState === 'visible'}; ${describeDiagnosticError(error)}`)
        console.error('Cloud synchronization failed', error)
        if (cloudAccessKeyRef.current === key && sessionRef.current === session) setCloudSyncStatus('error')
        await replaceWithStoredPhotos().catch((refreshError) => {
          console.error('Could not refresh memories after sync failure', refreshError)
        })
        throw error
      } finally {
        if (cloudAccessKeyRef.current === key && sessionRef.current === session) setUploadProgress(null)
        if (syncKeyRef.current === key && syncSessionRef.current === session) {
          syncInFlightRef.current = null
          syncKeyRef.current = null
        }
      }
    })()
    syncKeyRef.current = key
    syncSessionRef.current = session
    syncInFlightRef.current = syncPromise
    return syncPromise

  }, [replaceWithStoredPhotos, synchronizeAdditionalData, userId])

  const recoverCloudPhoto = useCallback(async (photoId: string): Promise<void> => {
    const key = cloudAccessKeyRef.current
    const session = sessionRef.current
    if (!key) throw new Error('Connettiti prima al cloud.')
    // Share the sync lock so an automatic upload cannot race the recovery.
    while (syncInFlightRef.current) await syncInFlightRef.current.catch(() => undefined)
    if (cloudAccessKeyRef.current !== key || sessionRef.current !== session) {
      throw new Error('La connessione al cloud è cambiata. Riprova.')
    }
    setCloudSyncStatus('syncing')
    const recovery = (async () => {
      try {
        await restoreCloudPhoto(key, photoId)
        await replaceWithStoredPhotos()
        if (cloudAccessKeyRef.current === key && sessionRef.current === session) {
          setLastCloudSync((current) => {
            if (!current) return current
            const issues = current.issues.filter((issue) => issue.id !== photoId)
            return { ...current, issues, failed: issues.length, downloaded: current.downloaded + 1 }
          })
          setCloudSyncStatus('idle')
        }
        return emptyCloudSyncSummary()
      } catch (error) {
        if (cloudAccessKeyRef.current === key && sessionRef.current === session) setCloudSyncStatus('error')
        throw error
      } finally {
        if (syncKeyRef.current === key && syncSessionRef.current === session) {
          syncInFlightRef.current = null
          syncKeyRef.current = null
        }
      }
    })()
    syncKeyRef.current = key
    syncSessionRef.current = session
    syncInFlightRef.current = recovery
    await recovery
  }, [replaceWithStoredPhotos])

  const disconnectCloud = useCallback(() => {
    sessionRef.current += 1
    syncQueuedRef.current = false
    cloudAccessKeyRef.current = null
    setCloudSyncStatus('disconnected')
    setLastCloudSync(null)
    setUploadProgress(null)
  }, [])

  const forgetCloudIssue = useCallback((photoId: string) => {
    setLastCloudSync((current) => {
      if (!current) return current
      const issues = current.issues.filter((issue) => issue.id !== photoId)
      return { ...current, issues, failed: issues.length }
    })
  }, [])

  useEffect(() => {
    if (attemptedAutoConnectRef.current) return
    // This hook stays mounted while browsing the map. Settings panels do not.
    const timeout = window.setTimeout(() => {
      attemptedAutoConnectRef.current = true
      try {
        const key = readCloudAccessKey()
        if (key) {
          void synchronizeCloud(key).catch((error) => {
            console.error('Automatic cloud connection failed', error)
          })
        }
      } catch (error) {
        console.error('Could not read the saved cloud connection', error)
      }
    }, 0)
    return () => window.clearTimeout(timeout)
  }, [synchronizeCloud])

  useEffect(() => {
    let timeout: number | undefined
    let consecutiveFailures = 0

    const schedule = (delay: number) => {
      window.clearTimeout(timeout)
      timeout = window.setTimeout(() => void refreshFromCloud(), delay)
    }

    const refreshFromCloud = async () => {
      const key = cloudAccessKeyRef.current
      if (
        !key
        || syncInFlightRef.current
        || document.visibilityState !== 'visible'
        || !navigator.onLine
      ) {
        schedule(CLOUD_REFRESH_INTERVAL_MS)
        return
      }

      try {
        await synchronizeCloud(key, true)
        consecutiveFailures = 0
      } catch (error) {
        consecutiveFailures += 1
        console.error('Cloud refresh failed', error)
      }

      const delay = Math.min(
        CLOUD_REFRESH_INTERVAL_MS * 2 ** consecutiveFailures,
        CLOUD_REFRESH_MAX_BACKOFF_MS,
      )
      schedule(delay)
    }

    const refreshVisiblePage = () => {
      if (document.visibilityState === 'visible') void refreshFromCloud()
      else window.clearTimeout(timeout)
    }

    window.addEventListener('online', refreshVisiblePage)
    window.addEventListener('focus', refreshVisiblePage)
    document.addEventListener('visibilitychange', refreshVisiblePage)
    schedule(CLOUD_REFRESH_INTERVAL_MS)

    return () => {
      window.removeEventListener('online', refreshVisiblePage)
      window.removeEventListener('focus', refreshVisiblePage)
      document.removeEventListener('visibilitychange', refreshVisiblePage)
      window.clearTimeout(timeout)
    }
  }, [synchronizeCloud])

  return {
    cloudAccessKeyRef,
    cloudSyncStatus,
    disconnectCloud,
    forgetCloudIssue,
    lastCloudSync,
    uploadProgress,
    recoverCloudPhoto,
    synchronizeCloud,
  }
}

function syncStageError(stage: string, reason: unknown): Error {
  return new Error(`${stage} failed: ${describeDiagnosticError(reason)}`, { cause: reason })
}

function emptyCloudSyncSummary(): CloudSyncSummary {
  return { issues: [], cloudTotal: 0, deleted: 0, downloaded: 0, failed: 0, localOnly: 0, localChanged: 0, metadataUpdated: 0, uploaded: 0 }
}

function mergeCloudSyncSummaries(
  current: CloudSyncSummary,
  next: CloudSyncSummary,
): CloudSyncSummary {
  return {
    deleted: current.deleted + next.deleted,
    downloaded: current.downloaded + next.downloaded,
    issues: next.issues,
    cloudTotal: next.cloudTotal,
    failed: next.failed,
    localOnly: next.localOnly,
    localChanged: current.localChanged + next.localChanged,
    metadataUpdated: current.metadataUpdated + next.metadataUpdated,
    uploaded: current.uploaded + next.uploaded,
  }
}
