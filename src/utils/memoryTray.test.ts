import assert from 'node:assert/strict'
import test from 'node:test'
import { memoryTrayItems } from './memoryTray.ts'
import type { Photo } from '../types/photo.ts'

const placed: Photo = {
  id: 'photo', title: 'Memory', description: '', city: '', place: '',
  lat: 45, lng: 7, src: 'blob:photo', takenAt: '', tone: '#ffffff',
}

test('tray reveals seven local memories even when all 56 memories have locations', () => {
  const photos = Array.from({ length: 56 }, (_, index) => ({ ...placed, id: String(index) }))
  const statuses = Object.fromEntries(photos.slice(0, 49).map((photo) => [photo.id, 'backed-up' as const]))
  const items = memoryTrayItems(photos, [], statuses, 'andrea')
  assert.equal(items.length, 7)
  assert.ok(items.every((item) => !item.needsPlacement && item.status === 'local-only'))
})

test('pending and failed placed memories leave the tray after synchronization', () => {
  for (const status of ['local-only', 'backup-pending', 'backup-failed'] as const) {
    assert.equal(memoryTrayItems([placed], [], { photo: status }, 'andrea').length, 1)
  }
  assert.equal(memoryTrayItems([placed], [], { photo: 'backed-up' }, 'andrea').length, 0)
})

test('synced unplaced memories still need placement and are counted only once', () => {
  const unplaced = { id: placed.id, title: placed.title, description: '', src: placed.src, reason: 'No GPS', postedBy: 'Andrea' }
  const items = memoryTrayItems([placed], [unplaced], { photo: 'backed-up' }, 'andrea')
  assert.equal(items.length, 1)
  assert.equal(items[0].needsPlacement, true)
  assert.equal(items[0].status, 'backed-up')
})

test('the tray shows only the active player’s unplaced memories', () => {
  const unplaced = [
    { id: 'andrea', title: 'Andrea', description: '', src: 'blob:andrea', reason: 'No GPS', postedBy: 'Andrea' },
    { id: 'sofia', title: 'Sofia', description: '', src: 'blob:sofia', reason: 'No GPS', postedBy: 'Sofia' },
    { id: 'unknown', title: 'Unknown', description: '', src: 'blob:unknown', reason: 'No GPS' },
  ]
  assert.deepEqual(memoryTrayItems([], unplaced, {}, 'andrea').map(({ photo }) => photo.id), ['andrea'])
  assert.deepEqual(memoryTrayItems([], unplaced, {}, 'sofia').map(({ photo }) => photo.id), ['sofia'])
  assert.deepEqual(memoryTrayItems([], unplaced, {}, null), [])
})
