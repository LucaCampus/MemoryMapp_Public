import assert from 'node:assert/strict'
import test from 'node:test'
import { mediaTypeForFile } from './media.ts'

test('mediaTypeForFile recognizes image and video MIME types', () => {
  assert.equal(mediaTypeForFile({ name: 'photo.jpg', type: 'image/jpeg' }), 'image')
  assert.equal(mediaTypeForFile({ name: 'clip.mov', type: 'video/quicktime' }), 'video')
})

test('mediaTypeForFile recognizes video extensions when MIME is missing', () => {
  assert.equal(mediaTypeForFile({ name: 'clip.MP4', type: '' }), 'video')
  assert.equal(mediaTypeForFile({ name: 'notes.txt', type: '' }), null)
})

test('mediaTypeForFile recognizes iOS image extensions when MIME is missing or generic', () => {
  assert.equal(mediaTypeForFile({ name: 'IMG_0123.HEIC', type: '' }), 'image')
  assert.equal(mediaTypeForFile({ name: 'IMG_0124.JPG', type: 'application/octet-stream' }), 'image')
})
