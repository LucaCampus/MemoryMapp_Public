import assert from 'node:assert/strict'
import test from 'node:test'
import { compressVideo, estimatedCompressedBytes, shouldKeepCompressedVideo } from './compressVideo.ts'

test('compression estimate uses the target video and audio bitrates', () => {
  assert.equal(estimatedCompressedBytes(10), 1_995_000)
  assert.equal(estimatedCompressedBytes(0), null)
  assert.equal(estimatedCompressedBytes(Number.NaN), null)
})

test('a converted video is kept only when it saves at least 15 percent', () => {
  assert.equal(shouldKeepCompressedVideo(100, 85), true)
  assert.equal(shouldKeepCompressedVideo(100, 86), false)
  assert.equal(shouldKeepCompressedVideo(100, 0), false)
})

test('unsupported browser keeps the original video', async () => {
  const original = new File(['video'], 'original.mp4', { type: 'video/mp4' })
  assert.equal(await compressVideo(original), original)
})
