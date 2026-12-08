import { useEffect, useMemo, useRef } from 'react'
import { createPortal } from 'react-dom'
import type maplibregl from 'maplibre-gl'
import type { PresenceRecord } from '../../shared/presence'
import { configuredUserById } from '../data/mapConfig'
import { UserAvatar } from './UserAvatar'

type PresenceMarkerProps = {
  map: maplibregl.Map
  maplibre: typeof maplibregl
  person: PresenceRecord
  online: boolean
  self: boolean
}

export function PresenceMarker({ map, maplibre, online, person, self }: PresenceMarkerProps) {
  const configuredUser = configuredUserById(person.userId)
  const element = useMemo(() => {
    const node = document.createElement('div')
    node.className = 'presence-marker-root'
    return node
  }, [])
  const markerRef = useRef<maplibregl.Marker | null>(null)

  useEffect(() => {
    markerRef.current = new maplibre.Marker({ anchor: 'bottom', element })
      .setLngLat([0, 0])
      .addTo(map)
    return () => {
      markerRef.current?.remove()
      markerRef.current = null
    }
  }, [element, map, maplibre])

  useEffect(() => {
    markerRef.current?.setLngLat([person.lng, person.lat])
  }, [person.lat, person.lng])

  return createPortal(
    <div
      className={`presence-marker ${online ? 'is-online' : 'is-offline'} ${self ? 'is-self' : ''}`}
      title={`${person.label} · ${online ? 'online' : `last seen ${formatLastSeen(person.updatedAt)}`}`}
    >
      <div className="presence-avatar">
        {configuredUser ? (
          <UserAvatar
            animated={online}
            className="presence-user-avatar"
            user={configuredUser}
          />
        ) : (
          <span className="presence-avatar-fallback" aria-hidden="true">●</span>
        )}
      </div>
      <span className="presence-state" />
      <span className="presence-label">{self ? 'You' : person.label}</span>
    </div>,
    element,
  )
}

function formatLastSeen(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(value))
}
