import assert from 'node:assert/strict'
import test from 'node:test'
import { cloudRequest } from './cloudRequest.ts'

test('stalled cloud requests abort and allow the next attempt to succeed', async (t) => {
  t.mock.method(globalThis, 'fetch', async (_input: RequestInfo | URL, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new Error('Aborted')), { once: true })
    }))
  await assert.rejects(cloudRequest('/api/cloud-access', {}, 5), /timed out/)
  t.mock.method(globalThis, 'fetch', async () => Response.json({ authorized: true }))
  assert.equal((await cloudRequest('/api/cloud-access')).status, 200)
})

test('HTTP authentication failures are returned intact rather than reported as timeouts', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 401 }))
  assert.equal((await cloudRequest('/api/cloud-access')).status, 401)
})

test('network failures identify the endpoint without logging query values', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => { throw { name: 'NetworkError', message: 'Connection lost' } })
  await assert.rejects(
    cloudRequest('/api/photos/image?id=private-photo', { method: 'GET' }),
    (error: unknown) => error instanceof Error
      && error.message.includes('GET /api/photos/image')
      && error.message.includes('NetworkError: Connection lost')
      && !error.message.includes('private-photo'),
  )
})
