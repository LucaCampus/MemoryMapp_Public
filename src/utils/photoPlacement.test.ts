import assert from 'node:assert/strict'
import test from 'node:test'
import type { Photo } from '../types/photo.ts'
import type { UnplacedPhoto } from './importPhotos.ts'
import { photoAtCoordinates } from './photoPlacement.ts'

test('a photo without GPS can be placed at chosen map coordinates', () => {
  const unplaced: UnplacedPhoto = {
    description: 'A memory without coordinates',
    id: 'photo-one',
    mediaType: 'image',
    postedBy: 'Andrea',
    reason: 'No GPS metadata',
    src: 'blob:photo-one',
    title: 'Summer evening',
  }

  const placed = photoAtCoordinates(
    unplaced,
    45.4642,
    9.19,
    new Date('2026-08-05T12:00:00.000Z'),
  )

  assert.equal(placed.lat, 45.4642)
  assert.equal(placed.lng, 9.19)
  assert.equal(placed.place, 'Placed on the map')
  assert.equal(placed.takenAt, '2026-08-05T12:00:00.000Z')
  assert.equal(placed.description, unplaced.description)
})

test('repositioning a placed photo preserves its details and media metadata', () => {
  const photo: Photo = {
    city: 'Imported media',
    description: 'Keep this description',
    id: 'photo-two',
    lat: 41.9,
    lng: 12.49,
    mediaType: 'video',
    place: 'Imported GPS',
    postedBy: 'Sofia',
    src: 'blob:photo-two',
    takenAt: '2025-06-10',
    title: 'Our trip',
    tone: '#66877d',
  }

  const moved = photoAtCoordinates(photo, 48.8566, 2.3522)

  assert.equal(moved.lat, 48.8566)
  assert.equal(moved.lng, 2.3522)
  assert.equal(moved.title, photo.title)
  assert.equal(moved.description, photo.description)
  assert.equal(moved.mediaType, photo.mediaType)
  assert.equal(moved.takenAt, photo.takenAt)
  assert.equal(moved.tone, photo.tone)
})

test('manual photo placement rejects invalid coordinates', () => {
  const photo: Photo = {
    city: 'Somewhere',
    description: '',
    id: 'photo-three',
    lat: 0,
    lng: 0,
    place: 'Somewhere',
    src: 'blob:photo-three',
    takenAt: '2026-01-01',
    title: '',
    tone: '#66877d',
  }

  assert.throws(() => photoAtCoordinates(photo, 91, 0), /Coordinate della foto non valide/)
  assert.throws(() => photoAtCoordinates(photo, 0, Number.NaN), /Coordinate della foto non valide/)
})
