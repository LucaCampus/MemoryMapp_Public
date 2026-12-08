import { loadDemoPhotos } from '../data/demo.ts'
import type { Photo } from '../types/photo'
import { createPhotoThumbnail } from './cloudImage.ts'
import type { MediaType } from '../types/media'
import { mediaTypeFromMimeType } from '../types/media.ts'
import type { UnplacedPhoto } from './importPhotos'

const DB_NAME = 'memorymapp-portfolio-original'
const DB_VERSION = 2
const PORTFOLIO_STORE = 'portfolio'
const PHOTO_STORE = 'photos'
const DELETION_STORE = 'cloud-deletions'

export type BackupStatus = 'local-only' | 'backup-pending' | 'metadata-pending' | 'backed-up' | 'backup-failed'

export type StoredPlacedPhoto = Omit<Photo, 'src'> & {
  thumbnail?: Blob
  kind: 'placed'
  image: Blob
  backupStatus?: BackupStatus
  createdAt?: string
  originalName?: string
  updatedAt?: string
}

export type StoredUnplacedPhoto = Omit<UnplacedPhoto, 'src'> & {
  thumbnail?: Blob
  kind: 'unplaced'
  image: Blob
  backupStatus?: BackupStatus
  createdAt?: string
  originalName?: string
  updatedAt?: string
}

export type StoredPhoto = StoredPlacedPhoto | StoredUnplacedPhoto

export type CloudDeletion = {
  id: string
  deletedAt: string
}

export type SavePhotoOptions = {
  backupStatus?: BackupStatus
  createdAt?: string
  originalName?: string
  updatedAt?: string
}

export type HydratedPlacedPhoto = {
  backupStatus: BackupStatus
  image: Blob
  photo: Photo
  updatedAt?: string
}

export type HydratedUnplacedPhoto = {
  backupStatus: BackupStatus
  image: Blob
  photo: UnplacedPhoto
  updatedAt?: string
}

export type HydratedPhotos = {
  placed: HydratedPlacedPhoto[]
  unplaced: HydratedUnplacedPhoto[]
}

export type PhotoStorageEstimate = {
  persisted: boolean | null
  quota: number | null
  usage: number | null
  usageRatio: number | null
}

export async function savePlacedPhoto(
  photo: Photo,
  image: Blob,
  options: BackupStatus | SavePhotoOptions = 'local-only',
): Promise<void> {
  const metadata = normalizeSaveOptions(options, photo.title)
  await putStoredPhoto({
    city: photo.city,
    id: photo.id,
    lat: photo.lat,
    lng: photo.lng,
    mediaType: photo.mediaType ?? mediaTypeFromMimeType(image.type),
    place: photo.place,
    postedBy: photo.postedBy,
    takenAt: photo.takenAt,
    title: photo.title,
    description: photo.description,
    tone: photo.tone,
    image,
    ...metadata,
    kind: 'placed',
  })
}

export async function saveUnplacedPhoto(
  photo: UnplacedPhoto,
  image: Blob,
  options: BackupStatus | SavePhotoOptions = 'local-only',
): Promise<void> {
  const metadata = normalizeSaveOptions(options, photo.title)
  await putStoredPhoto({
    id: photo.id,
    reason: photo.reason,
    title: photo.title,
    description: photo.description,
    image,
    mediaType: photo.mediaType ?? mediaTypeFromMimeType(image.type),
    postedBy: photo.postedBy,
    takenAt: photo.takenAt,
    ...metadata,
    kind: 'unplaced',
  })
}

