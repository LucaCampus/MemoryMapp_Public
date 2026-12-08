import { CLOUD_PHOTO_SCHEMA_VERSION, type CloudPhoto } from '../../shared/cloudPhoto.ts'
import { createCloudImage, createPhotoThumbnail } from './cloudImage.ts'
import { describeDiagnosticError } from './diagnostics.ts'
import { recordDiagnostic } from './diagnostics.ts'
import { isVideoMedia, mediaTypeFromMimeType } from '../types/media.ts'
import type { PhotoUserId } from '../../shared/photoOwner.ts'
import {
  CloudPhotoStorageError,
  deleteCloudPhoto,
  downloadCloudImage,
  listCloudPhotoInventory,
  listCloudPhotos,
  updateCloudPhotoMetadata,
  uploadCloudPhoto,
  type UploadProgress,
} from './cloudPhotoStorage.ts'

export type MemoryUploadProgress = UploadProgress & { id: string; title: string }
import {
  loadCloudDeletions,
  loadStoredPhotoRecords,
  removeCloudDeletion,
  saveRemotePhotoIfNewer,
  updateStoredPhotoBackupStatus,
  updateStoredPhotoSyncMetadata,
  type StoredPhoto,
} from './photoStorage.ts'

export type CloudSyncIssue = {
  id: string
  title: string
  operation: 'upload' | 'download' | 'delete'
  message: string
}

export type CloudSyncSummary = {
  issues: CloudSyncIssue[]
  cloudTotal: number
  deleted: number
  downloaded: number
  failed: number
  localOnly: number
  localChanged: number
  metadataUpdated: number
  uploaded: number
}

export type SyncDecision = 'download' | 'none' | 'upload'

type SyncPhotoState = {
  backupStatus?: StoredPhoto['backupStatus']
  kind: StoredPhoto['kind']
  updatedAt?: string
}

type RemoteSyncPhotoState = {
  kind: CloudPhoto['kind']
  updatedAt: string
}

export function chooseSyncDirection(localUpdatedAt: string | undefined, remoteUpdatedAt: string): SyncDecision {
  if (!localUpdatedAt) return 'download'
  return Date.parse(localUpdatedAt) > Date.parse(remoteUpdatedAt) ? 'upload' :
      Date.parse(localUpdatedAt) < Date.parse(remoteUpdatedAt) ? 'download' : 'none'
}

export function choosePhotoSyncDirection(
  local: SyncPhotoState,
  remote: RemoteSyncPhotoState,
): SyncDecision {
  if (local.backupStatus === 'backup-pending' || local.backupStatus === 'metadata-pending' || local.backupStatus === 'backup-failed') {
    return 'upload'
  }

  const timestampDirection = chooseSyncDirection(local.updatedAt, remote.updatedAt)
  // A backed-up record has no local changes to send. An older catalog entry
  // must not trigger another transfer of the entire media file.
  if (local.backupStatus === 'backed-up' && timestampDirection === 'upload') return 'none'
  if (timestampDirection !== 'none') return timestampDirection
  return local.kind === remote.kind ? 'none' : 'download'
}

