const PREFIX = 'mapmemory.portfolio.seenPhotos.'
const sessionSeen = new Map<string, Set<string>>()

export function readSeenPhotos(userId: string): Set<string> {
  const seen = new Set(sessionSeen.get(userId))
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(PREFIX + userId) ?? '[]')
    if (Array.isArray(stored)) for (const id of stored) if (typeof id === 'string') seen.add(id)
  } catch { /* Keep session history if storage is unavailable or corrupt. */ }
  return seen
}

export function markPhotoSeen(userId: string, photoId: string): void {
  const seen = readSeenPhotos(userId)
  if (seen.has(photoId)) return
  seen.add(photoId)
  sessionSeen.set(userId, seen)
  try { localStorage.setItem(PREFIX + userId, JSON.stringify([...seen])) } catch { /* Session fallback. */ }
  window.dispatchEvent(new Event('memory-seen'))
}
