import assert from 'node:assert/strict'
import test from 'node:test'
import { CLOUD_PHOTO_SCHEMA_VERSION, type CloudPhoto } from '../../shared/cloudPhoto.ts'
import {
  CloudPhotoStorageError,
  deleteCloudPhoto,
  downloadCloudImage,
  listCloudPhotoInventory,
  listCloudPhotos,
  uploadCloudPhoto,
  verifyCloudAccess,
} from './cloudPhotoStorage.ts'

test('large media uploads and downloads in bounded chunks', async () => {
  const originalFetch = globalThis.fetch
  const media = new Blob([new Uint8Array(4_200_001)], { type: 'video/mp4' })
  const seen: Blob[] = []
  const progress: number[] = []
  let completed: CloudPhoto | null = null
  globalThis.fetch = async (input, init) => {
    const url = String(input)
    if (url.includes('action=chunk')) {
      assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer key')
      assert.ok(init?.body instanceof Blob)
      assert.ok(init.body.size <= 4_000_000)
      seen.push(init.body)
      return new Response(null, { status: 204 })
    }
    if (url.includes('action=complete')) {
      completed = JSON.parse(String(init?.body)) as CloudPhoto
      assert.equal(completed.chunkCount, 2)
      assert.equal(completed.imageSize, media.size)
      return Response.json({ photo: completed }, { status: 201 })
    }
    const index = Number(new URL(url, 'https://example.test').searchParams.get('chunk'))
    return new Response(seen[index])
  }
  try {
    const uploaded = await uploadCloudPhoto('key', { ...photo, mediaType: 'video', mimeType: 'video/mp4' }, media,
      (state) => progress.push(state.uploadedBytes))
    assert.equal(seen.length, 2)
    assert.deepEqual(progress, [0, 4_000_000, media.size])
    assert.equal((await downloadCloudImage('key', uploaded.id, uploaded)).size, media.size)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('password verification does not depend on photo listing or local storage', async (t) => {
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    assert.equal(input, '/api/cloud-access')
    assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer secret')
    assert.equal(init?.cache, 'no-store')
    return Response.json({ authorized: true })
  })
  await verifyCloudAccess(' secret ')
})

test('invalid credentials remain distinguishable from server failures', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ error: 'Unauthorized.' }, { status: 401 }))
  await assert.rejects(verifyCloudAccess('wrong'), (error: unknown) =>
    error instanceof CloudPhotoStorageError && error.isUnauthorized)
})

const photo: CloudPhoto = {
  city: 'Torino',
  createdAt: '2026-07-22T12:00:00.000Z',
  description: '',
  id: 'photo-1',
  imageSize: 10,
  kind: 'placed',
  lat: 45.0703,
  lng: 7.6869,
  mediaType: 'image',
  mimeType: 'image/jpeg',
  originalName: 'memory.jpg',
  place: 'Torino',
  reason: null,
  schemaVersion: CLOUD_PHOTO_SCHEMA_VERSION,
  takenAt: '2026-07-21T10:00:00.000Z',
  title: 'Memory',
  tone: '#f29aaa',
  updatedAt: '2026-07-22T12:00:00.000Z',
}

test('listCloudPhotos attaches the access key and disables caching', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (input, init) => {
    assert.equal(input, '/api/photos')
    assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer secret')
    assert.equal(init?.cache, 'no-store')
    return Response.json({ photos: [photo] })
  }

  try {
    assert.deepEqual(await listCloudPhotos(' secret '), [photo])
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('cloud inventory identifies records whose media is missing', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ photos: [], missingMedia: [photo] }))
  const inventory = await listCloudPhotoInventory('secret')
  assert.deepEqual(inventory.photos, [])
  assert.deepEqual(inventory.missingMedia, [photo])
})

test('uploadCloudPhoto sends a multipart cloud image and matching metadata', async () => {
  const originalFetch = globalThis.fetch
  const image = new Blob(['cloud image'], { type: 'image/webp' })
  globalThis.fetch = async (input, init) => {
    assert.equal(input, '/api/photos/upload')
    assert.equal(init?.method, 'POST')
    assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer key')
    assert.ok(init?.body instanceof FormData)

    const metadata = JSON.parse(String(init.body.get('metadata'))) as CloudPhoto
    assert.equal(metadata.imageSize, image.size)
    assert.equal(metadata.mimeType, 'image/webp')
    assert.ok(init.body.get('image') instanceof Blob)
    return Response.json({ photo: metadata }, { status: 201 })
  }

  try {
    const uploaded = await uploadCloudPhoto('key', photo, image)
    assert.equal(uploaded.mimeType, 'image/webp')
    assert.equal(uploaded.imageSize, image.size)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('uploadCloudPhoto accepts a video cloud copy', async () => {
  const originalFetch = globalThis.fetch
  const video = new Blob(['short video'], { type: 'video/mp4' })
  globalThis.fetch = async (_input, init) => {
    assert.ok(init?.body instanceof FormData)
    const metadata = JSON.parse(String(init.body.get('metadata'))) as CloudPhoto
    assert.equal(metadata.mediaType, 'video')
    assert.equal(metadata.mimeType, 'video/mp4')
    return Response.json({ photo: metadata }, { status: 201 })
  }

  try {
    const uploaded = await uploadCloudPhoto('key', {
      ...photo,
      mediaType: 'video',
      mimeType: 'video/mp4',
      originalName: 'memory.mp4',
    }, video)
    assert.equal(uploaded.mediaType, 'video')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('deleteCloudPhoto URL-encodes the id', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (input, init) => {
    assert.equal(input, '/api/photos/delete?id=photo%2F1')
    assert.equal(init?.method, 'DELETE')
    return new Response(null, { status: 204 })
  }

  try {
    await deleteCloudPhoto('key', 'photo/1')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('cloud errors preserve the server message and status', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => Response.json({ error: 'Invalid access key.' }, { status: 401 })

  try {
    await assert.rejects(listCloudPhotos('wrong'), (error: unknown) => {
      assert.ok(error instanceof CloudPhotoStorageError)
      assert.equal(error.status, 401)
      assert.equal(error.isUnauthorized, true)
      assert.equal(error.message, 'Invalid access key.')
      return true
    })
  } finally {
    globalThis.fetch = originalFetch
  }
})