export async function synchronizePhotos(
  accessKey: string,
  onUploadProgress?: (progress: MemoryUploadProgress | null) => void,
  userId?: PhotoUserId | null,
  retryFailedUploads = true,
): Promise<CloudSyncSummary> {
  const summary: CloudSyncSummary = {
    issues: [],
    cloudTotal: 0,
    deleted: 0,
    downloaded: 0,
    failed: 0,
    localOnly: 0,
    localChanged: 0,
    metadataUpdated: 0,
    uploaded: 0,
  }
  const [localPhotos, inventory, deletions] = await Promise.all([
    withSyncStage('Local memories', loadStoredPhotoRecords()),
    withSyncStage('Cloud photo list', retryCloudOperation(() => listCloudPhotoInventory(accessKey))),
    withSyncStage('Pending deletions', loadCloudDeletions()),
  ])
  const remotePhotos = inventory.photos
  const missingMedia = inventory.missingMedia ?? []
  const localIds = new Set(localPhotos.map((photo) => photo.id))
  summary.cloudTotal = remotePhotos.length
  const deletedIds = new Set(deletions.map(({ id }) => id))

  for (const deletion of deletions) {
    try {
      await retryCloudOperation(() => deleteCloudPhoto(accessKey, deletion.id))
      await removeCloudDeletion(deletion.id)
      summary.deleted += 1
      if (remotePhotos.some((photo) => photo.id === deletion.id)) summary.cloudTotal -= 1
    } catch (error) {
      rethrowAccessError(error)
      summary.failed += 1
      summary.issues.push(syncIssue(deletion.id, remotePhotos.find((photo) => photo.id === deletion.id)?.title ?? deletion.id, 'delete', error))
    }
  }

  const remoteById = new Map(remotePhotos.map((photo) => [photo.id, photo]))

  for (const local of localPhotos) {
    if (deletedIds.has(local.id)) continue
    const remote = remoteById.get(local.id)

    if (!remote) {
      // Existing local-only records are intentionally left for point 10's
      // explicit migration action. New connected imports use backup-pending.
      if ((local.backupStatus ?? 'local-only') === 'local-only') {
        summary.localOnly += 1
        continue
      }
      if (local.backupStatus === 'backup-failed' && !retryFailedUploads) continue
      const uploadedBefore = summary.uploaded
      await tryUpload(accessKey, local, summary, onUploadProgress, userId, 'cloud inventory missing memory')
      if (summary.uploaded > uploadedBefore) summary.cloudTotal += 1
      continue
    }

    remoteById.delete(local.id)
    if (local.backupStatus === 'backup-failed' && !retryFailedUploads) continue
    if (canConfirmExistingVideoUpload(local, remote)) {
      const marked = await updateStoredPhotoSyncMetadata(local.id, remote.createdAt, remote.updatedAt, local)
      if (marked) {
        recordDiagnostic('info', `Video già presente nel cloud: ${local.title}.\nSync memory ${local.id}: route=confirm-existing; local=${local.backupStatus}; cloudUpdated=${remote.updatedAt}; result=backed-up; media not sent.`)
        summary.localChanged += 1
        continue
      }
    }
    const direction = choosePhotoSyncDirection(local, remote)
    if (direction === 'upload') {
      if (local.backupStatus === 'metadata-pending' || canUpdateExistingVideoMetadata(local, remote)) {
        await tryUpdateMetadata(accessKey, local, summary, onUploadProgress, userId,
          local.backupStatus === 'metadata-pending' ? 'metadata-pending' : 'existing video media matches')
      } else {
        await tryUpload(accessKey, local, summary, onUploadProgress, userId,
          `cloud memory exists; local=${local.backupStatus ?? 'local-only'}; localUpdated=${local.updatedAt ?? 'missing'}; cloudUpdated=${remote.updatedAt}; localMedia=${local.image.size}/${local.image.type}; cloudMedia=${remote.imageSize}/${remote.mimeType}`)
      }
    }
    if (direction === 'download') await tryDownload(accessKey, remote, summary)
    if (direction === 'none' && local.backupStatus !== 'backed-up') {
      await updateStoredPhotoBackupStatus(local.id, 'backed-up')
      summary.localChanged += 1
    }
  }

  for (const remote of remoteById.values()) {
    if (!deletedIds.has(remote.id)) await tryDownload(accessKey, remote, summary)
  }

  for (const missing of missingMedia) {
    if (deletedIds.has(missing.id) || localIds.has(missing.id)) continue
    summary.failed += 1
    summary.issues.push({
      id: missing.id,
      title: missing.title || missing.id,
      operation: 'download',
      message: 'Il file nel cloud manca. Apri un dispositivo con una copia locale per ripristinarlo.',
    })
  }

  return summary
}

export function canConfirmExistingVideoUpload(local: StoredPhoto, remote: CloudPhoto): boolean {
  if (local.backupStatus !== 'backup-pending' || (local.mediaType ?? mediaTypeFromMimeType(local.image.type)) !== 'video') return false
  const expected = toCloudPhoto(local, local.image)
  return remote.mediaType === 'video' && remote.imageSize === local.image.size
    && remote.mimeType === local.image.type && remote.originalName === expected.originalName
    && remote.kind === expected.kind && remote.title === expected.title
    && (remote.description ?? '') === (expected.description ?? '')
    && remote.lat === expected.lat && remote.lng === expected.lng
    && remote.city === expected.city && remote.place === expected.place
    && remote.reason === expected.reason && remote.takenAt === expected.takenAt
    && remote.tone === expected.tone
}

export function canUpdateExistingVideoMetadata(local: StoredPhoto, remote: CloudPhoto): boolean {
  return local.backupStatus === 'backup-pending'
    && (local.mediaType ?? mediaTypeFromMimeType(local.image.type)) === 'video'
    && remote.mediaType === 'video'
    && remote.imageSize === local.image.size
    && remote.mimeType === local.image.type
}

