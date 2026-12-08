import { PORTFOLIO_MODE } from '../../shared/features'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PRESENCE_EXPIRY_MS, type PresenceRecord } from '../../shared/presence'
import type { ConfiguredUser } from '../data/mapConfig'
import { readCloudAccessKey } from '../utils/cloudCredentials'
import { createClientId } from '../utils/createClientId'
import {
  PRESENCE_POLL_INTERVAL_MS,
  PRESENCE_UPDATE_INTERVAL_MS,
} from '../config/timing.ts'

const LEGACY_CLIENT_ID_KEY = 'mapmemory.portfolio.presence.clientId'
const DEVICE_ID_KEY = 'mapmemory.portfolio.presence.deviceId'
const SHARING_KEY = 'mapmemory.portfolio.presence.sharing'

export type LocationStatus = 'locating' | 'available' | 'denied' | 'insecure' | 'unavailable'
export type DisplayPresence = PresenceRecord & { online: boolean }

type PresenceIdentity = {
  deviceId: string
  label: string | null
  userId: string | null
}

export function usePresence(user: ConfiguredUser | null) {
  const [deviceId] = useState(readDeviceId)
  const identity = useMemo<PresenceIdentity>(() => ({
    deviceId,
    label: user?.label ?? null,
    userId: user?.id ?? null,
  }), [deviceId, user?.id, user?.label])
  const latestPosition = useRef<GeolocationPosition | null>(null)
  const [localPosition, setLocalPosition] = useState<PresenceRecord | null>(null)
  const [people, setPeople] = useState<DisplayPresence[]>([])
  const [sharing, setSharingState] = useState(() => localStorage.getItem(SHARING_KEY) === 'true')
  const [locationAttempt, setLocationAttempt] = useState(0)
  const [status, setStatus] = useState<LocationStatus>(
    !window.isSecureContext
      ? 'insecure'
      : 'geolocation' in navigator
        ? 'locating'
        : 'unavailable',
  )

  useEffect(() => {
    latestPosition.current = null
    if (PORTFOLIO_MODE || !identity.userId || !identity.label) return
    if (!window.isSecureContext || !navigator.geolocation) return
    const watchId = navigator.geolocation.watchPosition(
      (next) => {
        if (
          !Number.isFinite(next.coords.latitude)
          || !Number.isFinite(next.coords.longitude)
          || !Number.isFinite(next.coords.accuracy)
        ) {
          setStatus('unavailable')
          return
        }
        latestPosition.current = next
        setLocalPosition(identity.userId && identity.label
          ? toPresence(next, {
              deviceId: identity.deviceId,
              label: identity.label,
              userId: identity.userId,
            })
          : null)
        setStatus('available')
      },
      (error) => setStatus(error.code === error.PERMISSION_DENIED ? 'denied' : 'unavailable'),
      { enableHighAccuracy: true, maximumAge: 5_000, timeout: 20_000 },
    )
    return () => navigator.geolocation.clearWatch(watchId)
  }, [identity, locationAttempt])

  const refresh = useCallback(async () => {
    const key = readCloudAccessKey()
    if (!key) {
      setPeople([])
      return
    }
    const response = await fetch('/api/presence', {
      headers: { Authorization: `Bearer ${key}` },
    })
    if (!response.ok) return
    const body = await response.json() as { presence: PresenceRecord[] }
    const now = Date.now()
    setPeople(body.presence
      .map((person) => ({
        ...person,
        online: now - Date.parse(person.updatedAt) < PRESENCE_EXPIRY_MS,
      })))
  }, [])

  const publish = useCallback(async () => {
    const key = readCloudAccessKey()
    const current = latestPosition.current
    if (
      !sharing
      || document.visibilityState !== 'visible'
      || !key
      || !current
      || !identity.userId
      || !identity.label
    ) return

    const response = await fetch('/api/presence', {
      body: JSON.stringify(toPresence(current, {
        deviceId: identity.deviceId,
        label: identity.label,
        userId: identity.userId,
      })),
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      method: 'POST',
    })
    if (!response.ok) return
    await refresh()
  }, [identity, refresh, sharing])

  useEffect(() => {
    const initial = window.setTimeout(() => void refresh(), 0)
    const poll = window.setInterval(() => void refresh(), PRESENCE_POLL_INTERVAL_MS)
    return () => {
      window.clearTimeout(initial)
      window.clearInterval(poll)
    }
  }, [refresh])

  useEffect(() => {
    const initial = window.setTimeout(() => void publish(), 0)
    const update = window.setInterval(() => void publish(), PRESENCE_UPDATE_INTERVAL_MS)
    const publishVisiblePage = () => {
      if (document.visibilityState === 'visible') void publish()
    }
    document.addEventListener('visibilitychange', publishVisiblePage)
    return () => {
      window.clearTimeout(initial)
      window.clearInterval(update)
      document.removeEventListener('visibilitychange', publishVisiblePage)
    }
  }, [publish])

  const setSharing = (next: boolean) => {
    if (next && !identity.userId) return
    localStorage.setItem(SHARING_KEY, String(next))
    setSharingState(next)
  }

  const retryLocation = () => {
    if (!window.isSecureContext) {
      setStatus('insecure')
      return
    }
    setStatus('locating')
    setLocationAttempt((attempt) => attempt + 1)
  }

  const authoritativePosition = useMemo(
    () => identity.userId
      ? people.find((person) => person.userId === identity.userId) ?? null
      : null,
    [identity.userId, people],
  )
  const currentLocalPosition = localPosition?.userId === identity.userId ? localPosition : null

  return {
    deviceId: identity.deviceId,
    people,
    position: sharing
      ? (authoritativePosition?.online ? authoritativePosition : currentLocalPosition ?? authoritativePosition)
      : currentLocalPosition,
    retryLocation,
    setSharing,
    sharing,
    status,
    userId: identity.userId,
    userLabel: identity.label,
  }
}

export function readDeviceId(): string {
  let deviceId = localStorage.getItem(DEVICE_ID_KEY)
    ?? localStorage.getItem(LEGACY_CLIENT_ID_KEY)
  if (!deviceId) deviceId = createClientId('device')
  localStorage.setItem(DEVICE_ID_KEY, deviceId)
  return deviceId
}

function toPresence(
  position: GeolocationPosition,
  identity: { deviceId: string; label: string; userId: string },
): PresenceRecord {
  return {
    accuracy: position.coords.accuracy,
    deviceId: identity.deviceId,
    heading: Number.isFinite(position.coords.heading) ? position.coords.heading : null,
    label: identity.label,
    lat: position.coords.latitude,
    lng: position.coords.longitude,
    updatedAt: new Date(position.timestamp).toISOString(),
    userId: identity.userId,
  }
}
