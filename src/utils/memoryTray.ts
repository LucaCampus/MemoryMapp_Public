import type { Photo } from '../types/photo.ts'
import type { UnplacedPhoto } from './importPhotos.ts'
import type { BackupStatus } from './photoStorage.ts'
import { canManagePhoto } from '../../shared/photoOwner.ts'

export type MemoryTrayItem = {
  photo: Photo | UnplacedPhoto
  needsPlacement: boolean
  status: BackupStatus
}

export function memoryTrayItems(
  placed: Photo[],
  unplaced: UnplacedPhoto[],
  statuses: Record<string, BackupStatus>,
  userId: string | null,
): MemoryTrayItem[] {
  const items = new Map<string, MemoryTrayItem>()
  for (const photo of placed) {
    const status = statuses[photo.id] ?? 'local-only'
    if (status !== 'backed-up') items.set(photo.id, { photo, needsPlacement: false, status })
  }
  for (const photo of unplaced) {
    if (!canManagePhoto(photo.postedBy, userId)) continue
    items.set(photo.id, { photo, needsPlacement: true, status: statuses[photo.id] ?? 'local-only' })
  }
  return [...items.values()]
}
