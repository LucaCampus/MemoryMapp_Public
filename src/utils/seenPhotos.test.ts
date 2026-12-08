import assert from 'node:assert/strict'
import test from 'node:test'
import { markPhotoSeen, readSeenPhotos } from './seenPhotos.ts'

test('seen memories persist per user and merge with history from other tabs', (t) => {
  const values = new Map<string, string>()
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) } }
  for (const [key, value] of Object.entries({ localStorage: storage, window: new EventTarget() })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => { if (previous) Object.defineProperty(globalThis, key, previous); else Reflect.deleteProperty(globalThis, key) })
  }
  assert.equal(readSeenPhotos('viewer-one').size, 0)
  markPhotoSeen('viewer-one', 'photo-a')
  assert.equal(readSeenPhotos('viewer-one').has('photo-a'), true)
  assert.equal(readSeenPhotos('viewer-two').has('photo-a'), false)
  values.set('mapmemory.portfolio.seenPhotos.viewer-one', '["photo-b"]')
  markPhotoSeen('viewer-one', 'photo-c')
  assert.deepEqual(new Set(JSON.parse(values.get('mapmemory.portfolio.seenPhotos.viewer-one')!)), new Set(['photo-a', 'photo-b', 'photo-c']))
  values.set('mapmemory.portfolio.seenPhotos.viewer-one', 'bad JSON')
  assert.equal(readSeenPhotos('viewer-one').has('photo-a'), true)
  t.mock.method(storage, 'setItem', () => { throw new Error('Storage blocked') })
  markPhotoSeen('viewer-one', 'photo-d')
  assert.equal(readSeenPhotos('viewer-one').has('photo-d'), true)
})
