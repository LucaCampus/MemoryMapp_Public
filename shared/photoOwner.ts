export type PhotoUserId = 'andrea' | 'sofia'

export function photoOwnerId(postedBy: string | undefined): PhotoUserId | null {
  const label = postedBy?.trim().toLocaleLowerCase('it-IT') ?? ''
  if (label.startsWith('andrea')) return 'andrea'
  if (label.startsWith('sofia')) return 'sofia'
  return null
}

export function canManagePhoto(postedBy: string | undefined, userId: string | null): boolean {
  return userId !== null && photoOwnerId(postedBy) === userId
}

export function photoPublisherLabel(userId: PhotoUserId): string {
  return userId === 'andrea' ? 'Andrea🐙' : 'Sofia🐙'
}

type EditablePhotoInfo = {
  postedBy?: string
  title: string
  description: string
  kind: 'placed' | 'unplaced'
  lat: number | null
  lng: number | null
  city: string | null
  place: string | null
  reason: string | null
  takenAt: string | null
  tone: string
  createdAt: string
}

export function canReplacePhotoInfo(current: EditablePhotoInfo, next: EditablePhotoInfo, userId: string | null): boolean {
  if (current.postedBy !== next.postedBy) return false
  const fields: (keyof EditablePhotoInfo)[] = [
    'title', 'description', 'kind', 'lat', 'lng', 'city', 'place', 'reason', 'takenAt', 'tone', 'createdAt',
  ]
  return fields.every((field) => current[field] === next[field]) || canManagePhoto(current.postedBy, userId)
}
