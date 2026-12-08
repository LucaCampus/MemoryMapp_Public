import type { Photo } from '../types/photo'
import type { MediaType } from '../types/media'
import { isVideoMedia, mediaTypeForFile } from '../types/media.ts'
import { createClientId } from './createClientId.ts'
import { readVideoCapturedAt, readVideoGps } from './videoMetadata.ts'
import { compressVideo } from './compressVideo.ts'

export type UnplacedPhoto = {
  id: string
  title: string
  description: string
  mediaType?: MediaType
  postedBy?: string
  takenAt?: string
  src: string
  reason: string
}

export type PhotoImportInput = {
  description: string
  file: File
  locationFallback: PhotoLocationFallback
  useCurrentLocation?: boolean
  title: string
}

export type PhotoLocationFallback =
  | { kind: 'unplaced' }
  | { kind: 'map' }
  | {
      city: string
      color: string
      kind: 'coordinates'
      lat: number
      lng: number
      place: string
    }

export type ImportResult = {
  diagnostics: ImportDiagnostic[]
  placed: ImportedPlacedPhoto[]
  unplaced: ImportedUnplacedPhoto[]
}

export type ImportDiagnostic = {
  compression?: 'compressed' | 'original'
  compressedSize?: number
  id: string
  fileName: string
  mimeType: string
  fileSize: number
  exifStatus: 'found' | 'missing' | 'error'
  gpsStatus: 'found' | 'missing'
  takenAt: string | null
  lat: number | null
  lng: number | null
  errorMessage: string | null
}

export type ImportedPlacedPhoto = {
  image: Blob
  photo: Photo
}

export type ImportedUnplacedPhoto = {
  locationFallback: PhotoLocationFallback
  image: Blob
  photo: UnplacedPhoto
}

export type ExifData = {
  GPSLatitude?: number
  GPSLongitude?: number
  DateTimeOriginal?: Date
}

type ParsedGps = {
  latitude: number
  longitude: number
}

type ExifrModule = typeof import('exifr')

let exifrModulePromise: Promise<ExifrModule> | null = null
const gpsByFile = new WeakMap<File, Promise<ParsedGps | undefined>>()

export async function photoHasGps(file: File): Promise<boolean> {
  try {
    const gps = await readMediaGps(file)

    return hasGps(gpsToExif(gps))
  } catch {
    return false
  }
}

export async function importPhotoFiles(
  imports: PhotoImportInput[],
  postedBy = 'Unknown user',
  onProcessed?: (index: number, diagnostic: ImportDiagnostic) => void,
  onCompressing?: (index: number) => void,
): Promise<ImportResult> {
  // Mobile browsers have a much smaller memory budget than desktop browsers.
  // Reading many full-resolution media files in parallel can make the OS terminate
  // the tab, so imports are deliberately processed one at a time.
  const results: Awaited<ReturnType<typeof importPhotoFile>>[] = []

  for (const [index, photoImport] of imports.entries()) {
    const result = await importPhotoFile(photoImport, postedBy, () => onCompressing?.(index))
    results.push(result)
    onProcessed?.(index, result.diagnostic)
  }

  return {
    diagnostics: results.map((result) => result.diagnostic),
    placed: results.flatMap((result) =>
      result.kind === 'placed' ? [{ image: result.image, photo: result.photo }] : [],
    ),
    unplaced: results.flatMap((result) =>
      result.kind === 'unplaced'
        ? [{
            image: result.image,
            locationFallback: result.locationFallback,
            photo: result.photo,
          }]
        : [],
    ),
  }
}

async function importPhotoFile(
  photoImport: PhotoImportInput,
  postedBy: string,
  onCompressing?: () => void,
): Promise<
  | { kind: 'placed'; image: Blob; photo: Photo; diagnostic: ImportDiagnostic }
  | {
      kind: 'unplaced'
      image: Blob
      locationFallback: PhotoLocationFallback
      photo: UnplacedPhoto
      diagnostic: ImportDiagnostic
    }
