import assert from 'node:assert/strict'
import test from 'node:test'
import type { Photo } from '../types/photo.ts'
import type { PhotoPile } from './groupPhotos.ts'
import { pileExpansionZoom } from './mapNavigation.ts'

const firstPhoto = createPhoto('first', 45, 9)
const secondPhoto = createPhoto('second', 45, 9.02)
const collisionPhoto = createPhoto('collision-second', 45, 9.04)

test('pile navigation stops shortly after the first geographic split', () => {
  const zoom = pileExpansionZoom({
    currentZoom: 8,
    maxZoom: 18,
    pile: createPile('place'),
  })

  assert.ok(zoom > 8)
  assert.ok(zoom < 10, `expected the next split before zoom 10, received ${zoom}`)
})

test('collision navigation uses a modest visibility step instead of a large jump', () => {
  const zoom = pileExpansionZoom({
    currentZoom: 8,
    maxZoom: 18,
    pile: createPile('collision'),
  })

  assert.equal(zoom, 9.25)
})

test('pile navigation never exceeds the map maximum zoom', () => {
  const zoom = pileExpansionZoom({
    currentZoom: 17.6,
    maxZoom: 18,
    pile: createPile('collision'),
  })

  assert.equal(zoom, 18)
})

function createPile(kind: PhotoPile['kind']): PhotoPile {
  const lastPhoto = kind === 'collision' ? collisionPhoto : secondPhoto

  return {
    bounds: [[9, 45], [lastPhoto.lng, 45]],
    id: 'test-pile',
    kind,
    lat: 45,
    lng: (9 + lastPhoto.lng) / 2,
    photos: [firstPhoto, lastPhoto],
    place: 'Nearby memories',
  }
}

function createPhoto(id: string, lat: number, lng: number): Photo {
  return {
    city: 'Test',
    description: '',
    id,
    lat,
    lng,
    place: 'Test place',
    src: `/${id}.jpg`,
    takenAt: '2026-01-01',
    title: id,
    tone: '#ef5aaa',
  }
}
