import type maplibregl from 'maplibre-gl'
import type { FavoritePlace } from '../data/favoritePlaces.ts'
import type { Photo } from '../types/photo.ts'
import { DisjointSet } from './disjointSet.ts'
import type { PhotoPile } from './groupPhotos.ts'

type Rect = { bottom: number; left: number; right: number; top: number }

export type ProjectCoordinates = (coordinates: [number, number]) => { x: number; y: number }

export function mergeCollidingPiles(
  piles: PhotoPile[],
  map: Pick<maplibregl.Map, 'project'>,
  mobileMode: boolean,
): PhotoPile[] {
  return mergeProjectedPiles(piles, (coordinates) => map.project(coordinates), mobileMode)
}

export function mergeProjectedPiles(
  piles: PhotoPile[],
  project: ProjectCoordinates,
  mobileMode: boolean,
): PhotoPile[] {
  if (piles.length < 2) return piles

  const rectangles = piles.map((pile) => getPileRect(pile, project, getMarkerSize(pile, mobileMode)))
  const groups = new DisjointSet(piles.length)
  const buckets = new Map<string, number[]>()
  const cellWidth = mobileMode ? 164 : 136
  const cellHeight = mobileMode ? 188 : 176

  rectangles.forEach((rect, index) => {
    const minX = Math.floor(rect.left / cellWidth)
    const maxX = Math.floor(rect.right / cellWidth)
    const minY = Math.floor(rect.top / cellHeight)
    const maxY = Math.floor(rect.bottom / cellHeight)
    const candidates = new Set<number>()

    for (let x = minX; x <= maxX; x += 1) {
      for (let y = minY; y <= maxY; y += 1) {
        const key = `${x}:${y}`
        for (const candidate of buckets.get(key) ?? []) candidates.add(candidate)
      }
    }

    for (const candidate of candidates) {
      if (rectsOverlap(rect, rectangles[candidate])) groups.union(index, candidate)
    }

    for (let x = minX; x <= maxX; x += 1) {
      for (let y = minY; y <= maxY; y += 1) {
        const key = `${x}:${y}`
        const bucket = buckets.get(key)
        if (bucket) bucket.push(index)
        else buckets.set(key, [index])
      }
    }
  })

  const pilesByRoot = new Map<number, PhotoPile[]>()
  piles.forEach((pile, index) => {
    const root = groups.find(index)
    const group = pilesByRoot.get(root)
    if (group) group.push(pile)
    else pilesByRoot.set(root, [pile])
  })

  return Array.from(pilesByRoot.values()).map((group) =>
    group.length === 1 ? group[0] : createCollisionPile(group),
  )
}

function getMarkerSize(pile: PhotoPile, mobileMode: boolean) {
  if (pile.photos.length === 0) {
    return mobileMode ? { height: 48, width: 92 } : { height: 42, width: 82 }
  }
  return mobileMode ? { height: 188, width: 164 } : { height: 176, width: 136 }
}

function getPileRect(
  pile: PhotoPile,
  project: ProjectCoordinates,
  size: { height: number; width: number },
): Rect {
  const point = project([pile.lng, pile.lat])

  return {
    bottom: point.y,
    left: point.x - size.width / 2,
    right: point.x + size.width / 2,
    top: point.y - size.height,
  }
}

function rectsOverlap(a: Rect, b: Rect) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
}

function createCollisionPile(piles: PhotoPile[]): PhotoPile {
  const photosById = new Map<string, Photo>()
  const favePlacesById = new Map<string, FavoritePlace>()
  const bounds = mergeBounds(piles.map((pile) => pile.bounds))
  const center = getBoundsCenter(bounds)

  for (const pile of piles) {
    for (const photo of pile.photos) photosById.set(photo.id, photo)
    for (const favoritePlace of pile.favoritePlaces ?? []) {
      favePlacesById.set(favoritePlace.id, favoritePlace)
    }
  }

  return {
    bounds,
    id: `collision:${piles.map((pile) => pile.id).sort().join('|')}`,
    kind: 'collision',
    lat: center.lat,
    lng: center.lng,
    photos: Array.from(photosById.values()),
    favoritePlaces: Array.from(favePlacesById.values()),
    place: 'Nearby memories',
  }
}

function mergeBounds(bounds: Array<PhotoPile['bounds']>): PhotoPile['bounds'] {
  const west = Math.min(...bounds.map((bound) => bound[0][0]))
  const south = Math.min(...bounds.map((bound) => bound[0][1]))
  const east = Math.max(...bounds.map((bound) => bound[1][0]))
  const north = Math.max(...bounds.map((bound) => bound[1][1]))

  return [[west, south], [east, north]]
}

function getBoundsCenter(bounds: PhotoPile['bounds']) {
  return {
    lat: (bounds[0][1] + bounds[1][1]) / 2,
    lng: (bounds[0][0] + bounds[1][0]) / 2,
  }
}