export async function placeStoredPhoto(
  photo: Photo,
  backupStatus: BackupStatus,
): Promise<BackupStatus | null> {
  const db = await openPhotoDb()
  const transaction = db.transaction(PHOTO_STORE, 'readwrite')
  const store = transaction.objectStore(PHOTO_STORE)
  const record = await requestToPromise<StoredPhoto | undefined>(store.get(photo.id))

  if (!record) {
    await transactionDone(transaction)
    db.close()
    return null
  }

  const now = new Date().toISOString()
  const nextBackupStatus = backupStatusForPlacement(record, backupStatus)
  store.put({
    backupStatus: nextBackupStatus,
    city: photo.city,
    createdAt: record.createdAt ?? now,
    description: photo.description,
    id: photo.id,
    image: record.image,
    thumbnail: record.thumbnail,
    kind: 'placed',
    lat: photo.lat,
    lng: photo.lng,
    mediaType: photo.mediaType ?? record.mediaType ?? mediaTypeFromMimeType(record.image.type),
    originalName: record.originalName ?? record.title,
    place: photo.place,
    postedBy: photo.postedBy ?? record.postedBy,
    takenAt: photo.takenAt,
    title: photo.title,
    tone: photo.tone,
    updatedAt: now,
  } satisfies StoredPlacedPhoto)

  await transactionDone(transaction)
  db.close()
  return nextBackupStatus
}

export function backupStatusForPlacement(record: StoredPhoto, requested: BackupStatus): BackupStatus {
  if (requested === 'local-only') return 'local-only'
  const previous = getBackupStatus(record)
  return previous === 'backed-up' || previous === 'metadata-pending'
    ? 'metadata-pending' : 'backup-pending'
}

export async function saveRemotePhotoIfNewer(
  photo: Photo | UnplacedPhoto,
  image: Blob,
  options: SavePhotoOptions,
  recoverySnapshot?: StoredPhoto,
): Promise<boolean> {
  const metadata = normalizeSaveOptions(options, photo.title)
  const storedPhoto: StoredPhoto = 'lat' in photo
    ? {
        city: photo.city,
        description: photo.description,
        id: photo.id,
        image,
        kind: 'placed',
        lat: photo.lat,
        lng: photo.lng,
        mediaType: photo.mediaType ?? mediaTypeFromMimeType(image.type),
        place: photo.place,
        postedBy: photo.postedBy,
        takenAt: photo.takenAt,
        title: photo.title,
        tone: photo.tone,
        ...metadata,
      }
    : {
        description: photo.description,
        id: photo.id,
        image,
        kind: 'unplaced',
        mediaType: photo.mediaType ?? mediaTypeFromMimeType(image.type),
        postedBy: photo.postedBy,
        takenAt: photo.takenAt,
        reason: photo.reason,
        title: photo.title,
        ...metadata,
      }

  return putStoredPhotoIfRemoteNewer(storedPhoto, recoverySnapshot)
}

export async function seedPortfolioPhotos(): Promise<void> {
  const db = await openPhotoDb()
  try {
    const check = db.transaction(PORTFOLIO_STORE)
    if (await requestToPromise(check.objectStore(PORTFOLIO_STORE).get('seeded'))) return

    const photos = await loadDemoPhotos()
    const transaction = db.transaction([PHOTO_STORE, PORTFOLIO_STORE], 'readwrite')
    const done = transactionDone(transaction)
    const portfolio = transaction.objectStore(PORTFOLIO_STORE)
    const seeded = portfolio.get('seeded')
    seeded.onsuccess = () => {
      if (seeded.result) return
      const store = transaction.objectStore(PHOTO_STORE)
      photos.forEach(photo => store.add(photo))
      portfolio.put(true, 'seeded')
    }
    await done
  } finally {
    db.close()
  }
}

export async function loadStoredPhotos(): Promise<HydratedPhotos> {
  const db = await openPhotoDb()
  const transaction = db.transaction(PHOTO_STORE, 'readonly')
  const records = await requestToPromise<StoredPhoto[]>(
    transaction.objectStore(PHOTO_STORE).getAll(),
  )

  db.close()

  return hydrateStoredRecords(records)
}

