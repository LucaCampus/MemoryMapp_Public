import assert from 'node:assert/strict'
import test from 'node:test'
import { sameFavoritePlaces } from '../utils/sameFavoritePlaces.ts'
import type { FavoritePlace } from '../data/favoritePlaces.ts'

const place: FavoritePlace = {
  id: 'home', name: 'Casa', emoji: '🏠', lat: 45, lng: 7,
  radiusMeters: 160, color: '#d9859f',
}

test('an unchanged cloud favorite-place list does not refresh map layers', () => {
  assert.equal(sameFavoritePlaces([place], [{ ...place }]), true)
  assert.equal(sameFavoritePlaces([place], [{ ...place, lat: 45.1 }]), false)
  assert.equal(sameFavoritePlaces([place], []), false)
})
