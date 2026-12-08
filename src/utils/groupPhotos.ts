import type { FavoritePlace } from '../data/favoritePlaces'
import type { Photo } from '../types/photo'
import { DisjointSet } from './disjointSet.ts'

export type PhotoPile = {
  id: string
  lat: number
  lng: number
  place: string
  kind: 'place' | 'collision'
  bounds: [[number, number], [number, number]]
  favoritePlaces?: FavoritePlace[]
  radiusMeters?: number
  photos: Photo[]
}

export const CLUSTERING_RADIUS_AT_ZOOM_8 = 2500
export const CLUSTERING_ZOOM_HALFLIFE = 1.5
const EARTH_RADIUS_METERS = 6_371_000

export function clusteringRadius(zoom: number): number {
  return CLUSTERING_RADIUS_AT_ZOOM_8 / Math.pow(2, (zoom - 8) / CLUSTERING_ZOOM_HALFLIFE)
}

export function groupPhotosForZoom(
  photos: Photo[],
  favoritePlaces: FavoritePlace[] = [],
  zoom: number,
): PhotoPile[] {
  if (photos.length === 0 && favoritePlaces.length === 0) return []

  const D = clusteringRadius(zoom)

  const nodes: Array<{ lat: number; lng: number; isFavorite: boolean }> = [
    ...favoritePlaces.map((fp) => ({ lat: fp.lat, lng: fp.lng, isFavorite: true })),
    ...photos.map((p) => ({ lat: p.lat, lng: p.lng, isFavorite: false })),
  ]

  const F = favoritePlaces.length
  const N = nodes.length
  const groupsByDistance = new DisjointSet(N)
  connectNearbyNodes(nodes, D, groupsByDistance)

  const groups = new Map<number, { favePlaces: FavoritePlace[]; groupPhotos: Photo[] }>()

  for (let i = 0; i < N; i++) {
    const root = groupsByDistance.find(i)
    if (!groups.has(root)) {
      groups.set(root, { favePlaces: [], groupPhotos: [] })
    }
    const group = groups.get(root)!
    if (nodes[i].isFavorite) {
      group.favePlaces.push(favoritePlaces[i])
    } else {
      group.groupPhotos.push(photos[i - F])
    }
  }

  return Array.from(groups.values())
    .filter((group) => group.groupPhotos.length > 0)
    .map(buildPhotoPile)
}

function buildPhotoPile(group: {
  favePlaces: FavoritePlace[]
  groupPhotos: Photo[]
}): PhotoPile {
  const allCoords = [
    ...group.favePlaces.map((fp) => ({ lat: fp.lat, lng: fp.lng })),
    ...group.groupPhotos,
  ]
  const center = getCenter(allCoords)
  const bounds = getBounds(allCoords)

  let place: string
  if (group.favePlaces.length >= 1) {
    place = group.favePlaces.map((fp) => fp.emoji).join(' ')
  } else if (group.groupPhotos.length === 1) {
    place = group.groupPhotos[0].place
  } else {
    place = 'Nearby memories'
  }

  return {
    id:
      group.favePlaces.length > 0
        ? `fav:${group.favePlaces.map((fp) => fp.id).sort().join('|')}`
        : `pile:${group.groupPhotos.map((p) => p.id).sort().join('|')}`,
    lat: center.lat,
    lng: center.lng,
    place,
    kind: 'place',
    bounds,
    photos: group.groupPhotos,
    favoritePlaces: group.favePlaces,
  }
}

function getCenter(coords: Array<{ lat: number; lng: number }>): { lat: number; lng: number } {
  const totals = coords.reduce(
    (acc, coord) => ({
      lat: acc.lat + coord.lat,
      lng: acc.lng + coord.lng,
    }),
    { lat: 0, lng: 0 },
  )
  return {
    lat: totals.lat / coords.length,
    lng: totals.lng / coords.length,
  }
}

function getBounds(coords: Array<{ lat: number; lng: number }>): [[number, number], [number, number]] {
  const lngs = coords.map((c) => c.lng)
  const lats = coords.map((c) => c.lat)
  const west = Math.min(...lngs)
  const east = Math.max(...lngs)
  const south = Math.min(...lats)
  const north = Math.max(...lats)

  if (west === east && south === north) {
    return [
      [west - 0.004, south - 0.004],
      [east + 0.004, north + 0.004],
    ]
  }

  return [
    [west, south],
    [east, north],
  ]
}

export function distanceMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const latA = toRadians(a.lat)
  const latB = toRadians(b.lat)
  const deltaLat = toRadians(b.lat - a.lat)
  const deltaLng = toRadians(b.lng - a.lng)

  const haversine =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(latA) * Math.cos(latB) * Math.sin(deltaLng / 2) ** 2

  return 2 * EARTH_RADIUS_METERS * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine))
}

function toRadians(value: number): number {
  return (value * Math.PI) / 180
}

function connectNearbyNodes(
  nodes: Array<{ lat: number; lng: number }>,
  radiusMeters: number,
  groups: DisjointSet,
): void {
  if (nodes.length < 2 || radiusMeters <= 0) return

  if (radiusMeters >= Math.PI * EARTH_RADIUS_METERS) {
    for (let index = 1; index < nodes.length; index += 1) groups.union(0, index)
    return
  }

  // Bucketing Earth-centered unit vectors avoids longitude wrapping and polar
  // edge cases. Points within the geodesic radius must be in the same or an
  // adjacent 3D cell; the exact Haversine check removes false positives.
  const angularRadius = radiusMeters / EARTH_RADIUS_METERS
  const cellSize = 2 * Math.sin(angularRadius / 2)
  const buckets = new Map<string, number[]>()

  nodes.forEach((node, index) => {
    const vector = toUnitVector(node)
    const cell = {
      x: Math.floor((vector.x + 1) / cellSize),
      y: Math.floor((vector.y + 1) / cellSize),
      z: Math.floor((vector.z + 1) / cellSize),
    }

    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dz = -1; dz <= 1; dz += 1) {
          const candidates = buckets.get(cellKey(cell.x + dx, cell.y + dy, cell.z + dz))
          if (!candidates) continue

          for (const candidateIndex of candidates) {
            if (distanceMeters(node, nodes[candidateIndex]) <= radiusMeters) {
              groups.union(index, candidateIndex)
            }
          }
        }
      }
    }

    const key = cellKey(cell.x, cell.y, cell.z)
    const bucket = buckets.get(key)
    if (bucket) bucket.push(index)
    else buckets.set(key, [index])
  })
}

function toUnitVector(point: { lat: number; lng: number }) {
  const lat = toRadians(point.lat)
  const lng = toRadians(point.lng)
  const cosLat = Math.cos(lat)

  return {
    x: cosLat * Math.cos(lng),
    y: cosLat * Math.sin(lng),
    z: Math.sin(lat),
  }
}

function cellKey(x: number, y: number, z: number): string {
  return `${x}:${y}:${z}`
}