/** Cache only derived pixels: never replace the original or change sync timestamps. */
export async function loadPhotoThumbnail(photoId: string, src: string, signal: AbortSignal): Promise<Blob> {
  const db = await openPhotoDb()
  let record: StoredPhoto | undefined
  try {
    record = await requestToPromise<StoredPhoto | undefined>(db.transaction(PHOTO_STORE, 'readonly').objectStore(PHOTO_STORE).get(photoId))
  } finally { db.close() }
  signal.throwIfAborted()
  if (record?.thumbnail instanceof Blob) return record.thumbnail
  const image = record?.image ?? await fetch(src, { signal }).then((response) => {
    if (!response.ok) throw new Error('Impossibile caricare l’anteprima')
    return response.blob()
  })
  signal.throwIfAborted()
  if (!image) throw new Error('L’anteprima non è disponibile')
  const thumbnail = await createPhotoThumbnail(image)
  signal.throwIfAborted()
  if (!record) return thumbnail

  // Read again after decoding: a cloud sync, edit, or deletion may have intervened.
  let cacheDb: IDBDatabase | undefined
  try {
    cacheDb = await openPhotoDb()
    const transaction = cacheDb.transaction(PHOTO_STORE, 'readwrite')
    const store = transaction.objectStore(PHOTO_STORE)
    const current = await requestToPromise<StoredPhoto | undefined>(store.get(photoId))
    if (current && current.updatedAt === record.updatedAt && current.image.size === image.size && current.image.type === image.type) {
      store.put({ ...current, thumbnail })
    }
    await transactionDone(transaction)
  } catch {
    // Storage pressure must not prevent displaying the generated preview.
  } finally { cacheDb?.close() }
  return thumbnail
}

export async function deleteStoredPhoto(photoId: string): Promise<void> {
  const db = await openPhotoDb()
  const transaction = db.transaction(PHOTO_STORE, 'readwrite')

  await requestToPromise(transaction.objectStore(PHOTO_STORE).delete(photoId))
  await transactionDone(transaction)
  db.close()
}

export async function queueCloudPhotoDeletion(photoId: string): Promise<void> {
  const db = await openPhotoDb()
  const transaction = db.transaction([PHOTO_STORE, DELETION_STORE], 'readwrite')
  const photos = transaction.objectStore(PHOTO_STORE)
  const record = await requestToPromise<StoredPhoto | undefined>(photos.get(photoId))

  photos.delete(photoId)
  if (record && getBackupStatus(record) !== 'local-only') {
    transaction.objectStore(DELETION_STORE).put({
      deletedAt: new Date().toISOString(),
      id: photoId,
    } satisfies CloudDeletion)
  }

  await transactionDone(transaction)
  db.close()
}

/** Delete a cloud memory even when its media never reached this device. */
export async function queueCloudOnlyPhotoDeletion(photoId: string): Promise<void> {
  const db = await openPhotoDb()
  const transaction = db.transaction([PHOTO_STORE, DELETION_STORE], 'readwrite')
  // A download already in flight may have saved this record after the UI
  // identified it as cloud-only. Remove both copies in one transaction.
  transaction.objectStore(PHOTO_STORE).delete(photoId)
  transaction.objectStore(DELETION_STORE).put({
    deletedAt: new Date().toISOString(),
    id: photoId,
  } satisfies CloudDeletion)
  await transactionDone(transaction)
  db.close()
}

export async function loadStoredPhotoRecords(): Promise<StoredPhoto[]> {
  const db = await openPhotoDb()
  const transaction = db.transaction(PHOTO_STORE, 'readonly')
  const records = await requestToPromise<StoredPhoto[]>(transaction.objectStore(PHOTO_STORE).getAll())
  db.close()
  return records
}

export async function loadCloudDeletions(): Promise<CloudDeletion[]> {
  const db = await openPhotoDb()
  const transaction = db.transaction(DELETION_STORE, 'readonly')
  const records = await requestToPromise<CloudDeletion[]>(transaction.objectStore(DELETION_STORE).getAll())
  db.close()
  return records
}

export async function removeCloudDeletion(photoId: string): Promise<void> {
  const db = await openPhotoDb()
  const transaction = db.transaction(DELETION_STORE, 'readwrite')
  transaction.objectStore(DELETION_STORE).delete(photoId)
  await transactionDone(transaction)
  db.close()
}

