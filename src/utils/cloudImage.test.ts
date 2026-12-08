import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { createCloudImage, createPhotoThumbnail, fitWithinEdge } from './cloudImage.ts'

test('fitWithinEdge shrinks a landscape photo proportionally', () => {
  assert.deepEqual(fitWithinEdge(4032, 3024, 2048), { width: 2048, height: 1536 })
})

test('fitWithinEdge shrinks a portrait photo proportionally', () => {
  assert.deepEqual(fitWithinEdge(3024, 4032, 2048), { width: 1536, height: 2048 })
})

test('fitWithinEdge does not enlarge a small photo', () => {
  assert.deepEqual(fitWithinEdge(800, 600, 2048), { width: 800, height: 600 })
})

test('fitWithinEdge rejects invalid dimensions', () => {
  assert.throws(() => fitWithinEdge(0, 600, 2048), /positive/)
})

test('bitmap rejection falls back to image decoding and releases its URL after rendering', async (t) => {
  const state = mockImageBrowser(t)
  const file = new File(['camera photo'], 'IMG_1234.HEIC', { type: 'image/heic' })
  const result = await createCloudImage(file)
  assert.equal(result.blob.type, 'image/webp')
  assert.equal(result.width, 1536)
  assert.equal(result.height, 2048)
  assert.equal(result.originalSize, file.size)
  assert.equal(state.draws, 1)
  assert.equal(state.revoked, true)
})

test('both decoders failing produces actionable feedback and releases its URL', async (t) => {
  const state = mockImageBrowser(t, { imageFails: true })
  await assert.rejects(createCloudImage(new File(['bad'], 'photo.heic')), /JPEG copy/)
  assert.equal(state.draws, 0)
  assert.equal(state.revoked, true)
})

test('fallback image resources are released even when canvas encoding fails', async (t) => {
  const state = mockImageBrowser(t, { encodingFails: true })
  await assert.rejects(createCloudImage(new File(['photo'], 'photo.jpg')), /Impossibile preparare la foto/)
  assert.equal(state.revoked, true)
})

test('map thumbnails use a small canvas and release their full-size decoder', async (t) => {
  const state = mockImageBrowser(t)
  const original = new Blob(['original'], { type: 'image/jpeg' })
  const result = await createPhotoThumbnail(original)
  assert.equal(result.type, 'image/webp')
  assert.deepEqual(state.dimensions, [240, 320])
  assert.equal(state.revoked, true)
  assert.equal(await original.text(), 'original')
})

test('thumbnail encoding failure still releases the original image', async (t) => {
  const state = mockImageBrowser(t, { encodingFails: true })
  await assert.rejects(createPhotoThumbnail(new Blob(['photo'])), /Impossibile preparare la foto/)
  assert.equal(state.revoked, true)
})

function mockImageBrowser(t: TestContext, options: { imageFails?: boolean; encodingFails?: boolean; webpUnsupported?: boolean; oversized?: boolean } = {}) {
  const state = { draws: 0, revoked: false, dimensions: [] as number[], canvases: [] as { width: number; height: number }[], encodings: [] as string[] }
  const overrides = {
    createImageBitmap: async () => { throw new Error('An error occurred reading the Blob argument to createImageBitmap') },
    Image: class {
      naturalWidth = 3024
      naturalHeight = 4032
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      set src(_value: string) {
        queueMicrotask(() => options.imageFails ? this.onerror?.() : this.onload?.())
      }
      removeAttribute() {}
    },
    document: {
      createElement: () => {
        const canvas = {
        width: 0,
        height: 0,
        getContext: () => ({
          drawImage: (_source: unknown, _x: number, _y: number, width: number, height: number) => {
            state.dimensions = [width, height]
            assert.equal(state.revoked, false, 'the image URL must remain valid until rendering finishes')
            state.draws += 1
          },
        }),
        toBlob: (callback: (blob: Blob | null) => void, type: string) => {
          state.encodings.push(type)
          callback(options.encodingFails ? null : new Blob(
            [options.oversized ? new Uint8Array(4_000_001) : 'encoded'],
            { type: options.webpUnsupported && type === 'image/webp' ? 'image/png' : type },
          ))
        },
        }
        state.canvases.push(canvas)
        return canvas
      },
    },
  }
  for (const [key, value] of Object.entries(overrides)) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
    t.after(() => {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor)
      else Reflect.deleteProperty(globalThis, key)
    })
  }
  t.mock.method(URL, 'createObjectURL', () => 'blob:test-photo')
  t.mock.method(URL, 'revokeObjectURL', () => { state.revoked = true })
  return state
}


test('unsupported WebP encoding falls back to JPEG and releases the canvas', async (t) => {
  const state = mockImageBrowser(t, { webpUnsupported: true })
  const result = await createCloudImage(new File(['photo'], 'IMG_1234.HEIC'))
  assert.equal(result.blob.type, 'image/jpeg')
  assert.deepEqual(state.encodings, ['image/webp', 'image/jpeg'])
  assert.ok(state.canvases.every((canvas) => canvas.width === 0 && canvas.height === 0))
})

test('all resize attempts release canvas memory even when compression fails', async (t) => {
  const state = mockImageBrowser(t, { oversized: true })
  await assert.rejects(createCloudImage(new File(['photo'], 'photo.jpg')), /Could not compress/)
  assert.equal(state.canvases.length, 4)
  assert.ok(state.canvases.every((canvas) => canvas.width === 0 && canvas.height === 0))
  assert.equal(state.revoked, true)
})
