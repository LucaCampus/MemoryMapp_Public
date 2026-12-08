export type MediaType = 'image' | 'video'

const IMAGE_FILE_EXTENSION = /\.(?:avif|bmp|gif|heic|heif|jpe?g|png|tiff?|webp)$/i
const VIDEO_FILE_EXTENSION = /\.(?:m4v|mov|mp4|ogv|webm)$/i

export function mediaTypeForFile(file: Pick<File, 'name' | 'type'>): MediaType | null {
  if (file.type.startsWith('image/')) return 'image'
  if (file.type.startsWith('video/')) return 'video'
  if (IMAGE_FILE_EXTENSION.test(file.name)) return 'image'
  if (VIDEO_FILE_EXTENSION.test(file.name)) return 'video'

  return null
}

export function mediaTypeFromMimeType(mimeType: string | undefined): MediaType {
  return mimeType?.startsWith('video/') ? 'video' : 'image'
}

export function isSupportedMediaFile(file: Pick<File, 'name' | 'type'>): boolean {
  return mediaTypeForFile(file) !== null
}

export function isVideoMedia(mediaType: MediaType | undefined): boolean {
  return mediaType === 'video'
}