export async function updateStoredPhotoBackupStatus(
  photoId: string,
  backupStatus: BackupStatus,
): Promise<void> {
  const db = await openPhotoDb()
  const transaction = db.transaction(PHOTO_STORE, 'readwrite')
  const store = transaction.objectStore(PHOTO_STORE)
  const record = await requestToPromise<StoredPhoto | undefined>(store.get(photoId))
  if (record) store.put({ ...record, backupStatus })
  await transactionDone(transaction)
  db.close()
}

export async function updateStoredPhotoSyncMetadata(
  photoId: string,
  createdAt: string,
  updatedAt: string,
  uploadedSnapshot: StoredPhoto,
): Promise<boolean> {
  const db = await openPhotoDb()
  const transaction = db.transaction(PHOTO_STORE, 'readwrite')
  const store = transaction.objectStore(PHOTO_STORE)
  const record = await requestToPromise<StoredPhoto | undefined>(store.get(photoId))
  const unchanged = shouldMarkUploadedPhotoBackedUp(record, uploadedSnapshot)
  if (unchanged && record) store.put({ ...record, backupStatus: 'backed-up', createdAt, updatedAt })
  await transactionDone(transaction)
  db.close()
  return unchanged
}

export function shouldMarkUploadedPhotoBackedUp(
  current: StoredPhoto | undefined,
  uploadedSnapshot: StoredPhoto,
): boolean {
  return canRestoreCloudPhoto(current, {
    ...uploadedSnapshot,
    backupStatus: uploadedSnapshot.backupStatus === 'metadata-pending' ? 'metadata-pending' : 'backup-pending',
  })
}

export async function updateStoredPhotoDetails(
  photoId: string,
  title: string,
  description: string,
): Promise<BackupStatus | null> {
  const db = await openPhotoDb()
  const transaction = db.transaction(PHOTO_STORE, 'readwrite')
  const store = transaction.objectStore(PHOTO_STORE)
  const record = await requestToPromise<StoredPhoto | undefined>(store.get(photoId))

  if (!record) {
    await transactionDone(transaction)
    db.close()
    return null
  }

  const backupStatus = backupStatusForDetailsEdit(record)
  store.put({
    ...record,
    backupStatus,
    description: description.trim(),
    title: title.trim(),
    updatedAt: new Date().toISOString(),
  })
  await transactionDone(transaction)
  db.close()
  return backupStatus
}

export async function setStoredPhotoPublisher(
  photoId: string,
  label: string,
  cloudUpdatedAt?: string,
): Promise<BackupStatus | null> {
  const db = await openPhotoDb()
  const transaction = db.transaction(PHOTO_STORE, 'readwrite')
  const store = transaction.objectStore(PHOTO_STORE)
  const record = await requestToPromise<StoredPhoto | undefined>(store.get(photoId))
  if (!record) {
    await transactionDone(transaction)
    db.close()
    return null
  }
  const backupStatus: BackupStatus = cloudUpdatedAt
    ? 'backed-up'
    : getBackupStatus(record) === 'local-only' ? 'local-only' : 'backup-pending'
  store.put({ ...record, postedBy: label, backupStatus, updatedAt: cloudUpdatedAt ?? new Date().toISOString() })
  await transactionDone(transaction)
  db.close()
  return backupStatus
}

export function backupStatusForDetailsEdit(record: StoredPhoto): BackupStatus {
  const previousStatus = getBackupStatus(record)
  if (previousStatus === 'local-only') return 'local-only'
  if ((record.mediaType ?? mediaTypeFromMimeType(record.image.type)) === 'video' &&
      (previousStatus === 'backed-up' || previousStatus === 'metadata-pending')) return 'metadata-pending'
  return 'backup-pending'
}

