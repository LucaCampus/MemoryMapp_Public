import { reconcileFavoritePlaces } from '../../shared/favoritePlace.ts'
import { useCallback, useRef, useState } from 'react'
import {
  favoritePlaces as initialFavoritePlaces,
  type FavoritePlace,
} from '../data/favoritePlaces'
import {
  loadCloudFavoritePlaces,
  saveCloudFavoritePlaces,
} from '../utils/cloudFavoritePlaces.ts'
import {
  REMEMBERED_CLOUD_KEY,
  SESSION_CLOUD_KEY,
} from '../utils/cloudCredentials.ts'
import { createClientId } from '../utils/createClientId'
import { sameFavoritePlaces } from '../utils/sameFavoritePlaces.ts'

const FAVORITE_PLACE_COLORS = ['#d9859f', '#b97993', '#8b789b', '#66877d', '#c08a9e']
const FAVORITE_PLACES_KEY = 'mapmemory.portfolio.favoritePlaces.v1'
const FAVORITE_PLACES_DIRTY_KEY = 'mapmemory.portfolio.favoritePlaces.cloudDirty.v1'
const FAVORITE_PLACES_BASE_KEY = 'mapmemory.portfolio.favoritePlaces.cloudBase.v1'
const FAVORITE_PLACES_LEGACY_KEY = 'mapmemory.portfolio.favoritePlaces.beforeCloud.v1'
const FAVORITE_PLACES_MIGRATED_KEY = 'mapmemory.portfolio.favoritePlaces.cloudMigrated.v1'

export type FavoritePlaceDraft = {
  emoji: string
  name: string
}

export function useFavoritePlaces(userId: string | null) {
  const [initialState] = useState(loadFavoritePlaces)
  const [favoritePlaces, setFavoritePlaces] = useState<FavoritePlace[]>(initialState.places)
  const favoritePlacesRef = useRef(initialState.places)
  const hadStoredPlacesRef = useRef(initialState.hadStoredPlaces)
  const basePlacesRef = useRef(loadBasePlaces())
  const mutationVersionRef = useRef(0)
  const syncInFlightRef = useRef<Promise<void> | null>(null)
  const syncQueuedRef = useRef(false)

  const applyPlaces = useCallback((places: FavoritePlace[]) => {
    if (sameFavoritePlaces(favoritePlacesRef.current, places)) return
    favoritePlacesRef.current = places
    storeFavoritePlaces(places)
    setFavoritePlaces(places)
  }, [])

  const synchronizeFavoritePlaces = useCallback(async (accessKey: string): Promise<void> => {
    const key = accessKey.trim()
    if (!key) throw new Error('Inserisci la chiave di accesso a MapMemory.')

    if (syncInFlightRef.current) {
      syncQueuedRef.current = true
      return syncInFlightRef.current
    }

    const synchronizeOnce = async () => {
      const cloudDocument = await loadCloudFavoritePlaces(key)
      const localPlaces = favoritePlacesRef.current
      const isMigrated = storageFlagIsSet(FAVORITE_PLACES_MIGRATED_KEY)
      const hasPendingChanges = storageFlagIsSet(FAVORITE_PLACES_DIRTY_KEY)
      const startingMutationVersion = mutationVersionRef.current

      // Only Andrea's existing browser list seeds the shared collection.
      // Explicit new changes from any user are still shared.
      const shouldImport = !isMigrated && userId === 'andrea' && hadStoredPlacesRef.current
      const shouldSave = shouldImport || hasPendingChanges
      if (shouldSave) {
        const base = basePlacesRef.current ?? []
        const saved = await saveCloudFavoritePlaces(key, localPlaces, base)
        basePlacesRef.current = saved.favoritePlaces
        storeBasePlaces(saved.favoritePlaces)
        if (mutationVersionRef.current === startingMutationVersion) {
          applyPlaces(saved.favoritePlaces)
          clearStorageFlag(FAVORITE_PLACES_DIRTY_KEY)
        } else {
          // Rebase edits made while the upload was in flight onto its result.
          applyPlaces(reconcileFavoritePlaces(favoritePlacesRef.current, localPlaces, saved.favoritePlaces))
          syncQueuedRef.current = true
        }
        setStorageFlag(FAVORITE_PLACES_MIGRATED_KEY)
        return
      }

      if (cloudDocument) {
        basePlacesRef.current = cloudDocument.favoritePlaces
        storeBasePlaces(cloudDocument.favoritePlaces)
        applyPlaces(cloudDocument.favoritePlaces)
        setStorageFlag(FAVORITE_PLACES_MIGRATED_KEY)
      }

    }

    const runQueuedSyncs = async () => {
      do {
        syncQueuedRef.current = false
        await synchronizeOnce()
      } while (syncQueuedRef.current)
    }

    const syncPromise = runQueuedSyncs()
    syncInFlightRef.current = syncPromise
    try {
      await syncPromise
    } finally {
      if (syncInFlightRef.current === syncPromise) syncInFlightRef.current = null
    }
  }, [applyPlaces, userId])

  const commitPlaces = useCallback((places: FavoritePlace[]) => {
    mutationVersionRef.current += 1
    setStorageFlag(FAVORITE_PLACES_DIRTY_KEY)
    applyPlaces(places)

    const accessKey = readSavedAccessKey()
    if (accessKey) {
      void synchronizeFavoritePlaces(accessKey).catch((error) => {
        console.error('Favorite places cloud sync failed', error)
      })
    }
  }, [applyPlaces, synchronizeFavoritePlaces])

  const addFavoritePlace = (draft: FavoritePlaceDraft, lat: number, lng: number) => {
    const currentPlaces = favoritePlacesRef.current
    commitPlaces([
      ...currentPlaces,
      {
        id: createClientId('favorite'),
        name: draft.name.trim(),
        emoji: draft.emoji.trim() || '📍',
        lat,
        lng,
        radiusMeters: 160,
        color: FAVORITE_PLACE_COLORS[currentPlaces.length % FAVORITE_PLACE_COLORS.length],
      },
    ])
  }

  const updateFavoritePlace = (placeId: string, draft: FavoritePlaceDraft) => {
    commitPlaces(favoritePlacesRef.current.map((place) =>
      place.id === placeId
        ? {
            ...place,
            emoji: draft.emoji.trim() || '📍',
            name: draft.name.trim(),
          }
        : place,
    ))
  }

  const deleteFavoritePlace = (placeId: string) => {
    commitPlaces(favoritePlacesRef.current.filter((place) => place.id !== placeId))
  }

  return {
    addFavoritePlace,
    deleteFavoritePlace,
    favoritePlaces,
    synchronizeFavoritePlaces,
    updateFavoritePlace,
  }
}

