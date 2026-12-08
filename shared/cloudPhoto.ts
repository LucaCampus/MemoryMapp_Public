export const CLOUD_PHOTO_SCHEMA_VERSION = 2 as const

export type CloudPhoto = {
  city: string | null
  createdAt: string
  description: string
  id: string
  imageSize: number
  chunkCount?: number
  chunkSession?: string
  kind: 'placed' | 'unplaced'
  lat: number | null
  lng: number | null
  mediaType: 'image' | 'video'
  mimeType: string
  originalName: string
  place: string | null
  postedBy?: string
  reason: string | null
  schemaVersion: typeof CLOUD_PHOTO_SCHEMA_VERSION
  takenAt: string | null
  title: string
  tone: string
  updatedAt: string
}

export type CloudPhotoListResponse = {
  photos: CloudPhoto[]
  missingMedia?: CloudPhoto[]
}

export type CloudPhotoUploadResponse = {
  photo: CloudPhoto
}

export type CloudErrorResponse = {
  error: string
}