export async function markLocalPhotosForCloudUpload(): Promise<number> {
  const db = await openPhotoDb()
  const transaction = db.transaction(PHOTO_STORE, 'readwrite')
  const store = transaction.objectStore(PHOTO_STORE)
  const records = await requestToPromise<StoredPhoto[]>(store.getAll())
  const now = new Date().toISOString()
  let marked = 0

  for (const record of records) {
    if (getBackupStatus(record) !== 'local-only') continue
    store.put({
      ...record,
      backupStatus: 'backup-pending',
      createdAt: record.createdAt ?? now,
      originalName: record.originalName ?? record.title,
      updatedAt: now,
    })
    marked += 1
  }

  await transactionDone(transaction)
  db.close()
  return marked
}

export async function restoreStoredPhotosBackup(file: Blob): Promise<HydratedPhotos> {
  const records = await readBackupRecords(file)
  const db = await openPhotoDb()
  const transaction = db.transaction(PHOTO_STORE, 'readwrite')
  const store = transaction.objectStore(PHOTO_STORE)
  const writes = records.map((record) => requestToPromise(store.put(record)))

  await Promise.all(writes)
  await transactionDone(transaction)
  db.close()

  return hydrateStoredRecords(records)
}

function hydrateStoredRecords(records: StoredPhoto[]): HydratedPhotos {
  return records.reduce<HydratedPhotos>(
    (photos, record) => {
      if (record.kind === 'placed') {
        photos.placed.push({
          backupStatus: getBackupStatus(record),
          image: record.image,
          updatedAt: record.updatedAt,
          photo: {
            id: record.id,
            title: record.title,
            description: record.description ?? '',
            city: record.city,
            place: record.place,
            lat: record.lat,
            lng: record.lng,
            mediaType: record.mediaType ?? mediaTypeFromMimeType(record.image.type),
            postedBy: record.postedBy ?? 'Unknown user',
            takenAt: record.takenAt,
            src: URL.createObjectURL(record.image),
            tone: record.tone,
          },
        })
        return photos
      }

      photos.unplaced.push({
        backupStatus: getBackupStatus(record),
        image: record.image,
        updatedAt: record.updatedAt,
        photo: {
          id: record.id,
          title: record.title,
          description: record.description ?? '',
          mediaType: record.mediaType ?? mediaTypeFromMimeType(record.image.type),
          postedBy: record.postedBy ?? 'Unknown user',
          takenAt: record.takenAt,
          src: URL.createObjectURL(record.image),
          reason: record.reason,
        },
      })

      return photos
    },
    { placed: [], unplaced: [] },
  )
}

export async function requestPersistentPhotoStorage(): Promise<boolean | null> {
  if (!navigator.storage?.persist) {
    return null
  }

  return navigator.storage.persist()
}

export async function getPhotoStorageEstimate(): Promise<PhotoStorageEstimate> {
  const [persisted, estimate] = await Promise.all([
    navigator.storage?.persisted ? navigator.storage.persisted() : Promise.resolve(null),
    navigator.storage?.estimate
      ? navigator.storage.estimate()
      : Promise.resolve<StorageEstimate>({}),
  ])
  const quota = estimate.quota ?? null
  const usage = estimate.usage ?? null

  return {
    persisted,
    quota,
    usage,
    usageRatio: quota && usage ? usage / quota : null,
  }
}

export async function exportStoredPhotosBackup(): Promise<Blob> {
  const db = await openPhotoDb()
  const transaction = db.transaction(PHOTO_STORE, 'readonly')
  const records = await requestToPromise<StoredPhoto[]>(
    transaction.objectStore(PHOTO_STORE).getAll(),
  )

  db.close()

  const photos = await Promise.all(
    records.map(async (record) => ({
      ...record,
      thumbnail: undefined,
      backupStatus: getBackupStatus(record),
      image: {
        dataUrl: await blobToDataUrl(record.image),
        size: record.image.size,
        type: record.image.type || 'application/octet-stream',
      },
    })),
  )

  return new Blob(
    [
      JSON.stringify(
        {
          app: 'MapMemory',
          exportedAt: new Date().toISOString(),
          formatVersion: 1,
          photos,
        },
        null,
        2,
      ),
    ],
    { type: 'application/json' },
  )
}

