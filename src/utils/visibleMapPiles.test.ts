import assert from 'node:assert/strict'
import test from 'node:test'
import type { PhotoPile } from './groupPhotos.ts'
import { visibleMapPiles } from './visibleMapPiles.ts'

const pile = (id: string, lng: number, lat: number): PhotoPile => ({
  id, lng, lat, place: id, kind: 'place', bounds: [[lng, lat], [lng, lat]], photos: [],
})
const project = ([lng, lat]: [number, number]) => ({ x: lng * 10 + 200, y: lat * 10 + 300 })

test('viewport filtering removes distant markers even below the mobile count limit', () => {
  const center = pile('center', 0, 0)
  const edge = pile('edge', 25, 0)
  assert.deepEqual(visibleMapPiles([center, edge, pile('far', 80, 0)], project, 400, 600, 0, null), [center, edge])
})

test('keeps an open marker mounted and selects the nearest remaining markers', () => {
  const active = pile('active', 80, 0)
  const center = pile('center', 0, 0)
  assert.deepEqual(visibleMapPiles([pile('edge', 25, 0), active, center], project, 400, 600, 0, 'active', 2), [active, center])
})

test('handles the antimeridian and repeated world copies', () => {
  const marker = pile('wrapped', -179, 0)
  const seen: number[] = []
  const wrapProject = ([lng]: [number, number]) => { seen.push(lng); return { x: 200, y: 300 } }
  assert.deepEqual(visibleMapPiles([marker], wrapProject, 400, 600, 179, null), [marker])
  assert.deepEqual(seen, [181])
})

test('changing the viewport admits newly visible markers', () => {
  const marker = pile('below', 0, 65)
  assert.equal(visibleMapPiles([marker], project, 400, 600, 0, null).length, 0)
  assert.equal(visibleMapPiles([marker], project, 400, 1000, 0, null).length, 1)
})
