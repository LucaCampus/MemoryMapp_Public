import { cloudRequest } from './cloudRequest.ts'
import type {
  CloudFavoritePlacesDocument,
  CloudFavoritePlacesResponse,
  FavoritePlace,
} from '../../shared/favoritePlace.ts'
import { CloudPhotoStorageError } from './cloudPhotoStorage.ts'

const FAVORITE_PLACES_PATH = '/api/favorite-places'

export async function loadCloudFavoritePlaces(
  accessKey: string,
): Promise<CloudFavoritePlacesDocument | null> {
  return requestFavoritePlaces(accessKey)
}

export async function saveCloudFavoritePlaces(
  accessKey: string,
  favoritePlaces: FavoritePlace[],
  basePlaces?: FavoritePlace[],
): Promise<CloudFavoritePlacesDocument> {
  const document = await requestFavoritePlaces(accessKey, favoritePlaces, basePlaces)
  if (!document) throw new CloudPhotoStorageError('Favorite places were not saved.', 500)
  return document
}

export function mergeFavoritePlaces(
  localPlaces: FavoritePlace[],
  cloudPlaces: FavoritePlace[],
): FavoritePlace[] {
  const merged = new Map(cloudPlaces.map((place) => [place.id, place]))
  for (const place of localPlaces) merged.set(place.id, place)
  return [
    ...localPlaces,
    ...cloudPlaces.filter((place) => !localPlaces.some((local) => local.id === place.id)),
  ].map((place) => merged.get(place.id)!)
}

async function requestFavoritePlaces(
  accessKey: string,
  favoritePlaces?: FavoritePlace[],
  basePlaces?: FavoritePlace[],
): Promise<CloudFavoritePlacesDocument | null> {
  const key = accessKey.trim()
  if (!key) throw new CloudPhotoStorageError('Inserisci la chiave di accesso a MapMemory.', 401)

  const response = await cloudRequest(FAVORITE_PLACES_PATH, {
    body: favoritePlaces === undefined ? undefined : JSON.stringify({ favoritePlaces, basePlaces }),
    cache: 'no-store',
    credentials: 'omit',
    headers: {
      Authorization: `Bearer ${key}`,
      ...(favoritePlaces === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    method: favoritePlaces === undefined ? 'GET' : 'PUT',
  })

  if (!response.ok) throw await favoritePlacesError(response)
  const payload = await response.json() as CloudFavoritePlacesResponse
  return payload.document
}

async function favoritePlacesError(response: Response): Promise<CloudPhotoStorageError> {
  let message = `Favorite places request failed (${response.status}).`
  try {
    const payload = await response.json() as { error?: unknown }
    if (typeof payload.error === 'string' && payload.error.trim()) message = payload.error
  } catch {
    // The server may return an empty or non-JSON error response.
  }
  const path = response.url ? new URL(response.url).pathname : FAVORITE_PLACES_PATH
  return new CloudPhotoStorageError(`${path}: ${message}`, response.status)
}
