import { useCallback, useEffect, useRef, useState } from 'react'
import type { Photo } from '../types/photo'
import {
  importPhotoFiles,
  type ImportDiagnostic,
  type PhotoImportInput,
  type UnplacedPhoto,
} from '../utils/importPhotos'
import {
  exportStoredPhotosBackup,
  getPhotoStorageEstimate,
  loadStoredPhotos,
  loadStoredPhotoRecords,
  markLocalPhotosForCloudUpload,
  placeStoredPhoto,
  queueCloudPhotoDeletion,
  queueCloudOnlyPhotoDeletion,
  requestPersistentPhotoStorage,
  restoreStoredPhotosBackup,
  savePlacedPhoto,
  seedPortfolioPhotos,
  saveUnplacedPhoto,
  updateStoredPhotoDetails,
  type HydratedPhotos,
  type BackupStatus,
  type PhotoStorageEstimate,
} from '../utils/photoStorage'
import type { FavoritePlace } from '../data/favoritePlaces'
import { isSupportedMediaFile } from '../types/media'
import { photoAtCoordinates } from '../utils/photoPlacement'
import { useCloudSync } from './useCloudSync.ts'
import { recordDiagnostic } from '../utils/diagnostics.ts'
import { photoOwnerId } from '../../shared/photoOwner.ts'

export type ImportStatus = 'idle' | 'reading'
export type StorageStatus = 'idle' | 'loading'
export type StoragePersistence = 'checking' | 'persistent' | 'best-effort' | 'unavailable'
export type BackupExportStatus = 'idle' | 'exporting' | 'ready' | 'error'
export type BackupRestoreStatus = 'idle' | 'restoring' | 'ready' | 'error'
export type { CloudSyncStatus } from './useCloudSync.ts'

export type ImportSummary = {
  diagnostics: ImportDiagnostic[]
  failed: number
  ignored: number
  placed: number
  total: number
  unplaced: number
}

export type ImportBatchItem = {
  name: string
  id?: string
  compression?: 'running' | 'done'
  stage: 'waiting' | 'reading' | 'compressing' | 'prepared' | 'saving' | 'saved' | 'uploading' | 'backed-up' | 'local-only' | 'cloud-failed' | 'failed'
  note?: string
}

export type ImportBatch = { items: ImportBatchItem[]; active: boolean }