> {
  const { file } = photoImport
  let image: Blob = file
  let src = ''
  const id = createClientId('photo')
  const title = photoImport.title.trim()
  const description = photoImport.description.trim()
  const mediaType = mediaTypeForFile(file) ?? 'image'
  const fallbackTakenAt = Number.isFinite(file.lastModified) && file.lastModified > 0
    ? new Date(file.lastModified)
    : undefined

  try {
    let gps: ParsedGps | undefined
    let dateExif: ExifData | undefined
    let gpsError: unknown
    let dateError: unknown

    try {
      gps = await readMediaGps(file)
    } catch (error) {
      gpsError = error
    }

    // Date parsing is independent so malformed date metadata cannot hide
    // otherwise valid GPS in either a picture or a video.
    try {
      const capturedAt = await readMediaCapturedAt(file, mediaType)
      dateExif = capturedAt ? { DateTimeOriginal: capturedAt } : undefined
    } catch (error) {
      dateError = error
    }

    if (gpsError && dateError) {
      throw gpsError
    }

    const exif: ExifData | undefined = gps || dateExif
      ? {
          DateTimeOriginal: dateExif?.DateTimeOriginal,
          GPSLatitude: gps?.latitude,
          GPSLongitude: gps?.longitude,
        }
      : undefined

    if (photoImport.useCurrentLocation && photoImport.locationFallback.kind === 'coordinates') {
      gps = {
        latitude: photoImport.locationFallback.lat,
        longitude: photoImport.locationFallback.lng,
      }
    }

    const locationExif: ExifData | undefined = gps
      ? { ...exif, GPSLatitude: gps.latitude, GPSLongitude: gps.longitude }
      : exif

    if (isVideoMedia(mediaType)) {
      onCompressing?.()
      image = await compressVideo(file)
    }
    src = URL.createObjectURL(image)
    const compression = isVideoMedia(mediaType)
      ? { compression: image === file ? 'original' as const : 'compressed' as const, compressedSize: image.size }
      : {}

    if (!hasGps(locationExif)) {
      return {
        diagnostic: { ...buildDiagnostic({
          exif: locationExif,
          file,
          id,
          errorMessage: null,
        }), ...compression },
        image,
        kind: 'unplaced',
        locationFallback: photoImport.locationFallback,
        photo: {
          id,
          mediaType,
          postedBy,
          takenAt: formatTakenAt(locationExif?.DateTimeOriginal, fallbackTakenAt),
          title,
          description,
          src,
          reason: 'The selected file contains no GPS metadata',
        },
      }
    }

    return {
      diagnostic: { ...buildDiagnostic({
        exif: locationExif,
        file,
        id,
        errorMessage: null,
      }), ...compression },
      image,
      kind: 'placed',
      photo: {
        id,
        mediaType,
        postedBy,
        title,
        description,
        city: photoImport.useCurrentLocation ? 'Posizione attuale' : 'Imported media',
        place: photoImport.useCurrentLocation ? 'Foto scattata qui' : 'Imported GPS',
        lat: locationExif.GPSLatitude,
        lng: locationExif.GPSLongitude,
        takenAt: formatTakenAt(locationExif.DateTimeOriginal, fallbackTakenAt),
        src,
        tone: colorFromName(file.name),
      },
    }
  } catch (error) {
    if (!src) src = URL.createObjectURL(file)
    return {
      diagnostic: buildDiagnostic({
        exif: undefined,
        file,
        id,
        errorMessage: error instanceof Error ? error.message : 'Unknown metadata parse error',
      }),
      image: file,
      kind: 'unplaced',
      locationFallback: photoImport.locationFallback,
      photo: {
        id,
        mediaType,
        postedBy,
        takenAt: formatTakenAt(undefined, fallbackTakenAt),
        title,
        description,
        src,
        reason: 'Could not read location metadata',
      },
    }
  }
}

function loadExifr(): Promise<ExifrModule> {
  exifrModulePromise ??= import('exifr')

  return exifrModulePromise
}

function readMediaGps(file: File): Promise<ParsedGps | undefined> {
  const cachedGps = gpsByFile.get(file)

  if (cachedGps) return cachedGps

  const gps = isVideoMedia(mediaTypeForFile(file) ?? 'image')
    ? readVideoGps(file)
    : loadExifr().then((exifr) => exifr.gps(file) as Promise<ParsedGps | undefined>)
  gpsByFile.set(file, gps)

  return gps
}

async function readMediaCapturedAt(file: File, mediaType: MediaType): Promise<Date | undefined> {
  if (isVideoMedia(mediaType)) return readVideoCapturedAt(file)
  const exifr = await loadExifr()
  const dateExif = await exifr.parse(file, { pick: ['DateTimeOriginal'] }) as ExifData | undefined
  return dateExif?.DateTimeOriginal
}

function gpsToExif(gps: ParsedGps | undefined): ExifData | undefined {
  if (!gps) return undefined

  return {
    GPSLatitude: gps.latitude,
    GPSLongitude: gps.longitude,
  }
}

export function hasGps(exif: ExifData | undefined): exif is Required<Pick<ExifData, 'GPSLatitude' | 'GPSLongitude'>> &
  ExifData {
  return typeof exif?.GPSLatitude === 'number'
    && Number.isFinite(exif.GPSLatitude)
    && exif.GPSLatitude >= -90
    && exif.GPSLatitude <= 90
    && typeof exif.GPSLongitude === 'number'
    && Number.isFinite(exif.GPSLongitude)
    && exif.GPSLongitude >= -180
    && exif.GPSLongitude <= 180
}

function buildDiagnostic({
  exif,
  file,
  id,
  errorMessage,
}: {
  exif: ExifData | undefined
  file: File
  id: string
  errorMessage: string | null
}): ImportDiagnostic {
  return {
    id,
    fileName: file.name,
    mimeType: file.type || 'unknown',
    fileSize: file.size,
    exifStatus: errorMessage ? 'error' : exif ? 'found' : 'missing',
    gpsStatus: hasGps(exif) ? 'found' : 'missing',
    takenAt: exif?.DateTimeOriginal?.toISOString() ?? null,
    lat: hasGps(exif) ? exif.GPSLatitude : null,
    lng: hasGps(exif) ? exif.GPSLongitude : null,
    errorMessage,
  }
}

export function formatTakenAt(value: Date | undefined, fallback = new Date()): string {
  const date = value && Number.isFinite(value.getTime()) ? value : fallback
  return date.toISOString()
}

export function readableFileName(name: string): string {
  return name.replace(/\.[^.]+$/, '').replaceAll(/[_-]+/g, ' ')
}

function colorFromName(name: string): string {
  const palette = ['#66877d', '#b95f7d', '#c08a9e', '#8b789b', '#7b344d', '#4f7373']
  let hash = 0x811c9dc5

  for (let index = 0; index < name.length; index += 1) {
    hash ^= name.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  const index = (hash >>> 0) % palette.length

  return palette[index]
}

