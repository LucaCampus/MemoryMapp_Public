import { useEffect, useState, type RefObject } from 'react'
import type maplibregl from 'maplibre-gl'
import type { FavoritePlace } from '../data/favoritePlaces'

const MAP_STYLE = 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json'
const FAVORITE_DETAIL_ZOOM = 11.2

export type MapCenter = {
  lat: number
  lng: number
}

export function useMapInstance(mapContainerRef: RefObject<HTMLDivElement | null>) {
  const [map, setMap] = useState<maplibregl.Map | null>(null)
  const [maplibre, setMaplibre] = useState<typeof maplibregl | null>(null)
  const [ready, setReady] = useState(false)
  const [zoom, setZoom] = useState(8)
  const [mapCenter, setMapCenter] = useState<MapCenter>({ lat: 44.6, lng: 8.8 })

  useEffect(() => {
    let isCancelled = false
    let nextMap: maplibregl.Map | null = null
    const mobileQuery = window.matchMedia('(pointer: coarse), (max-width: 900px)')
    const pixelRatio = () => mobileQuery.matches ? Math.min(window.devicePixelRatio || 1, 2) : window.devicePixelRatio || 1
    const syncPixelRatio = () => nextMap?.setPixelRatio(pixelRatio())
    mobileQuery.addEventListener('change', syncPixelRatio)

    async function createMap() {
      const maplibre = await import('maplibre-gl')

      if (isCancelled || !mapContainerRef.current) return

      setMaplibre(maplibre.default)
      nextMap = new maplibre.default.Map({
        attributionControl: false,
        center: [11.58, 45.57],
        container: mapContainerRef.current,
        maxZoom: 18,
        minZoom: 2,
        pixelRatio: pixelRatio(),
        style: MAP_STYLE,
        zoom: 8,
      })

      nextMap.addControl(
        new maplibre.default.NavigationControl({ showCompass: false }),
        'bottom-right',
      )
      nextMap.addControl(new maplibre.default.AttributionControl({ compact: true }), 'bottom-left')

      const syncZoom = () => {
        if (nextMap) setZoom(nextMap.getZoom())
      }
      const syncCenter = () => {
        if (!nextMap) return
        const center = nextMap.getCenter()
        setMapCenter({ lat: center.lat, lng: center.lng })
      }

      // Re-clustering on every animation frame is expensive and visually noisy.
      // MapLibre keeps markers positioned during the gesture; regroup once it ends.
      nextMap.on('zoomend', syncZoom)
      nextMap.on('moveend', syncCenter)
      nextMap.on('resize', syncCenter)
      nextMap.on('load', syncZoom)
      nextMap.on('load', syncCenter)
      setMap(nextMap)
      // The map engine is usable at this point. Remote style tiles may continue
      // loading progressively and should not trap the user on the startup screen.
      setReady(true)
    }

    void createMap()

    return () => {
      isCancelled = true
      mobileQuery.removeEventListener('change', syncPixelRatio)
      nextMap?.remove()
      setMap(null)
      setMaplibre(null)
      setReady(false)
    }
  }, [mapContainerRef])

  return { map, mapCenter, maplibre, ready, zoom }
}

export function useFavoritePlacesLayer(
  map: maplibregl.Map | null,
  favoritePlaces: FavoritePlace[],
) {
  useEffect(() => {
    if (!map) return

    const syncLayer = () => {
      syncFavoritePlacesLayer(map, favoritePlaces)
    }

    if (map.isStyleLoaded()) {
      syncLayer()
    }

    map.on('load', syncLayer)

    return () => {
      map.off('load', syncLayer)
    }
  }, [favoritePlaces, map])
}

function syncFavoritePlacesLayer(map: maplibregl.Map, favoritePlaces: FavoritePlace[]) {
  const data = getFavoritePlacesGeoJson(favoritePlaces)
  const source = map.getSource('favorite-places') as maplibregl.GeoJSONSource | undefined

  if (source) {
    source.setData(data)
    return
  }

  map.addSource('favorite-places', {
    data,
    type: 'geojson',
  })

  map.addLayer({
    id: 'favorite-place-radii',
    minzoom: FAVORITE_DETAIL_ZOOM,
    paint: {
      'circle-color': ['get', 'color'],
      'circle-opacity': 0.08,
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 12, 15, 58, 18, 180],
      'circle-stroke-color': ['get', 'color'],
      'circle-stroke-opacity': 0.24,
      'circle-stroke-width': 2,
    },
    source: 'favorite-places',
    type: 'circle',
  })

  map.addLayer({
    id: 'favorite-place-labels',
    layout: {
      'text-allow-overlap': false,
      'text-field': ['get', 'emoji'],
      'text-ignore-placement': false,
      'text-padding': 8,
      'text-size': 18,
    },
    minzoom: FAVORITE_DETAIL_ZOOM,
    paint: {
      'text-color': '#7b344d',
      'text-halo-color': '#fff5f8',
      'text-halo-width': 1.8,
    },
    source: 'favorite-places',
    type: 'symbol',
  })
}

function getFavoritePlacesGeoJson(favoritePlaces: FavoritePlace[]) {
  return {
    features: favoritePlaces.map((place) => ({
      geometry: {
        coordinates: [place.lng, place.lat],
        type: 'Point' as const,
      },
      properties: {
        color: place.color,
        emoji: place.emoji,
        name: place.name,
        radiusMeters: place.radiusMeters,
      },
      type: 'Feature' as const,
    })),
    type: 'FeatureCollection' as const,
  }
}
