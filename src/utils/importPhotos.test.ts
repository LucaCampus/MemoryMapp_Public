import assert from 'node:assert/strict'
import test from 'node:test'
import { formatTakenAt, hasGps, importPhotoFiles, readableFileName } from './importPhotos.ts'

test('readableFileName removes extensions and separators', () => {
  assert.equal(readableFileName('summer_walk-01.jpg'), 'summer walk 01')
})

test('hasGps accepts complete numeric coordinates only', () => {
  assert.equal(hasGps({ GPSLatitude: 45.46, GPSLongitude: 9.18 }), true)
  assert.equal(hasGps({ GPSLatitude: 45.46 }), false)
  assert.equal(hasGps({ GPSLatitude: Number.NaN, GPSLongitude: 9.18 }), false)
  assert.equal(hasGps({ GPSLatitude: 91, GPSLongitude: 9.18 }), false)
  assert.equal(hasGps({ GPSLatitude: 45.46, GPSLongitude: 181 }), false)
  assert.equal(hasGps(undefined), false)
})

test('formatTakenAt preserves the capture hour', () => {
  assert.equal(formatTakenAt(new Date('2026-05-27T10:20:30.000Z')), '2026-05-27T10:20:30.000Z')
  assert.equal(formatTakenAt(undefined, new Date('2026-05-27T11:22:00.000Z')), '2026-05-27T11:22:00.000Z')
})

test('importPhotoFiles places a video with embedded QuickTime GPS', async () => {
  const file = new File(['©xyz+45.4642+009.1900/'], 'memory.mov', {
    lastModified: Date.parse('2026-07-30T10:00:00.000Z'),
    type: 'video/quicktime',
  })
  const result = await importPhotoFiles([{
    description: '',
    file,
    locationFallback: { kind: 'unplaced' },
    title: 'Video memory',
  }], 'Andrea')

  assert.equal(result.placed.length, 1)
  assert.equal(result.placed[0].photo.mediaType, 'video')
  assert.equal(result.placed[0].photo.lat, 45.4642)
  assert.equal(result.placed[0].photo.lng, 9.19)
  assert.equal(result.placed[0].photo.postedBy, 'Andrea')
  assert.equal(result.placed[0].photo.takenAt, '2026-07-30T10:00:00.000Z')
  URL.revokeObjectURL(result.placed[0].photo.src)
})

test('compression fallback still uses GPS from the original video', async () => {
  const file = new File(['©xyz+45.4642+009.1900/'], 'memory.mov', { type: 'video/quicktime' })
  const compressing: number[] = []
  const result = await importPhotoFiles([{
    description: '', file, locationFallback: { kind: 'unplaced' }, title: '',
  }], 'Sofia', undefined, (index) => compressing.push(index))
  assert.deepEqual(compressing, [0])
  assert.equal(result.placed[0].photo.lat, 45.4642)
  assert.equal(result.placed[0].image, file)
  assert.equal(result.diagnostics[0].compression, 'original')
  URL.revokeObjectURL(result.placed[0].photo.src)
})

test('importPhotoFiles leaves a video without GPS ready for manual placement', async () => {
  const file = new File(['video without location'], 'memory.mp4', { type: 'video/mp4' })
  const result = await importPhotoFiles([{
    description: '',
    file,
    locationFallback: { kind: 'map' },
    title: '',
  }], 'Anna')

  assert.equal(result.unplaced.length, 1)
  assert.equal(result.unplaced[0].photo.mediaType, 'video')
  assert.equal(result.unplaced[0].photo.postedBy, 'Anna')
  assert.ok(result.unplaced[0].photo.takenAt?.includes('T'))
  assert.deepEqual(result.unplaced[0].locationFallback, { kind: 'map' })
  URL.revokeObjectURL(result.unplaced[0].photo.src)
})

test('video import prefers embedded capture date over file modification date', async () => {
  const header = new Uint8Array(24)
  const view = new DataView(header.buffer)
  view.setUint32(0, 24)
  header.set([0x6d, 0x76, 0x68, 0x64], 4)
  view.setUint32(12, Date.parse('2025-04-12T09:30:00Z') / 1_000 + 2_082_844_800)
  const file = new File([header], 'memory.mov', { type: 'video/quicktime', lastModified: Date.parse('2026-09-01T00:00:00Z') })
  const result = await importPhotoFiles([{ description: '', file, locationFallback: { kind: 'unplaced' }, title: '' }])
  assert.equal(result.unplaced[0].photo.takenAt, '2025-04-12T09:30:00.000Z')
  URL.revokeObjectURL(result.unplaced[0].photo.src)
})

test('multi-file import reports each completed file in selection order', async () => {
  const files = ['first.mp4', 'second.mp4'].map((name) => new File(['video without location'], name, { type: 'video/mp4' }))
  const completed: Array<{ index: number; name: string }> = []
  const result = await importPhotoFiles(files.map((file) => ({
    description: '', file, locationFallback: { kind: 'unplaced' }, title: '',
  })), 'Andrea', (index, diagnostic) => completed.push({ index, name: diagnostic.fileName }))

  assert.deepEqual(completed, [{ index: 0, name: 'first.mp4' }, { index: 1, name: 'second.mp4' }])
  assert.equal(result.unplaced.length, 2)
  result.unplaced.forEach(({ photo }) => URL.revokeObjectURL(photo.src))
})
