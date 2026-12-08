import assert from 'node:assert/strict'
import test from 'node:test'
import type { FavoritePlace } from '../../shared/favoritePlace.ts'
import { reconcileFavoritePlaces } from '../../shared/favoritePlace.ts'
import {
  loadCloudFavoritePlaces,
  mergeFavoritePlaces,
  saveCloudFavoritePlaces,
} from './cloudFavoritePlaces.ts'

const home: FavoritePlace = {
  color: '#501ee3',
  emoji: '🏠',
  id: 'home',
  lat: 45.07,
  lng: 7.64,
  name: 'Home',
  radiusMeters: 180,
}

test('shared edits preserve another person’s additions and updates', () => {
  const restaurant = { ...home, id: 'restaurant' }
  const editedHome = { ...home, name: 'Updated home' }
  const park = { ...home, id: 'park' }
  assert.deepEqual(
    reconcileFavoritePlaces([home, park], [home], [editedHome, restaurant]),
    [editedHome, restaurant, park],
  )
})

test('deleting a place preserves unrelated shared places', () => {
  const park = { ...home, id: 'park' }
  assert.deepEqual(reconcileFavoritePlaces([], [home], [home, park]), [park])
})

test('an unchanged local place does not resurrect a shared deletion', () => {
  assert.deepEqual(reconcileFavoritePlaces([home], [home], []), [])
})

test('edits during an upload are rebased without losing shared additions', () => {
  const editedHome = { ...home, name: 'New name' }
  const park = { ...home, id: 'park' }
  assert.deepEqual(reconcileFavoritePlaces([editedHome], [home], [home, park]), [editedHome, park])
})

test('mergeFavoritePlaces preserves local versions and adds cloud-only places', () => {
  const cloudHome = { ...home, name: 'Old home' }
  const cloudOnly = { ...home, id: 'restaurant', name: 'Restaurant' }

  assert.deepEqual(mergeFavoritePlaces([home], [cloudHome, cloudOnly]), [home, cloudOnly])
})

test('loadCloudFavoritePlaces authorizes the request', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (input, init) => {
    assert.equal(input, '/api/favorite-places')
    assert.equal(init?.method, 'GET')
    assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer secret')
    return Response.json({ document: null })
  }

  try {
    assert.equal(await loadCloudFavoritePlaces('secret'), null)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('saveCloudFavoritePlaces uploads the complete list', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (_input, init) => {
    assert.equal(init?.method, 'PUT')
    assert.deepEqual(JSON.parse(String(init?.body)), { favoritePlaces: [home] })
    return Response.json({
      document: {
        favoritePlaces: [home],
        schemaVersion: 1,
        updatedAt: '2026-08-10T12:00:00.000Z',
      },
    })
  }

  try {
    const document = await saveCloudFavoritePlaces('secret', [home])
    assert.deepEqual(document.favoritePlaces, [home])
  } finally {
    globalThis.fetch = originalFetch
  }
})