async function putStoredPhoto(photo: StoredPhoto): Promise<void> {
  const db = await openPhotoDb()
  const transaction = db.transaction(PHOTO_STORE, 'readwrite')

  await requestToPromise(transaction.objectStore(PHOTO_STORE).put(photo))
  await transactionDone(transaction)
  db.close()
}

async function putStoredPhotoIfRemoteNewer(photo: StoredPhoto, recoverySnapshot?: StoredPhoto): Promise<boolean> {
  const db = await openPhotoDb()
  const transaction = db.transaction([PHOTO_STORE, DELETION_STORE], 'readwrite')
  const store = transaction.objectStore(PHOTO_STORE)
  const current = await requestToPromise<StoredPhoto | undefined>(store.get(photo.id))
  const pendingDeletion = await requestToPromise<CloudDeletion | undefined>(transaction.objectStore(DELETION_STORE).get(photo.id))

  if (
    pendingDeletion
    ||
    !photo.updatedAt
    || (recoverySnapshot
      ? !canRestoreCloudPhoto(current, recoverySnapshot)
      : !shouldApplyRemotePhoto(current?.updatedAt, photo.updatedAt, current?.backupStatus))
  ) {
    await transactionDone(transaction)
    db.close()
    return false
  }

  store.put(photo)
  await transactionDone(transaction)
  db.close()
  return true
}

/** Do not replace a draft edited or deleted while the cloud copy was downloading. */
export function canRestoreCloudPhoto(current: StoredPhoto | undefined, snapshot: StoredPhoto): boolean {
  if (!current || current.id !== snapshot.id) return false
  const metadata = ({ image, ...record }: StoredPhoto) => {
    delete record.thumbnail
    return JSON.stringify({ ...record, imageSize: image.size, imageType: image.type },
      [...Object.keys(record), 'imageSize', 'imageType'].sort())
  }
  return metadata(current) === metadata(snapshot)
}

export function shouldApplyRemotePhoto(
  localUpdatedAt: string | undefined,
  remoteUpdatedAt: string,
  localBackupStatus?: BackupStatus,
): boolean {
  if (localBackupStatus === 'backup-pending' || localBackupStatus === 'metadata-pending' || localBackupStatus === 'backup-failed') {
    return false
  }
  if (!localUpdatedAt) return true

  const localTime = Date.parse(localUpdatedAt)
  const remoteTime = Date.parse(remoteUpdatedAt)
  if (Number.isNaN(remoteTime)) return false
  if (Number.isNaN(localTime)) return true
  return remoteTime > localTime
}

function openPhotoDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)

    request.onupgradeneeded = () => {
      const db = request.result

      if (!db.objectStoreNames.contains(PHOTO_STORE)) {
        db.createObjectStore(PHOTO_STORE, { keyPath: 'id' })
      }
      db.createObjectStore(PORTFOLIO_STORE)
      if (!db.objectStoreNames.contains(DELETION_STORE)) {
        db.createObjectStore(DELETION_STORE, { keyPath: 'id' })
      }
    }

    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('IndexedDB upgrade was blocked'))
  })
}

function getBackupStatus(photo: StoredPhoto): BackupStatus {
  return photo.backupStatus ?? 'local-only'
}

function normalizeSaveOptions(
  options: BackupStatus | SavePhotoOptions,
  fallbackName: string,
): Required<SavePhotoOptions> {
  const now = new Date().toISOString()
  const values = typeof options === 'string' ? { backupStatus: options } : options

  return {
    backupStatus: values.backupStatus ?? 'local-only',
    createdAt: values.createdAt ?? now,
    originalName: values.originalName ?? fallbackName,
    updatedAt: values.updatedAt ?? now,
  }
}

async function readBackupRecords(file: Blob): Promise<StoredPhoto[]> {
  const payload = JSON.parse(await file.text()) as unknown

  if (!isPhotoBackupPayload(payload)) {
    throw new Error('Questo file non è un backup di MapMemory.')
  }

  return Promise.all(payload.photos.map(readBackupPhoto))
}

