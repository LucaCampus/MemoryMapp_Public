import assert from 'node:assert/strict'
import test from 'node:test'
import type { FavoritePlace } from '../data/favoritePlaces.ts'
import type { Photo } from '../types/photo.ts'
import { CLUSTERING_RADIUS_AT_ZOOM_8, groupPhotosForZoom } from './groupPhotos.ts'

const photos: Photo[] = [
  {
    city: 'Milan',
    description: '',
    id: 'photo-1',
    lat: 45.4662,
    lng: 9.1885,
    place: 'Home',
    src: '/photo-1.jpg',
    takenAt: '2026-01-01',
    title: 'Home table',
    tone: '#ef9aaa',
  },
  {
    city: 'Milan',
    description: '',
    id: 'photo-2',
    lat: 45.4663,
    lng: 9.1886,
    place: 'Home',
    src: '/photo-2.jpg',
    takenAt: '2026-01-02',
    title: 'Home window',
    tone: '#ef9aaa',
  },
  {
    city: 'Rome',
    description: '',
    id: 'photo-3',
    lat: 41.9028,
    lng: 12.4964,
    place: 'Piazza',
    src: '/photo-3.jpg',
    takenAt: '2026-01-03',
    title: 'Rome walk',
    tone: '#3e6f67',
  },
]

const favoritePlaces: FavoritePlace[] = [
  {
    color: '#ef9aaa',
    emoji: '🏠',
    id: 'home',
    lat: 45.4662,
    lng: 9.1885,
    name: 'Home',
    radiusMeters: 180,
  },
]

test('clusters nearby photos by distance, ignoring city name', () => {
  const piles = groupPhotosForZoom(photos, favoritePlaces, 5)

  assert.equal(piles.length, 2)
  assert.equal(piles[0].photos.length + piles[1].photos.length, 3)
})

test('groups nearby photos into favorite places at medium zoom', () => {
  const piles = groupPhotosForZoom(photos, favoritePlaces, 12)
  const homePile = piles.find(
    (pile) => pile.favoritePlaces && pile.favoritePlaces.some((fp) => fp.id === 'home'),
  )

  assert.ok(homePile, 'expected a pile with the Home favorite place')
  assert.equal(homePile!.photos.length, 2)
  assert.equal(homePile!.favoritePlaces!.length, 1)
  assert.equal(homePile!.favoritePlaces![0].emoji, '🏠')
})

test('CLUSTERING_RADIUS_AT_ZOOM_8 is configurable', () => {
  assert.equal(typeof CLUSTERING_RADIUS_AT_ZOOM_8, 'number')
  assert.ok(CLUSTERING_RADIUS_AT_ZOOM_8 > 0)
})

test('clusters across the antimeridian without longitude wrapping gaps', () => {
  const datelinePhotos: Photo[] = [
    { ...photos[0], id: 'east', lat: 0, lng: 179.999 },
    { ...photos[1], id: 'west', lat: 0, lng: -179.999 },
  ]

  const piles = groupPhotosForZoom(datelinePhotos, [], 8)

  assert.equal(piles.length, 1)
  assert.deepEqual(new Set(piles[0].photos.map((photo) => photo.id)), new Set(['east', 'west']))
})

test('preserves transitive clustering across neighboring grid cells', () => {
  const chain: Photo[] = [
    { ...photos[0], id: 'chain-1', lat: 0, lng: 0 },
    { ...photos[1], id: 'chain-2', lat: 0, lng: 0.02 },
    { ...photos[2], id: 'chain-3', lat: 0, lng: 0.04 },
  ]

  const piles = groupPhotosForZoom(chain, [], 8)

  assert.equal(piles.length, 1)
  assert.equal(piles[0].photos.length, 3)
})