type LoadedFavoritePlaces = {
  hadStoredPlaces: boolean
  places: FavoritePlace[]
}

function loadFavoritePlaces(): LoadedFavoritePlaces {
  try {
    const rawPlaces = localStorage.getItem(FAVORITE_PLACES_KEY)
    if (!rawPlaces) return { hadStoredPlaces: false, places: initialFavoritePlaces }

    const places = JSON.parse(rawPlaces) as unknown
    if (Array.isArray(places) && places.every(isFavoritePlace)) {
      if (!localStorage.getItem(FAVORITE_PLACES_LEGACY_KEY)) {
        localStorage.setItem(FAVORITE_PLACES_LEGACY_KEY, rawPlaces)
      }
      const repaired = places.map((place) => {
        if (place.emoji !== '??') return place
        const starter = initialFavoritePlaces.find(({ id }) => id === place.id)
        return starter ? { ...place, emoji: starter.emoji } : place
      })
      if (repaired.some((place, index) => place !== places[index])) storeFavoritePlaces(repaired)
      return { hadStoredPlaces: true, places: repaired }
    }
  } catch {
    // Fall back to the bundled starter places.
  }

  return { hadStoredPlaces: false, places: initialFavoritePlaces }
}

function storeFavoritePlaces(places: FavoritePlace[]) {
  try {
    localStorage.setItem(FAVORITE_PLACES_KEY, JSON.stringify(places))
  } catch {
    // Favorite places still work for the session if localStorage is blocked.
  }
}

function readSavedAccessKey(): string | null {
  try {
    return localStorage.getItem(REMEMBERED_CLOUD_KEY)
      ?? sessionStorage.getItem(SESSION_CLOUD_KEY)
  } catch {
    return null
  }
}

function storageFlagIsSet(key: string): boolean {
  try {
    return localStorage.getItem(key) === 'true'
  } catch {
    return false
  }
}

function setStorageFlag(key: string) {
  try {
    localStorage.setItem(key, 'true')
  } catch {
    // The current session can continue without persistent sync bookkeeping.
  }
}

function clearStorageFlag(key: string) {
  try {
    localStorage.removeItem(key)
  } catch {
    // The current session can continue without persistent sync bookkeeping.
  }
}

function loadBasePlaces(): FavoritePlace[] | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(FAVORITE_PLACES_BASE_KEY) ?? 'null')
    return Array.isArray(value) && value.every(isFavoritePlace) ? value : null
  } catch {
    return null
  }
}

function storeBasePlaces(places: FavoritePlace[]) {
  try {
    localStorage.setItem(FAVORITE_PLACES_BASE_KEY, JSON.stringify(places))
  } catch {
    // The in-memory baseline still protects this session's edits.
  }
}

function isFavoritePlace(value: unknown): value is FavoritePlace {
  if (!value || typeof value !== 'object') return false

  const place = value as FavoritePlace
  return (
    typeof place.id === 'string'
    && typeof place.name === 'string'
    && typeof place.emoji === 'string'
    && typeof place.lat === 'number'
    && typeof place.lng === 'number'
    && typeof place.radiusMeters === 'number'
    && typeof place.color === 'string'
  )
}
