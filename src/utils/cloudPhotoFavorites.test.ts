import assert from 'node:assert/strict'
import test from 'node:test'
import { changePhotoFavorite, loadPhotoFavorites } from './cloudPhotoFavorites.ts'

test('the couple favorite and pending proposal are read together', async (t) => {
  const state = { favoriteId: 'photo-one', proposal: { id: '123', oldId: 'photo-one', newId: 'photo-two', requestedBy: 'andrea', createdAt: '2026-01-01' } }
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    assert.equal(input, '/api/photo-favorites')
    assert.equal(init?.cache, 'no-store')
    assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer shared-key')
    return Response.json(state)
  })
  assert.deepEqual(await loadPhotoFavorites('shared-key'), state)
})

test('selection and approval identify the acting person', async (t) => {
  const actions: unknown[] = []
  t.mock.method(globalThis, 'fetch', async (_input: RequestInfo | URL, init?: RequestInit) => {
    assert.equal(init?.method, 'POST')
    actions.push(JSON.parse(String(init?.body)))
    return Response.json({ favoriteId: 'photo-one', proposal: null })
  })
  await changePhotoFavorite('key', { action: 'select', photoId: 'photo-two', userId: 'andrea' })
  await changePhotoFavorite('key', { action: 'approve', proposalId: 'proposal-id', userId: 'sofia' })
  assert.deepEqual(actions, [
    { action: 'select', photoId: 'photo-two', userId: 'andrea' },
    { action: 'approve', proposalId: 'proposal-id', userId: 'sofia' },
  ])
})

test('failed changes preserve the displayed favorite and expose the server message', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ error: 'Proposta scaduta.' }, { status: 400 }))
  await assert.rejects(changePhotoFavorite('key', { action: 'reject', proposalId: 'old', userId: 'andrea' }), /Proposta scaduta/)
})

test('malformed favorite state is rejected', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ favoriteId: 42, proposal: null }))
  await assert.rejects(loadPhotoFavorites('key'), /Risposta del ricordo preferito non valida/)
})
