import assert from 'node:assert/strict'
import test from 'node:test'
import { parseIso6709, parseMovieCreationTime, readVideoCapturedAt, readVideoGps } from './videoMetadata.ts'

function movieHeader(isoDate: string): Uint8Array {
  const bytes = new Uint8Array(24)
  const view = new DataView(bytes.buffer)
  view.setUint32(0, bytes.length)
  bytes.set([0x6d, 0x76, 0x68, 0x64], 4)
  view.setUint32(12, Math.floor(Date.parse(isoDate) / 1_000) + 2_082_844_800)
  return bytes
}

test('reads embedded movie creation date rather than file modification date', async () => {
  const bytes = movieHeader('2025-04-12T09:30:00.000Z')
  const file = new File([bytes.buffer as ArrayBuffer], 'memory.mov', { type: 'video/quicktime', lastModified: Date.parse('2026-09-01T00:00:00Z') })
  assert.equal(parseMovieCreationTime(bytes)?.toISOString(), '2025-04-12T09:30:00.000Z')
  assert.equal((await readVideoCapturedAt(file))?.toISOString(), '2025-04-12T09:30:00.000Z')
})

test('parseIso6709 reads QuickTime coordinates with altitude', () => {
  assert.deepEqual(
    parseIso6709('com.apple.quicktime.location.ISO6709\0+45.4642+009.1900+120.5/'),
    { latitude: 45.4642, longitude: 9.19 },
  )
})

test('parseIso6709 accepts southern and western coordinates', () => {
  assert.deepEqual(
    parseIso6709('©xyz-33.8688-151.2093/'),
    { latitude: -33.8688, longitude: -151.2093 },
  )
})

test('parseIso6709 ignores invalid or unrelated values', () => {
  assert.equal(parseIso6709('+91.0000+009.0000/'), undefined)
  assert.equal(parseIso6709('no location metadata'), undefined)
})

test('readVideoGps finds QuickTime GPS metadata in a video file', async () => {
  const file = new File(
    [new Uint8Array([0, 0, 0, 16]), '©xyz+45.4642+009.1900/'],
    'memory.mov',
    { type: 'video/quicktime' },
  )

  assert.deepEqual(await readVideoGps(file), { latitude: 45.4642, longitude: 9.19 })
})

test('readVideoGps finds GPS in the middle of a large video', async () => {
  const file = new File([
    new Uint8Array(5 * 1024 * 1024),
    'com.apple.quicktime.location.ISO6709\0+45.4642+009.1900/',
    new Uint8Array(5 * 1024 * 1024),
  ], 'memory.mov', { type: 'video/quicktime' })

  assert.deepEqual(await readVideoGps(file), { latitude: 45.4642, longitude: 9.19 })
})

test('readVideoGps finds GPS across a scan boundary', async () => {
  const file = new File([
    new Uint8Array(4 * 1024 * 1024 - 10),
    '©xyz+45.4642+009.1900/',
  ], 'memory.mov', { type: 'video/quicktime' })

  assert.deepEqual(await readVideoGps(file), { latitude: 45.4642, longitude: 9.19 })
})