export function usePhotoStorage(
  postedBy: string | null = null,
  synchronizeAdditionalData?: (accessKey: string) => Promise<void>,
) {
  const objectUrlsRef = useRef<Set<string>>(new Set())
  const photoSourcesRef = useRef<Map<string, { src: string; version: string }>>(new Map())
  const importedImagesRef = useRef<Map<string, Blob>>(new Map())
  const [importedPhotos, setImportedPhotos] = useState<Photo[]>([])
  const [unplacedPhotos, setUnplacedPhotos] = useState<UnplacedPhoto[]>([])
  const [importStatus, setImportStatus] = useState<ImportStatus>('idle')
  const [importSummary, setImportSummary] = useState<ImportSummary | null>(null)
  const [importBatch, setImportBatch] = useState<ImportBatch | null>(null)
  const importBatchIdRef = useRef(0)
  const [storageStatus, setStorageStatus] = useState<StorageStatus>('loading')
  const [storagePersistence, setStoragePersistence] = useState<StoragePersistence>('checking')
  const [storageEstimate, setStorageEstimate] = useState<PhotoStorageEstimate | null>(null)
  const [backupExportStatus, setBackupExportStatus] = useState<BackupExportStatus>('idle')
  const [backupRestoreStatus, setBackupRestoreStatus] = useState<BackupRestoreStatus>('idle')
  const [photoBackupStatuses, setPhotoBackupStatuses] = useState<Record<string, BackupStatus>>({})

  const rememberPhotoImage = useCallback((photoId: string, src: string, image: Blob) => {
    importedImagesRef.current.set(photoId, image)
    objectUrlsRef.current.add(src)
  }, [])

  const refreshStorageEstimate = useCallback(async () => {
    setStorageEstimate(await getPhotoStorageEstimate())
  }, [])

  const replaceWithStoredPhotos = useCallback(async () => {
    const storedPhotos = await loadStoredPhotos()
    const previousSources = photoSourcesRef.current
    const previousUrls = Array.from(objectUrlsRef.current)
    const nextSources = new Map<string, { src: string; version: string }>()
    objectUrlsRef.current.clear()
    importedImagesRef.current.clear()
    const retainPhoto = <T extends Photo | UnplacedPhoto>(entry: { photo: T; image: Blob; updatedAt?: string }, kind: 'placed' | 'unplaced'): T => {
      const version = photoSourceVersion(entry, kind)
      const previous = previousSources.get(entry.photo.id)
      const src = previous?.version === version ? previous.src : entry.photo.src
      if (src !== entry.photo.src) URL.revokeObjectURL(entry.photo.src)
      nextSources.set(entry.photo.id, { src, version })
      rememberPhotoImage(entry.photo.id, src, entry.image)
      return src === entry.photo.src ? entry.photo : { ...entry.photo, src }
    }
    const placed = storedPhotos.placed.map((entry) => retainPhoto(entry, 'placed'))
    const unplaced = storedPhotos.unplaced.map((entry) => retainPhoto(entry, 'unplaced'))
    photoSourcesRef.current = nextSources
    setImportedPhotos((current) => samePhotoList(current, placed) ? current : placed)
    setUnplacedPhotos((current) => samePhotoList(current, unplaced) ? current : unplaced)
    setPhotoBackupStatuses(backupStatusesFromHydrated(storedPhotos))
    // Let React commit changed image sources before releasing their old URLs.
    const retiredUrls = previousUrls.filter((url) => !objectUrlsRef.current.has(url))
    window.setTimeout(() => retiredUrls.forEach((url) => URL.revokeObjectURL(url)), 5_000)
  }, [rememberPhotoImage])

  useEffect(() => {
    const objectUrls = objectUrlsRef.current
    const importedImages = importedImagesRef.current

    return () => {
      objectUrls.forEach((url) => URL.revokeObjectURL(url))
      objectUrls.clear()
      importedImages.clear()
    }
  }, [])

  useEffect(() => {
    let isCancelled = false

    async function hydrateStoredPhotos() {
      try {
        await seedPortfolioPhotos().catch((error) => console.error('Could not load demo memories', error))
        const storedPhotos = await loadStoredPhotos()

        if (isCancelled) {
          revokeHydratedPhotoUrls(storedPhotos)
          return
        }

        for (const { image, photo } of storedPhotos.placed) {
          rememberPhotoImage(photo.id, photo.src, image)
        }

        for (const { image, photo } of storedPhotos.unplaced) {
          rememberPhotoImage(photo.id, photo.src, image)
        }

        photoSourcesRef.current = new Map([
          ...storedPhotos.placed.map((entry) => [entry.photo.id, { src: entry.photo.src, version: photoSourceVersion(entry, 'placed') }] as const),
          ...storedPhotos.unplaced.map((entry) => [entry.photo.id, { src: entry.photo.src, version: photoSourceVersion(entry, 'unplaced') }] as const),
        ])

        setImportedPhotos(storedPhotos.placed.map(({ photo }) => photo))
        setUnplacedPhotos(storedPhotos.unplaced.map(({ photo }) => photo))
        setPhotoBackupStatuses(backupStatusesFromHydrated(storedPhotos))
      } catch (error) {
        console.error('Could not load stored photos', error)
      } finally {
        if (!isCancelled) {
          setStorageStatus('idle')
        }
      }
    }

    void hydrateStoredPhotos()

    return () => {
      isCancelled = true
    }
  }, [rememberPhotoImage])

  const {
    cloudAccessKeyRef,
    cloudSyncStatus,
    disconnectCloud,
    forgetCloudIssue,
    lastCloudSync,
    uploadProgress,
    recoverCloudPhoto,
    synchronizeCloud,
  } = useCloudSync({ replaceWithStoredPhotos, synchronizeAdditionalData, userId: photoOwnerId(postedBy ?? undefined) })

  useEffect(() => {
    if (!uploadProgress) return
    setImportBatch((current) => current ? { ...current, items: current.items.map((item) =>
      item.id === uploadProgress.id && item.stage === 'saved' ? { ...item, stage: 'uploading' } : item,
    ) } : current)
  }, [uploadProgress])

  const uploadLocalPhotosToCloud = useCallback(async () => {
    const key = cloudAccessKeyRef.current
    if (!key) throw new Error('Connettiti prima al cloud.')

    const marked = await markLocalPhotosForCloudUpload()
    if (marked > 0) {
      setPhotoBackupStatuses((current) => Object.fromEntries(
        Object.entries(current).map(([id, status]) => [
          id,
          status === 'local-only' ? 'backup-pending' : status,
        ]),
      ) as Record<string, BackupStatus>)
    }
    return synchronizeCloud(key)
  }, [cloudAccessKeyRef, synchronizeCloud])

  useEffect(() => {
    let isCancelled = false

    async function prepareStorage() {
      try {
        const [persistent, estimate] = await Promise.all([
          requestPersistentPhotoStorage(),
          getPhotoStorageEstimate(),
        ])

        if (isCancelled) return

        setStoragePersistence(
          persistent === null ? 'unavailable' : persistent ? 'persistent' : 'best-effort',
        )
        setStorageEstimate(estimate)
      } catch (error) {
        console.error('Could not inspect photo storage', error)

        if (!isCancelled) {
          setStoragePersistence('unavailable')
        }
      }
    }

    void prepareStorage()

    return () => {
      isCancelled = true
    }
  }, [])

  const importFiles = useCallback(
    async (selectedImports: PhotoImportInput[]) => {
      const batchId = ++importBatchIdRef.current
      const updateItem = (index: number, change: Partial<ImportBatchItem>) => {
        if (importBatchIdRef.current !== batchId) return
        setImportBatch((current) => current ? { ...current, items: current.items.map((item, itemIndex) => itemIndex === index ? { ...item, ...change } : item) } : current)
      }
      setImportBatch({ active: true, items: selectedImports.map(({ file }) => ({ name: file.name, stage: 'waiting' })) })
      const mediaImports = selectedImports.filter(({ file }) => isSupportedMediaFile(file))
      const supportedIndices = selectedImports.flatMap(({ file }, index) => isSupportedMediaFile(file) ? [index] : [])
      const ignored = selectedImports.length - mediaImports.length
      selectedImports.forEach(({ file }, index) => {
        if (!isSupportedMediaFile(file)) updateItem(index, { stage: 'failed', note: 'Formato non supportato' })
      })

      if (mediaImports.length === 0) {
        if (selectedImports.length > 0) {
          setImportSummary({
            diagnostics: [],
            failed: 0,
            ignored,
            placed: 0,
            total: selectedImports.length,
            unplaced: 0,
          })
        }
        setImportBatch((current) => current ? { ...current, active: false } : current)
        return { importedIds: [], placementIds: [] }
      }

      setImportStatus('reading')

      try {
        updateItem(supportedIndices[0], { stage: 'reading' })
        const result = await importPhotoFiles(mediaImports, postedBy ?? 'Unknown user', (index, diagnostic) => {
          const selectedIndex = supportedIndices[index]
          updateItem(selectedIndex, { id: diagnostic.id, compression: diagnostic.compression ? 'done' : undefined, stage: 'prepared', note: diagnostic.errorMessage ? `Metadati non leggibili: ${diagnostic.errorMessage}` : undefined })
          if (index + 1 < supportedIndices.length) updateItem(supportedIndices[index + 1], { stage: 'reading' })
        }, (index) => updateItem(supportedIndices[index], { compression: 'running', stage: 'compressing' }))
        const placedImports = [...result.placed]
        const unplacedImports: typeof result.unplaced = []
        const mapPlacementPhotoIds: string[] = []

        for (const importedPhoto of result.unplaced) {
          const { image, locationFallback, photo } = importedPhoto

          if (locationFallback.kind === 'coordinates') {
            placedImports.push({
              image,
              photo: {
                city: locationFallback.city,
                description: photo.description,
                id: photo.id,
                lat: locationFallback.lat,
                lng: locationFallback.lng,
                mediaType: photo.mediaType,
                postedBy: photo.postedBy,
                place: locationFallback.place,
                src: photo.src,
                takenAt: photo.takenAt ?? new Date().toISOString(),
                title: photo.title,
                tone: locationFallback.color,
              },
            })
            continue
          }

          unplacedImports.push(importedPhoto)
          if (locationFallback.kind === 'map') mapPlacementPhotoIds.push(photo.id)
        }

        const placedPhotos = placedImports.map(({ photo }) => photo)
        const unplacedPhotos = unplacedImports.map(({ photo }) => photo)
        const saveOperations: Array<{ id: string; save: () => Promise<void> }> = []

        const originalNames = new Map(result.diagnostics.map((item) => [item.id, item.fileName]))
        const backupStatus = cloudAccessKeyRef.current ? 'backup-pending' : 'local-only'

        for (const { image, photo } of placedImports) {
          rememberPhotoImage(photo.id, photo.src, image)
          saveOperations.push({ id: photo.id, save: () => savePlacedPhoto(photo, image, {
            backupStatus,
            originalName: originalNames.get(photo.id),
          }) })
        }

        for (const { image, photo } of unplacedImports) {
          rememberPhotoImage(photo.id, photo.src, image)
          saveOperations.push({ id: photo.id, save: () => saveUnplacedPhoto(photo, image, {
            backupStatus,
            originalName: originalNames.get(photo.id),
          }) })
        }

        const savedIds = new Set<string>()
        for (const { id, save } of saveOperations) {
          const index = supportedIndices[result.diagnostics.findIndex((item) => item.id === id)]
          updateItem(index, { stage: 'saving' })
          try {
            await save()
            savedIds.add(id)
            const unplaced = unplacedPhotos.some((photo) => photo.id === id)
            const diagnostic = result.diagnostics.find((item) => item.id === id)
            updateItem(index, { stage: backupStatus === 'local-only' ? 'local-only' : 'saved', note: [diagnostic?.errorMessage ? `Metadati: ${diagnostic.errorMessage}` : '', unplaced ? 'Senza posizione: nel vassoio dei ricordi' : ''].filter(Boolean).join(' · ') || undefined })
          } catch (error) {
            updateItem(index, { stage: 'failed', note: `Salvataggio sul dispositivo non riuscito: ${error instanceof Error ? error.message : 'errore sconosciuto'}` })
            recordDiagnostic('error', `Could not save imported memory ${id}: ${error instanceof Error ? error.message : String(error)}`)
            const source = [...placedPhotos, ...unplacedPhotos].find((photo) => photo.id === id)?.src
            if (source) { URL.revokeObjectURL(source); objectUrlsRef.current.delete(source) }
            importedImagesRef.current.delete(id)
          }
        }
        setImportedPhotos((currentPhotos) => mergeById(currentPhotos, placedPhotos.filter((photo) => savedIds.has(photo.id))))
        setUnplacedPhotos((currentPhotos) => mergeById(currentPhotos, unplacedPhotos.filter((photo) => savedIds.has(photo.id))))
        setPhotoBackupStatuses((current) => {
          const next = { ...current }
          for (const id of savedIds) next[id] = backupStatus
          return next
        })

        setImportSummary({
          diagnostics: result.diagnostics,
          failed: saveOperations.length - savedIds.size,
          ignored,
          placed: placedPhotos.filter((photo) => savedIds.has(photo.id)).length,
          total: selectedImports.length,
          unplaced: unplacedPhotos.filter((photo) => savedIds.has(photo.id)).length,
        })
        await refreshStorageEstimate().catch((error) => {
          console.error('Could not refresh photo storage estimate', error)
        })
        const key = cloudAccessKeyRef.current
        setImportBatch((current) => current ? { ...current, active: Boolean(key && savedIds.size) } : current)
        if (key && savedIds.size) void synchronizeCloud(key).then(async (summary) => {
          const records = await loadStoredPhotoRecords()
          const statuses = new Map(records.map((record) => [record.id, record.backupStatus]))
          if (importBatchIdRef.current !== batchId) return
          setImportBatch((current) => current ? { active: false, items: current.items.map((item) => {
            if (!item.id || !savedIds.has(item.id)) return item
            const issue = summary.issues.find((candidate) => candidate.id === item.id && candidate.operation === 'upload')
            return statuses.get(item.id) === 'backed-up' ? { ...item, stage: 'backed-up' } : { ...item, stage: 'cloud-failed', note: `Cloud: ${issue?.message ?? 'Copia non confermata. Riprova dal vassoio.'}` }
          }) } : current)
        }).catch(async (error) => {
          const records = await loadStoredPhotoRecords().catch(() => [])
          const statuses = new Map(records.map((record) => [record.id, record.backupStatus]))
          if (importBatchIdRef.current !== batchId) return
          setImportBatch((current) => current ? { active: false, items: current.items.map((item) => item.id && savedIds.has(item.id) ? statuses.get(item.id) === 'backed-up' ? { ...item, stage: 'backed-up' } : { ...item, stage: 'cloud-failed', note: `Cloud: ${error instanceof Error ? error.message : 'sincronizzazione non riuscita'}` } : item) } : current)
        })
        return { importedIds: [...savedIds], placementIds: mapPlacementPhotoIds.filter((id) => savedIds.has(id)) }
      } catch (error) {
        console.error('Could not import memories', error)
        setImportSummary({
          diagnostics: [],
          failed: mediaImports.length,
          ignored,
          placed: 0,
          total: selectedImports.length,
          unplaced: 0,
        })
        setImportBatch((current) => current ? { active: false, items: current.items.map((item) => item.stage === 'failed' ? item : { ...item, stage: 'failed', note: error instanceof Error ? error.message : 'Importazione non riuscita' }) } : current)
        return { importedIds: [], placementIds: [] }
      } finally {
        setImportStatus('idle')
      }
    },
    [cloudAccessKeyRef, postedBy, refreshStorageEstimate, rememberPhotoImage, synchronizeCloud],
  )

  const exportBackup = useCallback(async () => {
    setBackupExportStatus('exporting')

    try {
      const backup = await exportStoredPhotosBackup()
      const url = URL.createObjectURL(backup)
      const link = document.createElement('a')

      link.href = url
      link.download = `mapmemory-backup-${new Date().toISOString().slice(0, 10)}.json`
      document.body.append(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
      setBackupExportStatus('ready')
    } catch (error) {
      console.error('Could not export photo backup', error)
      setBackupExportStatus('error')
    }
  }, [])

  const restoreBackup = useCallback(
    async (file: File | null) => {
      if (!file) return

      setBackupRestoreStatus('restoring')

      try {
        const restoredPhotos = await restoreStoredPhotosBackup(file)
        const placedPhotos = restoredPhotos.placed.map(({ image, photo }) => {
          rememberPhotoImage(photo.id, photo.src, image)
          return photo
        })
        const unplacedPhotos = restoredPhotos.unplaced.map(({ image, photo }) => {
          rememberPhotoImage(photo.id, photo.src, image)
          return photo
        })
        const placedIds = new Set(placedPhotos.map((photo) => photo.id))
        const unplacedIds = new Set(unplacedPhotos.map((photo) => photo.id))

        setImportedPhotos((currentPhotos) =>
          mergeById(
            currentPhotos.filter((photo) => !unplacedIds.has(photo.id)),
            placedPhotos,
          ),
        )
        setUnplacedPhotos((currentPhotos) =>
          mergeById(
            currentPhotos.filter((photo) => !placedIds.has(photo.id)),
            unplacedPhotos,
          ),
        )
        setPhotoBackupStatuses((current) => ({
          ...current,
          ...backupStatusesFromHydrated(restoredPhotos),
        }))
        setBackupRestoreStatus('ready')
        await refreshStorageEstimate()
      } catch (error) {
        console.error('Could not restore photo backup', error)
        setBackupRestoreStatus('error')
      }
    },
    [refreshStorageEstimate, rememberPhotoImage],
  )

  const placePhotoAtFavorite = useCallback(
    async (photoId: string, favoritePlace: FavoritePlace): Promise<boolean> => {
      const photo = unplacedPhotos.find((candidate) => candidate.id === photoId)

      if (!photo) return false

      const placedPhoto: Photo = {
        city: 'Favorite places',
        description: photo.description,
        id: photo.id,
        lat: favoritePlace.lat,
        lng: favoritePlace.lng,
        mediaType: photo.mediaType,
        postedBy: photo.postedBy,
        place: favoritePlace.name,
        src: photo.src,
        takenAt: photo.takenAt ?? new Date().toISOString(),
        title: photo.title,
        tone: favoritePlace.color,
      }

      const accessKey = cloudAccessKeyRef.current
      let saved: BackupStatus | null
      try {
        saved = await placeStoredPhoto(
          placedPhoto,
          accessKey ? 'backup-pending' : 'local-only',
        )
        if (!saved) return false
      } catch (error) {
        console.error('Could not save placed photo', error)
        return false
      }

      setImportedPhotos((currentPhotos) => mergeById(currentPhotos, [placedPhoto]))
      setUnplacedPhotos((currentPhotos) =>
        currentPhotos.filter((candidate) => candidate.id !== photo.id),
      )
      setPhotoBackupStatuses((current) => ({
        ...current,
        [photo.id]: saved,
      }))

      if (accessKey) {
        void synchronizeCloud(accessKey).catch((error) => {
          console.error('Could not synchronize placed photo', error)
        })
      }

      return true
    },
    [cloudAccessKeyRef, synchronizeCloud, unplacedPhotos],
  )

  const placePhotoAtCoordinates = useCallback(
    async (photoId: string, lat: number, lng: number): Promise<boolean> => {
      const photo =
        unplacedPhotos.find((candidate) => candidate.id === photoId)
        ?? importedPhotos.find((candidate) => candidate.id === photoId)

      if (!photo) return false

      const placedPhoto = photoAtCoordinates(photo, lat, lng)

      const accessKey = cloudAccessKeyRef.current
      let saved: BackupStatus | null
      try {
        saved = await placeStoredPhoto(
          placedPhoto,
          accessKey ? 'backup-pending' : 'local-only',
        )
        if (!saved) return false
      } catch (error) {
        console.error('Could not save placed photo', error)
        return false
      }

      setImportedPhotos((currentPhotos) => mergeById(currentPhotos, [placedPhoto]))
      setUnplacedPhotos((currentPhotos) =>
        currentPhotos.filter((candidate) => candidate.id !== photo.id),
      )
      setPhotoBackupStatuses((current) => ({
        ...current,
        [photo.id]: saved,
      }))

      if (accessKey) {
        void synchronizeCloud(accessKey).catch((error) => {
          console.error('Could not synchronize placed photo', error)
        })
      }

      return true
    },
    [cloudAccessKeyRef, importedPhotos, synchronizeCloud, unplacedPhotos],
  )

  const updatePhotoDetails = useCallback(
    (photoId: string, title: string, description: string) => {
      const details = {
        description: description.trim(),
        title: title.trim(),
      }

      setImportedPhotos((currentPhotos) =>
        currentPhotos.map((photo) => photo.id === photoId ? { ...photo, ...details } : photo),
      )
      setUnplacedPhotos((currentPhotos) =>
        currentPhotos.map((photo) => photo.id === photoId ? { ...photo, ...details } : photo),
      )

      void updateStoredPhotoDetails(photoId, details.title, details.description)
        .then((backupStatus) => {
          if (!backupStatus) return

          setPhotoBackupStatuses((current) => ({
            ...current,
            [photoId]: backupStatus,
          }))
          const key = cloudAccessKeyRef.current
          if (key) return synchronizeCloud(key)
        })
        .catch((error) => {
          console.error('Could not update photo details', error)
        })
    },
    [cloudAccessKeyRef, synchronizeCloud],
  )

  const deletePhoto = useCallback(
    (photoId: string) => {
      forgetCloudIssue(photoId)
      const photo =
        importedPhotos.find((candidate) => candidate.id === photoId) ??
        unplacedPhotos.find((candidate) => candidate.id === photoId)

      if (photo) {
        URL.revokeObjectURL(photo.src)
        objectUrlsRef.current.delete(photo.src)
      }

      importedImagesRef.current.delete(photoId)
      setPhotoBackupStatuses((current) => {
        const next = { ...current }
        delete next[photoId]
        return next
      })
      setImportedPhotos((currentPhotos) =>
        currentPhotos.filter((candidate) => candidate.id !== photoId),
      )
      setUnplacedPhotos((currentPhotos) =>
        currentPhotos.filter((candidate) => candidate.id !== photoId),
      )

      void (photo ? queueCloudPhotoDeletion(photoId) : queueCloudOnlyPhotoDeletion(photoId))
        .then(refreshStorageEstimate)
        .then(() => {
          const key = cloudAccessKeyRef.current
          if (key) return synchronizeCloud(key)
        })
        .catch((error) => {
          console.error('Could not delete stored photo', error)
        })
    },
    [cloudAccessKeyRef, forgetCloudIssue, importedPhotos, refreshStorageEstimate, synchronizeCloud, unplacedPhotos],
  )

  return {
    backupExportStatus,
    backupRestoreStatus,
    clearImportSummary: () => setImportSummary(null),
    cloudSyncStatus,
    deletePhoto,
    disconnectCloud,
    exportBackup,
    importFiles,
    importBatch,
    clearImportBatch: () => setImportBatch(null),
    importStatus,
    importSummary,
    importedPhotoIds: new Set(importedPhotos.map((photo) => photo.id)),
    importedPhotos,
    lastCloudSync,
    uploadProgress,
    placePhotoAtCoordinates,
    placePhotoAtFavorite,
    photoBackupStatuses,
    restoreBackup,
    recoverCloudPhoto,
    storageEstimate,
    storagePersistence,
    storageStatus,
    synchronizeCloud,
    unplacedPhotos,
    updatePhotoDetails,
    uploadLocalPhotosToCloud,
  }
}

function revokeHydratedPhotoUrls(storedPhotos: HydratedPhotos) {
  for (const { photo } of [...storedPhotos.placed, ...storedPhotos.unplaced]) {
    URL.revokeObjectURL(photo.src)
  }
}

function backupStatusesFromHydrated(storedPhotos: HydratedPhotos) {
  return Object.fromEntries(
    [...storedPhotos.placed, ...storedPhotos.unplaced].map(({ backupStatus, photo }) => [
      photo.id,
      backupStatus,
    ]),
  ) as Record<string, BackupStatus>
}

function photoSourceVersion(entry: { updatedAt?: string; image: Blob }, kind: 'placed' | 'unplaced') {
  return `${kind}:${entry.updatedAt ?? ''}:${entry.image.size}:${entry.image.type}`
}

function samePhotoList<T extends Photo | UnplacedPhoto>(left: T[], right: T[]): boolean {
  return left.length === right.length && left.every((photo, index) => {
    const other = right[index]
    if (!other) return false
    const keys = Object.keys(photo) as Array<keyof T>
    return keys.length === Object.keys(other).length && keys.every((key) => photo[key] === other[key])
  })
}

function mergeById<T extends { id: string }>(currentItems: T[], nextItems: T[]): T[] {
  const itemsById = new Map(currentItems.map((item) => [item.id, item]))

  for (const item of nextItems) {
    itemsById.set(item.id, item)
  }

  return Array.from(itemsById.values())
}