async function readBackupPhoto(photo: BackupPhotoPayload): Promise<StoredPhoto> {
  const image = await dataUrlToBlob(photo.image.dataUrl, photo.image.type)

  if (photo.kind === 'placed') {
    return {
      backupStatus: getBackupStatusFromValue(photo.backupStatus),
      city: photo.city,
      id: photo.id,
      image,
      kind: 'placed',
      lat: photo.lat,
      lng: photo.lng,
      mediaType: photo.mediaType ?? mediaTypeFromMimeType(image.type),
      place: photo.place,
      postedBy: photo.postedBy ?? 'Unknown user',
      takenAt: photo.takenAt,
      title: photo.title,
      description: photo.description ?? '',
      tone: photo.tone,
    }
  }

  return {
    backupStatus: getBackupStatusFromValue(photo.backupStatus),
    id: photo.id,
    image,
    kind: 'unplaced',
    mediaType: photo.mediaType ?? mediaTypeFromMimeType(image.type),
    postedBy: photo.postedBy ?? 'Unknown user',
    takenAt: photo.takenAt,
    reason: photo.reason,
    title: photo.title,
    description: photo.description ?? '',
  }
}

type BackupBasePhotoPayload = {
  backupStatus?: unknown
  id: string
  image: {
    dataUrl: string
    type?: string
  }
  mediaType?: MediaType
  postedBy?: string
  title: string
  description?: string
}

type BackupPlacedPhotoPayload = BackupBasePhotoPayload & {
  city: string
  kind: 'placed'
  lat: number
  lng: number
  place: string
  takenAt: string
  tone: string
}

type BackupUnplacedPhotoPayload = BackupBasePhotoPayload & {
  kind: 'unplaced'
  reason: string
  takenAt?: string
}

type BackupPhotoPayload = BackupPlacedPhotoPayload | BackupUnplacedPhotoPayload

export function isPhotoBackupPayload(value: unknown): value is { photos: BackupPhotoPayload[] } {
  if (!value || typeof value !== 'object' || !('photos' in value)) {
    return false
  }

  const photos = (value as { photos: unknown }).photos

  return Array.isArray(photos) && photos.every(isBackupPhotoPayload)
}

function isBackupPhotoPayload(value: unknown): value is BackupPhotoPayload {
  if (!value || typeof value !== 'object') return false

  const photo = value as BackupPhotoPayload

  if (
    typeof photo.id !== 'string' ||
    typeof photo.title !== 'string' ||
    (photo.description !== undefined && typeof photo.description !== 'string') ||
    (photo.postedBy !== undefined && typeof photo.postedBy !== 'string') ||
    (photo.mediaType !== undefined && photo.mediaType !== 'image' && photo.mediaType !== 'video') ||
    !photo.image ||
    typeof photo.image.dataUrl !== 'string'
  ) {
    return false
  }

  if (photo.kind === 'unplaced') {
    return typeof photo.reason === 'string' &&
      (photo.takenAt === undefined || typeof photo.takenAt === 'string')
  }

  return (
    photo.kind === 'placed' &&
    typeof photo.city === 'string' &&
    typeof photo.place === 'string' &&
    typeof photo.lat === 'number' &&
    typeof photo.lng === 'number' &&
    typeof photo.takenAt === 'string' &&
    typeof photo.tone === 'string'
  )
}

function getBackupStatusFromValue(value: unknown): BackupStatus {
  if (
    value === 'local-only' ||
    value === 'backup-pending' ||
    value === 'metadata-pending' ||
    value === 'backed-up' ||
    value === 'backup-failed'
  ) {
    return value
  }

  return 'local-only'
}

async function dataUrlToBlob(dataUrl: string, fallbackType: string | undefined): Promise<Blob> {
  const response = await fetch(dataUrl)
  const blob = await response.blob()

  if (blob.type || !fallbackType) {
    return blob
  }

  return blob.slice(0, blob.size, fallbackType)
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()

    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result)
        return
      }

      reject(new Error('Could not encode photo backup'))
    }
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error)
    transaction.onabort = () => reject(transaction.error)
  })
}
