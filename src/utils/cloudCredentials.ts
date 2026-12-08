import { PORTFOLIO_MODE } from '../../shared/features.ts'

export const REMEMBERED_CLOUD_KEY = 'mapmemory.portfolio.cloudAccessKey'
export const SESSION_CLOUD_KEY = 'mapmemory.portfolio.cloudAccessKey.session'

export function readCloudAccessKey() {
  if (PORTFOLIO_MODE) return null

  // MapMemory is intentionally a shared family space: this bearer key grants
  // access to the whole map, not to an isolated per-user photo partition.
  try {
    const key = localStorage.getItem(REMEMBERED_CLOUD_KEY)
    if (key?.trim()) return key.trim()
  } catch { /* A browser may block persistent storage but allow session storage. */ }
  try {
    return sessionStorage.getItem(SESSION_CLOUD_KEY)?.trim() || null
  } catch {
    return null
  }
}
