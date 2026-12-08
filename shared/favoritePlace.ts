export const FAVORITE_PLACES_SCHEMA_VERSION = 1

export type FavoritePlace = {
  id: string
  name: string
  emoji: string
  lat: number
  lng: number
  radiusMeters: number
  color: string
}

export type CloudFavoritePlacesDocument = {
  favoritePlaces: FavoritePlace[]
  schemaVersion: typeof FAVORITE_PLACES_SCHEMA_VERSION
  updatedAt: string
}

export type CloudFavoritePlacesResponse = {
  document: CloudFavoritePlacesDocument | null
}

// Apply only this browser's changes, preserving changes made by other people.
export function reconcileFavoritePlaces(
  local: FavoritePlace[],
  base: FavoritePlace[],
  cloud: FavoritePlace[],
): FavoritePlace[] {
  const result = new Map(cloud.map((place) => [place.id, place]))
  const original = new Map(base.map((place) => [place.id, place]))
  const localIds = new Set(local.map((place) => place.id))
  for (const place of base) {
    if (!localIds.has(place.id)) result.delete(place.id)
  }
  for (const place of local) {
    if (JSON.stringify(place) !== JSON.stringify(original.get(place.id))) {
      result.set(place.id, place)
    }
  }
  return [...result.values()]
}
