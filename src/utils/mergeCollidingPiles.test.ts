import assert from 'node:assert/strict'
import test from 'node:test'
import type { Photo } from '../types/photo.ts'
import type { PhotoPile } from './groupPhotos.ts'
import { mergeProjectedPiles } from './mergeCollidingPiles.ts'

function pile(id: string, x: number): PhotoPile {
  const photo: Photo = {
    city: 'Test',
    description: '',
    id: `photo-${id}`,
    lat: 0,
    lng: x,
    place: 'Test',
    src: `/${id}.jpg`,
    takenAt: '2026-01-01',
    title: id,
    tone: '#000000',
  }

  return {
    bounds: [[x, 0], [x, 0]],
    id,
    kind: 'place',
    lat: 0,
    lng: x,
    photos: [photo],
    place: 'Test',
  }
}

test('merges transitive screen-space collisions', () => {
  const result = mergeProjectedPiles(
    [pile('a', 0), pile('b', 100), pile('c', 200)],
    ([x]) => ({ x, y: 200 }),
    false,
  )

  assert.equal(result.length, 1)
  assert.equal(result[0].photos.length, 3)
})

test('projects each pile once instead of once per pair', () => {
  const piles = Array.from({ length: 300 }, (_, index) => pile(String(index), index * 200))
  let projectionCount = 0

  const result = mergeProjectedPiles(piles, ([x]) => {
    projectionCount += 1
    return { x, y: 200 }
  }, false)

  assert.equal(result.length, piles.length)
  assert.equal(projectionCount, piles.length)
})