async function tryUpdateMetadata(
  accessKey: string,
  local: StoredPhoto,
  summary: CloudSyncSummary,
  onUploadProgress?: (progress: MemoryUploadProgress | null) => void,
  userId?: PhotoUserId | null,
  reason = 'metadata change',
) {
  try {
    const updated = await retryCloudOperation(() => updateCloudPhotoMetadata(accessKey, toCloudPhoto(local, local.image), userId))
    const marked = await updateStoredPhotoSyncMetadata(local.id, updated.createdAt, updated.updatedAt, local)
    recordDiagnostic(marked ? 'info' : 'warning', `Metadati ${marked ? 'sincronizzati' : 'inviati, ma ancora da sincronizzare'}: ${local.title}.\nSync memory ${local.id}: route=PATCH /api/photos/details; reason=${reason}; local=${local.backupStatus ?? 'local-only'}; cloudUpdated=${updated.updatedAt}; result=${marked ? 'backed-up' : 'local changed during request; pending'}. Media not sent.`)
    summary.metadataUpdated += 1
  } catch (error) {
    if (error instanceof CloudPhotoStorageError && (error.status === 404 || error.status === 409)) {
      await tryUpload(accessKey, local, summary, onUploadProgress, userId, `PATCH /api/photos/details returned HTTP ${error.status}`)
      return
    }
    rethrowAccessError(error)
    console.error(`Could not update cloud photo metadata ${local.id}; PATCH /api/photos/details; reason=${reason}; local=${local.backupStatus ?? 'local-only'}`, error)
    summary.failed += 1
    summary.issues.push(syncIssue(local.id, local.title, 'upload', error))
  }
}

async function withSyncStage<T>(stage: string, operation: Promise<T>): Promise<T> {
  try { return await operation } catch (error) {
    throw new Error(`${stage}: ${describeDiagnosticError(error)}`, { cause: error })
  }
}

async function tryUpload(
  accessKey: string,
  local: StoredPhoto,
  summary: CloudSyncSummary,
  onUploadProgress?: (progress: MemoryUploadProgress | null) => void,
  userId?: PhotoUserId | null,
  reason = 'upload requested',
) {
  try {
    await updateStoredPhotoBackupStatus(local.id, 'backup-pending')
    const source = new File([local.image], local.originalName ?? local.title, {
      type: local.image.type || 'image/jpeg',
    })
    const mediaType = local.mediaType ?? mediaTypeFromMimeType(local.image.type)
    const cloudMedia = isVideoMedia(mediaType)
      ? local.image
      : (await createCloudImage(source)).blob
    const uploaded = await retryCloudOperation(() =>
      uploadCloudPhoto(
        accessKey,
        toCloudPhoto(local, cloudMedia),
        cloudMedia,
        (progress) => onUploadProgress?.({ ...progress, id: local.id, title: local.title }),
        userId,
      ),
    )
    const marked = await updateStoredPhotoSyncMetadata(local.id, uploaded.createdAt, uploaded.updatedAt, { ...local, backupStatus: 'backup-pending' })
    recordDiagnostic(marked ? 'info' : 'warning', `File ${marked ? 'sincronizzato' : 'inviato, ma ancora da sincronizzare'}: ${local.title}.\nSync memory ${local.id}: route=POST /api/photos/upload; reason=${reason}; local=${local.backupStatus ?? 'local-only'}; bytes=${cloudMedia.size}; cloudUpdated=${uploaded.updatedAt}; result=${marked ? 'backed-up' : 'local changed during request; pending'}.`)
    summary.uploaded += 1
  } catch (error) {
    rethrowAccessError(error)
    await updateStoredPhotoBackupStatus(local.id, 'backup-failed')
    console.error(`Could not upload cloud photo ${local.id}; POST /api/photos/upload; reason=${reason}; local=${local.backupStatus ?? 'local-only'}`, error)
    summary.failed += 1
    summary.issues.push(syncIssue(local.id, local.title, 'upload', error))
  } finally {
    onUploadProgress?.(null)
  }
}

/** Explicit local recovery: never uploads, deletes, or changes shared cloud data. */
export async function restoreCloudPhoto(accessKey: string, photoId: string): Promise<void> {
  const [localPhotos, remotePhotos] = await Promise.all([
    loadStoredPhotoRecords(),
    retryCloudOperation(() => listCloudPhotos(accessKey)),
  ])
  const local = localPhotos.find((photo) => photo.id === photoId)
  const remote = remotePhotos.find((photo) => photo.id === photoId)
  if (!local) throw new Error('Questo ricordo non è più su questo dispositivo.')
  if (!remote) throw new Error('Non è stata trovata una copia nel cloud di questo ricordo. La copia locale è stata conservata.')
  const summary: CloudSyncSummary = { issues: [], cloudTotal: remotePhotos.length, deleted: 0, downloaded: 0, failed: 0, localOnly: 0, localChanged: 0, metadataUpdated: 0, uploaded: 0 }
  await tryDownload(accessKey, remote, summary, local)
  if (summary.failed) throw new Error(summary.issues[0].message)
  if (!summary.downloaded) throw new Error('Il ricordo è cambiato durante il ripristino. Controlla le modifiche e riprova.')
}

