export const PRESENCE_EXPIRY_MS = 60_000

export type PresenceRecord = {
  accuracy: number
  deviceId: string
  heading: number | null
  label: string
  lat: number
  lng: number
  updatedAt: string
  userId: string
}