async function tryDownload(accessKey: string, remote: CloudPhoto, summary: CloudSyncSummary, recoverySnapshot?: StoredPhoto) {
  try {
    const image = await retryCloudOperation(() => downloadCloudImage(accessKey, remote.id, remote))
    if (!image.size || (!image.type.startsWith('image/') && !image.type.startsWith('video/'))) {
      throw new Error('Impossibile leggere il file nel cloud. La copia locale è stata conservata.')
    }
    if (recoverySnapshot && image.type.startsWith('image/')) await createPhotoThumbnail(image)
    const options = {
      backupStatus: 'backed-up' as const,
      createdAt: remote.createdAt,
      originalName: remote.originalName,
      updatedAt: remote.updatedAt,
    }

    const applied = remote.kind === 'placed'
      ? await saveRemotePhotoIfNewer({
        city: remote.city ?? '',
        description: remote.description ?? '',
        id: remote.id,
        lat: remote.lat ?? 0,
        lng: remote.lng ?? 0,
        mediaType: remote.mediaType ?? mediaTypeFromMimeType(remote.mimeType),
        place: remote.place ?? '',
        postedBy: remote.postedBy ?? 'Unknown user',
        src: '',
        takenAt: remote.takenAt ?? '',
        title: remote.title,
        tone: remote.tone,
      }, image, options, recoverySnapshot)
      : await saveRemotePhotoIfNewer({
        description: remote.description ?? '',
        id: remote.id,
        mediaType: remote.mediaType ?? mediaTypeFromMimeType(remote.mimeType),
        postedBy: remote.postedBy ?? 'Unknown user',
        takenAt: remote.takenAt ?? undefined,
        reason: remote.reason ?? 'No GPS coordinates found',
        src: '',
        title: remote.title,
      }, image, options, recoverySnapshot)

    if (applied) summary.downloaded += 1
  } catch (error) {
    rethrowAccessError(error)
    console.error(`Could not download cloud photo ${remote.id}`, error)
    summary.failed += 1
    summary.issues.push(syncIssue(remote.id, remote.title, 'download', error))
  }
}

function syncIssue(id: string, title: string, operation: CloudSyncIssue['operation'], error: unknown): CloudSyncIssue {
  return { id, title, operation, message: describeDiagnosticError(error) }
}

function toCloudPhoto(local: StoredPhoto, image: Blob): CloudPhoto {
  const now = new Date().toISOString()
  const common = {
    createdAt: local.createdAt ?? now,
    description: local.description,
    id: local.id,
    imageSize: image.size,
    mediaType: local.mediaType ?? mediaTypeFromMimeType(image.type),
    mimeType: image.type,
    originalName: local.originalName ?? local.title,
    postedBy: local.postedBy ?? 'Unknown user',
    schemaVersion: CLOUD_PHOTO_SCHEMA_VERSION,
    title: local.title,
    updatedAt: local.updatedAt ?? now,
  }

  return local.kind === 'placed' ? {
    ...common,
    city: local.city,
    kind: 'placed',
    lat: local.lat,
    lng: local.lng,
    place: local.place,
    reason: null,
    takenAt: local.takenAt,
    tone: local.tone,
  } : {
    ...common,
    city: null,
    kind: 'unplaced',
    lat: null,
    lng: null,
    place: null,
    reason: local.reason,
    takenAt: local.takenAt ?? null,
    tone: '#d9859f',
  }
}

function rethrowAccessError(error: unknown) {
  if (error instanceof CloudPhotoStorageError && (error.status === 401 || error.status === 503)) {
    throw error
  }
}

type RetryOptions = {
  delaysMs?: number[]
  sleep?: (delayMs: number) => Promise<void>
}

export async function retryCloudOperation<T>(
  operation: () => Promise<T>,
  options: RetryOptions = {},
): Promise<T> {
  const delays = options.delaysMs ?? [300, 900]
  const sleep = options.sleep ?? ((delayMs: number) =>
    new Promise<void>((resolve) => globalThis.setTimeout(resolve, delayMs)))

  for (let attempt = 0; ; attempt += 1) {
    try {
      return await operation()
    } catch (error) {
      if (attempt >= delays.length || !isTransientCloudError(error)) throw error
      await sleep(delays[attempt])
    }
  }
}

function isTransientCloudError(error: unknown): boolean {
  if (!(error instanceof CloudPhotoStorageError)) return true
  return error.status === 408 || error.status === 429 || error.status >= 500
}
